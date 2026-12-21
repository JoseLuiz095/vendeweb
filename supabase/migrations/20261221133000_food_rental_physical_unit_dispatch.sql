-- shared_future: identify physical units at dispatch, preserving quantity bookings.
begin;

create table public.food_rental_physical_units (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  organization_id uuid not null,
  offer_id uuid not null,
  code text not null check (length(code) between 1 and 80),
  maintenance boolean not null default false,
  unique (store_id, code),
  unique (id, offer_id, organization_id, store_id),
  foreign key (offer_id, organization_id, store_id)
    references public.food_rental_assets(offer_id, organization_id, store_id) on delete cascade
);
create index food_rental_units_asset_idx on public.food_rental_physical_units(store_id, offer_id);
alter table public.food_rental_physical_units enable row level security;
revoke all on public.food_rental_physical_units from public, anon, authenticated;
grant select on public.food_rental_physical_units to authenticated;
create policy food_rental_units_read on public.food_rental_physical_units for select to authenticated
  using (food_modules_private.food_modules_access(organization_id, store_id));

alter table public.food_rental_reservations
  add column physical_unit_id uuid,
  add column checkout_accessories text not null default '',
  add column return_accessories text not null default '',
  add foreign key (physical_unit_id, offer_id, organization_id, store_id)
    references public.food_rental_physical_units(id, offer_id, organization_id, store_id);
create unique index food_rental_one_open_use_per_unit on public.food_rental_reservations(physical_unit_id)
  where checked_out_at is not null and returned_at is null and physical_unit_id is not null;

-- Append columns to retain the current view contract.
create or replace view public.food_rental_operation_rows with(security_invoker=true) as
 select r.id,r.offer_id,r.item_id,r.organization_id,r.store_id,r.starts_at,r.ends_at,r.status,
   r.deposit_cents,r.deposit_reference,r.contract,r.assembly_checklist,r.return_checklist,
   r.checked_out_at,r.checked_out_by,r.handover_method,r.returned_at,r.returned_by,r.return_notes,
   o.name as equipment_name,i.order_id,i.total_cents,p.code as order_code,
   parent.status as billing_status,parent.paid_cents as order_paid_cents,
   r.physical_unit_id,r.checkout_accessories,r.return_accessories,u.code as physical_unit_code
 from public.food_rental_reservations r
 join public.food_module_offers o on o.id=r.offer_id
 join public.food_module_order_items i on i.id=r.item_id
 join public.food_module_order_parts p on p.id=i.part_id
 left join public.food_module_orders parent on parent.id=i.order_id
 left join public.food_rental_physical_units u on u.id=r.physical_unit_id and u.store_id=r.store_id;

create or replace view public.food_rental_asset_rows with(security_invoker=true) as
 select a.offer_id,a.organization_id,a.store_id,a.maintenance,a.maintenance_notes,
   o.name as equipment_name,o.active,a.units,
   (select count(*)::integer from public.food_rental_physical_units u
     where u.store_id=a.store_id and u.offer_id=a.offer_id and u.maintenance) as maintenance_units
 from public.food_rental_assets a join public.food_module_offers o on o.id=a.offer_id;

create function food_modules_private.food_rental_units_in_maintenance(p_store uuid,p_offer uuid)
returns integer language sql stable set search_path='' as $$
  select count(*)::integer from public.food_rental_physical_units
  where store_id=p_store and offer_id=p_offer and maintenance;
$$;
revoke all on function food_modules_private.food_rental_units_in_maintenance(uuid,uuid) from public,anon,authenticated;

create or replace function food_modules_private.food_rental_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare in_maintenance boolean; hold boolean; deposit boolean; cap integer; taken integer; pending integer; lim integer; phone text;
begin
 if tg_op='UPDATE' and row(new.offer_id,new.item_id,new.organization_id,new.store_id,new.starts_at,new.ends_at) is distinct from row(old.offer_id,old.item_id,old.organization_id,old.store_id,old.starts_at,old.ends_at) then raise exception 'Equipamento e período de uma reserva existente são preservados.'; end if;
 select rental_hold_until_decision,rental_requires_deposit,rental_max_pending_per_phone into hold,deposit,lim from public.food_module_settings where store_id=new.store_id;
 hold:=coalesce(hold,false);
 if tg_op='INSERT' and new.status='reserved' and (hold or coalesce(deposit,false)) then new.status:='requested'; end if;
 if new.status in ('requested','reserved') and (tg_op='INSERT' or old.status is distinct from new.status)
    and (new.status='reserved' or hold) then
  select maintenance,units into strict in_maintenance,cap from public.food_rental_assets where offer_id=new.offer_id for update;
  if in_maintenance then raise exception 'Ativo em manutenção ou indisponível.'; end if;
  select count(*) into taken from public.food_rental_reservations r where r.offer_id=new.offer_id and r.id<>new.id and (
    (r.status='reserved' and r.starts_at<new.ends_at and r.ends_at>new.starts_at)
    or (hold and r.status='requested' and r.starts_at<new.ends_at and r.ends_at>new.starts_at)
    or (r.checked_out_at is not null and r.returned_at is null and r.starts_at<new.ends_at and greatest(r.ends_at,clock_timestamp())>new.starts_at));
  cap := cap - food_modules_private.food_rental_units_in_maintenance(new.store_id,new.offer_id);
  if taken>=cap then raise exception 'Ativo já reservado neste período.'; end if;
 end if;
 if tg_op='INSERT' and hold and new.status='requested' then
  -- Retenção sem expiração automática: o pedido só sai por decisão do lojista.
  update public.food_module_orders set expires_at='2100-01-01' where id=(select order_id from public.food_module_order_items where id=new.item_id);
  select customer_phone into phone from public.food_module_orders where id=(select order_id from public.food_module_order_items where id=new.item_id);
  select count(distinct i.order_id) into pending from public.food_rental_reservations r
    join public.food_module_order_items i on i.id=r.item_id join public.food_module_orders o on o.id=i.order_id
    where r.store_id=new.store_id and r.status='requested' and r.id<>new.id and o.customer_phone=phone
      and i.order_id<>(select order_id from public.food_module_order_items where id=new.item_id);
  if pending>=lim then raise exception 'Limite de reservas aguardando confirmação para este telefone.'; end if;
 end if;
 return new;
end $$;

create or replace function food_modules_private.food_rental_assert_logistics_capacity(
 p_store uuid,p_offer uuid,p_reservation uuid,p_order uuid,p_start timestamptz,p_end timestamptz,
 p_delivery timestamptz,p_collection timestamptz,p_hold boolean
) returns void language plpgsql security definer set search_path='' as $$
declare capacity integer; window_start timestamptz; window_end timestamptz; conflict boolean;
begin
 -- Same lock as the existing reservation guard; serializes logistics edits with bookings.
 select units into strict capacity from public.food_rental_assets
 where offer_id=p_offer and store_id=p_store for update;
 capacity := capacity - food_modules_private.food_rental_units_in_maintenance(p_store,p_offer);
 window_start:=least(p_start,coalesce(p_delivery,p_start));
 window_end:=greatest(p_end,coalesce(p_collection,p_end));
 if window_end<=window_start then raise exception 'Período logístico inválido.'; end if;
 -- At each start point count simultaneous reservations, not the total number that
 -- happen to intersect the window at different times. Endpoints are half-open.
 with intervals as (
  select least(r.starts_at,coalesce(r.checked_out_at,r.starts_at),
    coalesce(case when i.order_id=p_order then p_delivery else l.delivery_at end,r.starts_at)) as starts,
   greatest(r.ends_at,
    coalesce(case when i.order_id=p_order then p_collection else l.collection_at end,r.ends_at),
    case when r.checked_out_at is not null then clock_timestamp() else r.ends_at end) as ends
  from public.food_rental_reservations r
  join public.food_module_order_items i on i.id=r.item_id and i.store_id=p_store
  left join public.food_rental_event_logistics l on l.order_id=i.order_id and l.store_id=p_store
  where r.store_id=p_store and r.offer_id=p_offer and r.id<>p_reservation and r.returned_at is null
   and (r.status='reserved' or (p_hold and r.status='requested') or r.checked_out_at is not null)
 ), points as (
  select window_start as at_time
  union select starts from intervals where starts>window_start and starts<window_end
 )
 select exists(select 1 from points p where
   (select count(*) from intervals x where x.starts<=p.at_time and x.ends>p.at_time)>=capacity)
 into conflict;
 if conflict then raise exception 'Equipamento sem capacidade no período de montagem, locação ou retirada.'; end if;
end $$;

create or replace function food_modules_private.food_rental_window_snapshot(
 p_store uuid,p_offer uuid,p_starts timestamptz,p_ends timestamptz,p_hold boolean,p_now timestamptz
) returns table(occupied integer,reservation_ids jsonb)
language sql stable security invoker set search_path='' as $$
 with intervals as (
   select r.id,r.starts_at as raw_start,
     case when r.checked_out_at is not null then greatest(r.ends_at,p_now) else r.ends_at end as raw_end,
     least(r.starts_at,coalesce(r.checked_out_at,r.starts_at),coalesce(l.delivery_at,r.starts_at)) as starts,
     greatest(r.ends_at,coalesce(l.collection_at,r.ends_at),
       case when r.checked_out_at is not null then p_now else r.ends_at end) as ends
   from public.food_rental_reservations r
   join public.food_module_order_items i on i.id=r.item_id and i.store_id=p_store
   left join public.food_rental_event_logistics l on l.order_id=i.order_id and l.store_id=p_store
   where r.store_id=p_store and r.offer_id=p_offer and r.returned_at is null
     and (r.status='reserved' or (p_hold and r.status='requested') or r.checked_out_at is not null)
 ), occupied_intervals as (
   select * from intervals where starts<p_ends and ends>p_starts
 ), points as (
   select p_starts as at_time
   union select starts from occupied_intervals where starts>p_starts and starts<p_ends
 ), peaks as (
   select max((select count(*) from occupied_intervals o where o.starts<=p.at_time and o.ends>p.at_time)) as peak from points p
 )
 -- Both legacy raw-window counting guard and new peak logistics guard must accept a booking.
 select greatest((select count(*) from intervals where raw_start<p_ends and raw_end>p_starts),
   coalesce((select peak from peaks),0))::integer
   + food_modules_private.food_rental_units_in_maintenance(p_store,p_offer),
   coalesce((select jsonb_agg(id order by starts,id) from occupied_intervals),'[]'::jsonb);
$$;

create or replace function public.food_rental_command_v1(p_store uuid,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare org uuid; offer uuid; ord uuid; r public.food_rental_reservations%rowtype; a public.food_rental_assets%rowtype; k text; list jsonb;
  unit_row public.food_rental_physical_units%rowtype;
  code_arg text := nullif(upper(btrim(p_data->>'unit_code')), '');
begin
 select organization_id into org from public.food_module_stores where store_id=p_store;
 if auth.uid() is null or not coalesce(food_modules_private.food_modules_access(org,p_store,true),false) then
   raise exception 'Acesso negado.' using errcode='42501';
 end if;
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Dados inválidos.'; end if;
 -- Mesma ordem do comando administrativo legado: configuração, pedido, oferta, ativo, reserva.
 perform 1 from public.food_module_settings where store_id=p_store for update;
 if p_action in ('rental_asset','rental_unit_maintenance') then
   offer:=(p_data->>'offer_id')::uuid;
 else
   select rr.offer_id,i.order_id into offer,ord from public.food_rental_reservations rr
     join public.food_module_order_items i on i.id=rr.item_id where rr.id=(p_data->>'id')::uuid and rr.store_id=p_store;
   if not found then raise exception 'Reserva indisponível.'; end if;
   perform 1 from public.food_module_orders where id=ord for update;
 end if;
 perform 1 from public.food_module_offers where id=offer and store_id=p_store for update;
 select * into a from public.food_rental_assets where offer_id=offer and store_id=p_store for update;
 if not found then raise exception 'Ativo indisponível.'; end if;
 if p_action='rental_unit_maintenance' then
   select * into unit_row from public.food_rental_physical_units where id=(p_data->>'unit_id')::uuid
     and offer_id=offer and store_id=p_store;
   if not found or jsonb_typeof(p_data->'maintenance') is distinct from 'boolean' then
     raise exception 'Informe a unidade e a situação da manutenção.';
   end if;
   if (p_data->>'maintenance')::boolean and exists (
     select 1 from public.food_rental_reservations where physical_unit_id=unit_row.id and checked_out_at is not null and returned_at is null
   ) then raise exception 'Registre a devolução da unidade antes da manutenção.'; end if;
   update public.food_rental_physical_units set maintenance=(p_data->>'maintenance')::boolean where id=unit_row.id;
   insert into public.food_rental_events(organization_id,store_id,offer_id,actor_id,action,details)
   values(org,p_store,offer,auth.uid(),'unit_maintenance',jsonb_build_object('code',unit_row.code,'maintenance',(p_data->>'maintenance')::boolean));
 elsif p_action='rental_asset' then
   if p_data ? 'maintenance' and jsonb_typeof(p_data->'maintenance') is distinct from 'boolean' then raise exception 'Informe a situação da manutenção.'; end if;
   if not (p_data ? 'maintenance') and not (p_data ? 'units') and not (p_data ? 'notes') then raise exception 'Informe a situação da manutenção.'; end if;
   if p_data ? 'units' then
     if jsonb_typeof(p_data->'units') is distinct from 'number'
        or (p_data->>'units')::numeric <> trunc((p_data->>'units')::numeric)
        or (p_data->>'units')::integer not between 1 and 1000 then
       raise exception 'Quantidade de unidades deve ser um inteiro entre 1 e 1000.';
     end if;
   end if;
   if p_data ? 'units' and (p_data->>'units')::integer <
      (select count(*) from public.food_rental_physical_units where store_id=p_store and offer_id=offer) then
     raise exception 'A quantidade não pode ser menor que o número de unidades identificadas.';
   end if;
   update public.food_rental_assets set
     maintenance=case when p_data ? 'maintenance' then (p_data->>'maintenance')::boolean else maintenance end,
     maintenance_notes=case when p_data ? 'notes' then left(coalesce(p_data->>'notes',''),2000) else maintenance_notes end,
     units=case when p_data ? 'units' then (p_data->>'units')::integer else units end
     where offer_id=offer;
 else
   select * into strict r from public.food_rental_reservations where id=(p_data->>'id')::uuid and store_id=p_store for update;
   if p_action='rental_update' then
     foreach k in array array['assembly_checklist','return_checklist'] loop
       if p_data ? k then
         list:=p_data->k;
         if jsonb_typeof(list) is distinct from 'array' then raise exception 'Checklist inválido.'; end if;
         if jsonb_array_length(list)>50 or exists(select 1 from jsonb_array_elements(list) x
           where jsonb_typeof(x) is distinct from 'object' or jsonb_typeof(x->'label') is distinct from 'string'
             or length(x->>'label') not between 1 and 200 or jsonb_typeof(x->'checked') is distinct from 'boolean') then raise exception 'Checklist inválido.'; end if;
       end if;
     end loop;
     if p_data ? 'deposit_cents' and ((p_data->>'deposit_cents') is null or (p_data->>'deposit_cents')::bigint<0) then raise exception 'Sinal inválido.'; end if;
     if (p_data ? 'deposit_cents' or p_data ? 'deposit_reference') and coalesce((p_data->>'deposit_cents')::bigint,r.deposit_cents)>0
       and length(trim(coalesce(case when p_data ? 'deposit_reference' then p_data->>'deposit_reference' else r.deposit_reference end,'')))=0 then
       raise exception 'Informe a referência do sinal manual.';
     end if;
     update public.food_rental_reservations set
       deposit_cents=case when p_data ? 'deposit_cents' then (p_data->>'deposit_cents')::bigint else deposit_cents end,
       deposit_reference=case when p_data ? 'deposit_reference' then nullif(left(trim(p_data->>'deposit_reference'),200),'') else deposit_reference end,
       contract=case when p_data ? 'contract' then left(coalesce(p_data->>'contract',''),20000) else contract end,
       assembly_checklist=coalesce(p_data->'assembly_checklist',assembly_checklist),return_checklist=coalesce(p_data->'return_checklist',return_checklist)
       where id=r.id;
   elsif p_action='rental_checkout' then
     if r.checked_out_at is not null then return jsonb_build_object('id',r.id,'already_recorded',true); end if;
     if r.status<>'reserved' or a.maintenance then raise exception 'Reserva cancelada, devolvida ou equipamento em manutenção.'; end if;
     if exists(select 1 from public.food_module_orders where id=ord and (status='cancelled' or (status in ('draft','payment_pending') and expires_at<=now()))) then
       raise exception 'Pedido cancelado ou expirado. Revise a reserva antes da saída.';
     end if;
     if coalesce(p_data->>'method','') not in ('pickup','delivery') then raise exception 'Informe retirada ou entrega.'; end if;
     if (select count(*) from public.food_rental_reservations occupied
         where occupied.store_id=p_store and occupied.offer_id=offer
           and occupied.checked_out_at is not null and occupied.returned_at is null)
        >= a.units-food_modules_private.food_rental_units_in_maintenance(p_store,offer) then
       raise exception 'As unidades disponíveis ainda estão fora da loja ou em manutenção.';
     end if;
     if code_arg is not null then
       if length(code_arg)>80 then raise exception 'Use um código de até 80 caracteres.'; end if;
       select * into unit_row from public.food_rental_physical_units where store_id=p_store and code=code_arg;
       if not found then
         if (select count(*) from public.food_rental_physical_units where store_id=p_store and offer_id=offer)>=a.units then
           raise exception 'Todas as unidades desta oferta têm código. Selecione uma unidade cadastrada.';
         end if;
         insert into public.food_rental_physical_units(store_id,organization_id,offer_id,code)
         values(p_store,org,offer,code_arg) returning * into unit_row;
       end if;
       if unit_row.offer_id<>offer then raise exception 'Este código pertence a outro equipamento.'; end if;
       if unit_row.maintenance then raise exception 'Unidade em manutenção.'; end if;
       if exists(select 1 from public.food_rental_reservations where physical_unit_id=unit_row.id
           and checked_out_at is not null and returned_at is null) then
         raise exception 'Esta unidade ainda não foi devolvida.';
       end if;
     end if;
     perform public.food_rental_command_v1(p_store,'rental_update',jsonb_build_object('id',r.id)||case when p_data ? 'assembly_checklist' then jsonb_build_object('assembly_checklist',p_data->'assembly_checklist') else '{}'::jsonb end);
     update public.food_rental_reservations set checked_out_at=clock_timestamp(),checked_out_by=auth.uid(),handover_method=p_data->>'method',
       physical_unit_id=unit_row.id,checkout_accessories=left(btrim(coalesce(p_data->>'accessories','')),500) where id=r.id;
   elsif p_action='rental_return' then
     if r.returned_at is not null then return jsonb_build_object('id',r.id,'already_recorded',true); end if;
     if r.checked_out_at is null then raise exception 'Registre a saída antes da devolução.'; end if;
     if length(trim(coalesce(p_data->>'notes','')))=0 then raise exception 'Informe as condições na devolução.'; end if;
     if p_data ? 'maintenance' and jsonb_typeof(p_data->'maintenance') is distinct from 'boolean' then raise exception 'Manutenção inválida.'; end if;
     perform public.food_rental_command_v1(p_store,'rental_update',jsonb_build_object('id',r.id)||case when p_data ? 'return_checklist' then jsonb_build_object('return_checklist',p_data->'return_checklist') else '{}'::jsonb end);
     update public.food_rental_reservations set returned_at=clock_timestamp(),returned_by=auth.uid(),return_notes=left(trim(p_data->>'notes'),2000),
       return_accessories=left(btrim(coalesce(p_data->>'accessories','')),500),
       status=case when status='cancelled' then status else 'returned' end where id=r.id;
     -- A devolução nunca conclui uma manutenção preexistente.
     if coalesce((p_data->>'maintenance')::boolean,false) then
       if r.physical_unit_id is not null then
         update public.food_rental_physical_units set maintenance=true where id=r.physical_unit_id;
       else
         update public.food_rental_assets set maintenance=true,maintenance_notes=left(trim(p_data->>'notes'),2000) where offer_id=offer;
       end if;
     end if;
   elsif p_action='rental_followup' then
     if length(trim(coalesce(p_data->>'notes','')))=0 then raise exception 'Descreva o acompanhamento.'; end if;
     insert into public.food_rental_events(organization_id,store_id,offer_id,reservation_id,actor_id,action,details)
       values(org,p_store,offer,r.id,auth.uid(),'followup',jsonb_build_object('notes',left(trim(p_data->>'notes'),2000)));
   else raise exception 'Comando de aluguel desconhecido.';
   end if;
 end if;
 perform food_modules_private.food_modules_audit(p_store,p_action,coalesce(r.id,offer),
   case when p_action='rental_update' then (select jsonb_build_object('deposit_cents',deposit_cents) from public.food_rental_reservations where id=r.id) else '{}'::jsonb end);
 return jsonb_build_object('id',coalesce(r.id,offer));
end $$;

create or replace function public.food_rental_availability_v1(p_store uuid,p_starts timestamptz,p_ends timestamptz)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare org uuid; hold boolean; checked timestamptz:=now();
begin
 select organization_id into org from public.food_module_stores where store_id=p_store;
 if auth.uid() is null or not coalesce(food_modules_private.food_modules_access(org,p_store),false) then
   raise exception 'Acesso negado.' using errcode='42501';
 end if;
 if p_starts is null or p_ends is null or p_ends<=p_starts then raise exception 'Informe início e término válidos.'; end if;
 select rental_hold_until_decision into hold from public.food_module_settings where store_id=p_store;
 return jsonb_build_object('checked_at',checked,'assets',coalesce((
   select jsonb_agg(jsonb_build_object('offer_id',a.offer_id,'equipment_name',o.name,'maintenance',a.maintenance,
     'units',a.units,'maintenance_units',blocked.units,'free_units',case when a.maintenance then 0 else greatest(a.units-s.occupied,0) end,
     'in_use',exists(select 1 from public.food_rental_reservations u where u.store_id=p_store and u.offer_id=a.offer_id and u.checked_out_at is not null and u.returned_at is null),
     'status',case when a.maintenance or blocked.units>=a.units then 'maintenance' when s.occupied>=a.units then 'reserved' else 'available' end,
     'reservation_ids',s.reservation_ids) order by o.name,a.offer_id)
   from public.food_rental_assets a join public.food_module_offers o on o.id=a.offer_id
   cross join lateral food_modules_private.food_rental_window_snapshot(p_store,a.offer_id,p_starts,p_ends,coalesce(hold,false),checked) s
   cross join lateral (select food_modules_private.food_rental_units_in_maintenance(p_store,a.offer_id) as units) blocked
   where a.store_id=p_store and o.active),'[]'::jsonb));
end $$;

notify pgrst, 'reload schema';
commit;

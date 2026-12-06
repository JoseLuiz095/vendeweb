-- classificação: food (aluguel) com base shared_future (reserva/calendário genéricos). Opt-in por loja: nada muda
-- para lojas existentes até `rental_hold_until_decision` ser ligado. Não toca FloriWeb nem tabelas fora de food_*.
begin;

alter table public.food_module_settings
  add column rental_hold_until_decision boolean not null default false,
  add column rental_max_pending_per_phone integer not null default 3 check(rental_max_pending_per_phone between 1 and 50);
alter table public.food_rental_assets add column units integer not null default 1 check(units between 1 and 1000);
alter table public.food_rental_reservations
  add column decision_reason text, add column decided_at timestamptz, add column decided_by uuid references auth.users(id);

-- Guard: com a retenção ligada, toda reserva nasce 'requested' e já ocupa uma unidade até o lojista decidir.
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

-- Decisão do lojista sobre um pedido de aluguel pendente: confirmar trava a data; negar libera com motivo.
create function public.food_rental_decide_v1(p_store uuid,p_order uuid,p_decision text,p_reason text default null,p_deposit_cents bigint default 0,p_reference text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid; o public.food_module_orders%rowtype; i record; first_id uuid;
begin
 select organization_id into org from public.food_module_stores where store_id=p_store;
 if auth.uid() is null or not coalesce(food_modules_private.food_modules_access(org,p_store,true),false) then raise exception 'Acesso negado.' using errcode='42501'; end if;
 if p_decision not in ('confirm','deny') then raise exception 'Decisão inválida.'; end if;
 perform 1 from public.food_module_settings where store_id=p_store for update;
 select * into o from public.food_module_orders where id=p_order and seller_store_id=p_store for update;
 if not found then raise exception 'Pedido de outra loja ou inexistente.'; end if;
 if exists(select 1 from public.food_module_order_items where order_id=p_order and store_id<>p_store) then raise exception 'Use a operação legada para pedidos com fornecedores.'; end if;
 if not exists(select 1 from public.food_rental_reservations r join public.food_module_order_items it on it.id=r.item_id where it.order_id=p_order and r.status='requested') then
   raise exception 'Nenhuma reserva aguardando decisão neste pedido.';
 end if;
 perform 1 from public.food_module_offers where id in(select offer_id from public.food_module_order_items where order_id=p_order) order by id for update;
 if p_decision='confirm' then
   if coalesce(p_deposit_cents,0)<0 or (coalesce(p_deposit_cents,0)>0 and length(trim(coalesce(p_reference,'')))<3) then raise exception 'Informe a referência do pagamento conferido.'; end if;
   select r.id into first_id from public.food_rental_reservations r join public.food_module_order_items it on it.id=r.item_id where it.order_id=p_order and r.status='requested' order by r.id limit 1;
   update public.food_rental_reservations r set status='reserved',deposit_cents=case when r.id=first_id then coalesce(p_deposit_cents,0) else 0 end,
     deposit_reference=nullif(left(trim(coalesce(p_reference,'')),200),''),decided_at=clock_timestamp(),decided_by=auth.uid()
     from public.food_module_order_items it where it.id=r.item_id and it.order_id=p_order and r.status='requested';
 else
   if length(trim(coalesce(p_reason,'')))<3 then raise exception 'Informe o motivo da negação.'; end if;
   update public.food_rental_reservations r set decision_reason=left(trim(p_reason),500),decided_at=clock_timestamp(),decided_by=auth.uid()
     from public.food_module_order_items it where it.id=r.item_id and it.order_id=p_order and r.status='requested';
   for i in select id from public.food_module_order_items where order_id=p_order and status='active' order by offer_id loop
     perform food_modules_private.food_modules_release(i.id,'cancelled');
   end loop;
   update public.food_module_order_parts set status='cancelled' where order_id=p_order;
   perform food_modules_private.food_modules_recalculate(p_order);
   update public.food_module_orders set status='cancelled' where id=p_order;
 end if;
 perform food_modules_private.food_modules_audit(p_store,'rental.'||p_decision,p_order);
 return jsonb_build_object('order_id',p_order,'decision',p_decision);
end $$;
revoke all on function public.food_rental_decide_v1(uuid,uuid,text,text,bigint,text) from public,anon;
grant execute on function public.food_rental_decide_v1(uuid,uuid,text,text,bigint,text) to authenticated;

-- Calendário público (via Edge Function/service_role): unidades livres por produto e por dia.
create function public.food_rental_public_availability(p_store uuid,p_offer_ids uuid[],p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>92 then raise exception 'Período inválido (máximo 93 dias).'; end if;
 if coalesce(array_length(p_offer_ids,1),0) not between 1 and 50 then raise exception 'Informe de 1 a 50 produtos.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('offer_id',a.offer_id,'name',o.name,'units',a.units,'days',(
   select jsonb_agg(jsonb_build_object('day',d::date,'free',case when a.maintenance then 0 else greatest(a.units-(
     select count(*) from public.food_rental_reservations r where r.offer_id=a.offer_id
       and r.starts_at<d+interval '1 day' and r.ends_at>d
       and (r.status in ('requested','reserved') or (r.checked_out_at is not null and r.returned_at is null))),0) end) order by d)
   from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d)) order by o.name)
   from public.food_rental_assets a join public.food_module_offers o on o.id=a.offer_id
   where a.store_id=p_store and a.offer_id=any(p_offer_ids) and o.active and o.published),'[]'::jsonb);
end $$;
revoke all on function public.food_rental_public_availability(uuid,uuid[],date,date) from public,anon,authenticated;
grant execute on function public.food_rental_public_availability(uuid,uuid[],date,date) to service_role;

create or replace function public.food_modules_customer(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 o public.food_module_orders%rowtype; s public.food_stores%rowtype; m public.food_module_settings%rowtype;
 offer public.food_module_offers%rowtype; ci record; x jsonb; terms jsonb; arr jsonb; part uuid; item uuid; ord uuid;
 seller uuid; ver uuid; org uuid; token text; req uuid; qty integer; limit_qty integer; lead integer; urgent boolean;
 starts timestamptz; ends timestamptz; unit_cents bigint; base_cents bigint; line_cents bigint; discount integer; urgency_rate integer;
begin
 -- ACL service_role: somente a nova Edge Function valida origem, Turnstile e rate limit.
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' and session_user<>'postgres' then raise exception 'Acesso negado.' using errcode='42501'; end if;
 token:=p_data->>'token';
 if token is null or token !~ '^[a-f0-9]{64}$' then raise exception 'Credencial inválida.' using errcode='42501'; end if;
 if p_action='create' then
   seller:=(p_data->>'seller_store_id')::uuid; req:=(p_data->>'request_id')::uuid;
   perform pg_advisory_xact_lock(hashtextextended(seller::text||req::text,0));
   select * into o from public.food_module_orders where seller_store_id=seller and request_id=req;
   if found then
     if o.capability_hash<>sha256(convert_to(token,'UTF8')) then raise exception 'Credencial inválida.' using errcode='42501'; end if;
     return food_modules_private.food_modules_customer_view(o.id);
   end if;
   select * into strict s from public.food_stores where id=seller;
   select * into strict m from public.food_module_settings where store_id=seller;
   starts:=(p_data->>'scheduled_for')::timestamptz; ends:=(p_data->>'ends_at')::timestamptz;
   if starts is null or ends is null or starts<=now() or ends<=starts or ends>starts+interval '30 days' then raise exception 'Informe agendamento e término futuros válidos (até 30 dias).'; end if;
   ver:=nullif(p_data->>'version_id','')::uuid;
   if ver is not null then
     if not food_modules_private.food_modules_enabled(seller,'combos') then raise exception 'Combos desativados.'; end if;
     perform 1 from public.food_combo_versions where id=ver and seller_store_id=seller and published for update;
     if not found then raise exception 'Combo indisponível.'; end if;
     select jsonb_agg(jsonb_build_object('offer_id',i.offer_id,'quantity',i.quantity,'combo_item_id',i.id,'terms',i.snapshot,'discount_bps',i.discount_bps)) into arr
       from public.food_combo_items i where i.version_id=ver and i.approval='approved';
     if exists(select 1 from public.food_combo_items where version_id=ver and approval<>'approved') then raise exception 'Combo sem aprovação.'; end if;
   else
     arr:=p_data->'items';
   end if;
   if jsonb_typeof(arr) is distinct from 'array' or jsonb_array_length(arr) not between 1 and 50 then raise exception 'Pedido precisa de 1 a 50 itens.'; end if;
   insert into public.food_module_orders(organization_id,seller_store_id,version_id,request_id,capability_hash,customer_name,customer_phone,scheduled_for,ends_at)
     values(m.organization_id,seller,ver,req,sha256(convert_to(token,'UTF8')),trim(p_data->>'customer_name'),trim(p_data->>'customer_phone'),starts,ends) returning id into ord;
   -- Locks em ordem estável impedem overselling e reservas simultâneas do mesmo ativo.
   for x in select value from jsonb_array_elements(arr) order by value->>'offer_id' loop
     select * into strict offer from public.food_module_offers where id=(x->>'offer_id')::uuid and active and published for update;
     if ver is null and offer.store_id<>seller then raise exception 'Venda direta exige oferta da loja vendedora.'; end if;
     if not food_modules_private.food_modules_enabled(offer.store_id,case offer.kind when 'rental' then 'rentals' when 'custom' then 'custom' when 'printing3d' then 'custom' else 'events' end)
       or (ver is not null and not food_modules_private.food_modules_enabled(offer.store_id,'combos')) then raise exception 'Módulo do fornecedor desativado.'; end if;
     select * into strict m from public.food_module_settings where store_id=offer.store_id;
     qty:=(x->>'quantity')::integer;
     terms:=case when ver is null then jsonb_build_object('name',offer.name,'kind',offer.kind,'price_cents',offer.price_cents,'ready_now',offer.ready_now,'max_quantity',offer.max_quantity,'lead_hours',offer.lead_hours) else x->'terms' end;
     limit_qty:=least(offer.max_quantity,m.max_quantity,(terms->>'max_quantity')::integer);
     if qty is null or qty<1 or qty>limit_qty then raise exception 'Quantidade excede limite do fornecedor.'; end if;
     lead:=greatest(offer.lead_hours,m.lead_hours,(terms->>'lead_hours')::integer);
     urgent:=starts<now()+make_interval(hours=>lead); urgency_rate:=case when urgent then m.urgency_bps else 0 end;
     discount:=case when ver is null then 0 else (x->>'discount_bps')::integer end;
     unit_cents:=(terms->>'price_cents')::bigint;
     base_cents:=round(unit_cents::numeric*qty*(10000-discount)/10000);
     line_cents:=round(base_cents::numeric*(10000+urgency_rate)/10000);
     terms:=terms||jsonb_build_object('lead_hours',lead,'max_quantity',limit_qty,'urgent',urgent,'urgency_bps',urgency_rate,'discount_bps',discount,'stock_tracked',offer.stock_quantity is not null);
     if offer.kind='rental' then
       if qty<>1 then raise exception 'Cadastre cada ativo de aluguel separadamente; quantidade deve ser 1.'; end if;
       perform 1 from public.food_rental_assets where offer_id=offer.id and not maintenance for update;
       if not found then raise exception 'Ativo em manutenção ou indisponível.'; end if;
       -- Conflito e quantidade são decididos pelo guard food_rental_guard (com locks), inclusive reservas pendentes.
     end if;
     if offer.stock_quantity is not null then
       if offer.stock_quantity-offer.reserved_quantity<qty then raise exception 'Saldo destinado ao módulo insuficiente.'; end if;
       update public.food_module_offers set reserved_quantity=reserved_quantity+qty where id=offer.id;
     end if;
     insert into public.food_module_order_parts(order_id,organization_id,store_id,code,scheduled_for,urgency)
       select ord,offer.organization_id,offer.store_id,code,starts,case when urgent then 'pending' else 'not_needed' end from public.food_module_orders where id=ord
       on conflict(order_id,store_id) do update set urgency=case when excluded.urgency='pending' then 'pending' else food_module_order_parts.urgency end returning id into part;
     insert into public.food_module_order_items(order_id,part_id,organization_id,store_id,offer_id,combo_item_id,quantity,snapshot,total_cents)
       values(ord,part,offer.organization_id,offer.store_id,offer.id,case when ver is not null then (x->>'combo_item_id')::uuid end,qty,terms,line_cents) returning id into item;
     if offer.kind='rental' then
       insert into public.food_rental_reservations(offer_id,item_id,organization_id,store_id,starts_at,ends_at) values(offer.id,item,offer.organization_id,offer.store_id,starts,ends);
     end if;
     perform food_modules_private.food_modules_audit(offer.store_id,'part.created',part);
   end loop;
   perform food_modules_private.food_modules_recalculate(ord);
   perform food_modules_private.food_modules_audit(seller,'order.created',ord);
 else
   ord:=(p_data->>'order_id')::uuid;
   select * into strict o from public.food_module_orders where id=ord for update;
   if o.capability_hash<>sha256(convert_to(token,'UTF8')) then raise exception 'Credencial inválida.' using errcode='42501'; end if;
   if p_action='remove' then
     if o.status<>'draft' or o.expires_at<=now() then raise exception 'Revisão encerrada ou expirada.'; end if;
     item:=(p_data->>'item_id')::uuid;
     perform 1 from public.food_module_order_items where id=item and order_id=ord and status='active';
     if not found then raise exception 'Item indisponível.'; end if;
     perform food_modules_private.food_modules_release(item,'removed');
     perform food_modules_private.food_modules_recalculate(ord);
     perform food_modules_private.food_modules_audit(o.seller_store_id,'customer.item_removed',item);
   elsif p_action='freeze' then
     if o.status not in ('draft','payment_pending') or o.expires_at<=now() or o.total_cents<=0 then raise exception 'Pedido indisponível ou vazio.'; end if;
     if exists(select 1 from public.food_module_order_parts where order_id=ord and total_cents>0 and urgency in ('pending','rejected')) then raise exception 'Prazo mínimo não atendido: aguarde decisão de urgência dos fornecedores ou remova os itens recusados.'; end if;
     select * into strict s from public.food_stores where id=o.seller_store_id;
     if not s.pix_enabled then raise exception 'Pix da loja vendedora indisponível.'; end if;
     if o.total_cents is distinct from (p_data->>'expected_cents')::bigint then raise exception 'Total alterado. Revise o pedido.'; end if;
     update public.food_module_orders set status='payment_pending',charged_cents=total_cents,
       pix_snapshot=jsonb_build_object('receiptMode',s.pix_receipt_mode,'key',s.pix_key,'copyPaste',s.pix_copy_paste,'receiver',s.pix_holder_name,'city',s.city)
       where id=ord;
     perform food_modules_private.food_modules_audit(o.seller_store_id,'charge.created',ord);
   elsif p_action<>'get' then raise exception 'Comando público desconhecido.';
   end if;
 end if;
 return food_modules_private.food_modules_customer_view(ord);
end $$;
revoke all on function public.food_modules_customer(text,jsonb) from public,anon,authenticated;
grant execute on function public.food_modules_customer(text,jsonb) to service_role;
commit;

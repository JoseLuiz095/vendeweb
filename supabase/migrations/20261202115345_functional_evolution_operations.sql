-- shared_future: opt-in operations; no existing product, price or reservation is changed.
begin;
alter table public.food_combo_versions add column store_only boolean not null default false;
alter table public.food_module_settings add column rental_requires_deposit boolean not null default false;
alter table public.food_rental_reservations drop constraint food_rental_reservations_status_check;
alter table public.food_rental_reservations add constraint food_rental_reservations_status_check check(status in ('requested','reserved','returned','cancelled'));

create table public.food_module_catalog_sources (
 offer_id uuid primary key references public.food_module_offers(id),
 store_id uuid not null references public.food_stores(id),
 product_id uuid not null references public.food_products(id),
 location_id uuid references public.food_stock_locations(id),
 unique(offer_id,store_id)
);
create table public.food_module_catalog_holds (
 item_id uuid primary key references public.food_module_order_items(id),
 store_id uuid not null references public.food_stores(id),
 product_id uuid not null references public.food_products(id),
 location_id uuid not null references public.food_stock_locations(id),
 quantity integer not null check(quantity>0),
 state text not null check(state in ('reserved','paid','delivered','released','return_pending','returned')),
 updated_at timestamptz not null default now()
);
create index food_module_catalog_holds_store on public.food_module_catalog_holds(store_id,item_id);
alter table public.food_module_catalog_sources enable row level security;
alter table public.food_module_catalog_holds enable row level security;
revoke all on public.food_module_catalog_sources,public.food_module_catalog_holds from public,anon,authenticated;
grant select on public.food_module_catalog_sources,public.food_module_catalog_holds to authenticated;
create policy catalog_sources_read on public.food_module_catalog_sources for select to authenticated using(public.food_is_store_admin(store_id));
create policy catalog_holds_read on public.food_module_catalog_holds for select to authenticated using(public.food_is_store_admin(store_id));

create table public.food_rental_event_logistics(order_id uuid primary key references public.food_module_orders(id),store_id uuid not null references public.food_stores(id),responsible text not null default '' check(length(responsible)<=120),address text not null default '' check(length(address)<=500),delivery_at timestamptz,collection_at timestamptz,notes text not null default '' check(length(notes)<=2000),check(collection_at is null or delivery_at is null or collection_at>delivery_at));
alter table public.food_rental_event_logistics enable row level security;
revoke all on public.food_rental_event_logistics from public,anon,authenticated;
grant select on public.food_rental_event_logistics to authenticated;
create policy rental_event_logistics_read on public.food_rental_event_logistics for select to authenticated using(public.food_is_store_admin(store_id));

-- A source is a reference, never a copy of the product's physical stock.
create function food_modules_private.catalog_hold() returns trigger language plpgsql security definer set search_path='' as $$
declare src public.food_module_catalog_sources%rowtype; h public.food_module_catalog_holds%rowtype;
 p public.food_products%rowtype; previous_location text; reserved integer;
begin
 if tg_op='INSERT' then
  select * into src from public.food_module_catalog_sources where offer_id=new.offer_id;
  if not found then return new; end if;
  select * into strict p from public.food_products where id=src.product_id and store_id=new.store_id and active for update;
  if not exists(select 1 from public.food_module_offers where id=new.offer_id and stock_quantity is null) then raise exception 'Oferta vinculada não possui um segundo saldo.'; end if;
  if p.track_stock then
   if src.location_id is null or not exists(select 1 from public.food_stock_locations where id=src.location_id and store_id=new.store_id and active) then raise exception 'Selecione um local ativo da mesma loja.'; end if;
   previous_location:=current_setting('food.order_stock_location',true);
   perform set_config('food.order_stock_location',src.location_id::text,true);
   select reserved_quantity into reserved from public.food_reserve_product_inventory(p.id,new.quantity,false);
   perform set_config('food.order_stock_location',coalesce(previous_location,''),true);
   if reserved<>new.quantity then raise exception 'Saldo insuficiente no local selecionado.'; end if;
   insert into public.food_module_catalog_holds values(new.id,new.store_id,p.id,src.location_id,new.quantity,'reserved',now());
  end if;
 else
  if new.status='removed' and old.status<>'removed' and exists(select 1 from public.food_module_orders o join public.food_combo_versions v on v.id=o.version_id where o.id=new.order_id and v.store_only) then raise exception 'O combo da loja possui composição fechada. Solicite uma nova proposta à loja.'; end if;
  if new.status='cancelled' then update public.food_rental_reservations set status='cancelled' where item_id=new.id and status='requested'; end if;
  select * into h from public.food_module_catalog_holds where item_id=new.id for update;
  if not found then return new; end if;
  if new.inventory_state='consumed' and h.state='reserved' then
   -- Payment does not prove pickup/delivery: retain the existing reservation.
   update public.food_module_catalog_holds set state='paid',updated_at=now() where item_id=new.id;
  elsif new.inventory_state='released' and h.state in ('reserved','paid') then
   perform 1 from public.food_products where id=h.product_id for update;
   previous_location:=current_setting('food.order_stock_location',true);
   perform set_config('food.order_stock_location',h.location_id::text,true);
   update public.food_products set stock_reserved_quantity=stock_reserved_quantity-h.quantity where id=h.product_id;
   perform set_config('food.order_stock_location',coalesce(previous_location,''),true);
   update public.food_module_catalog_holds set state='released',updated_at=now() where item_id=new.id;
  elsif new.inventory_state='released' and h.state='delivered' then
   -- A cancelled sale is not evidence of a physical return.
   update public.food_module_catalog_holds set state='return_pending',updated_at=now() where item_id=new.id;
  end if;
 end if;
 return new;
end $$;
create trigger food_module_catalog_hold after insert or update on public.food_module_order_items for each row execute function food_modules_private.catalog_hold();
revoke all on function food_modules_private.catalog_hold() from public,anon,authenticated;

-- Preserve the original rental protection and only opt new requests into deposit confirmation.
create or replace function food_modules_private.food_rental_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare in_maintenance boolean;
begin
 if tg_op='UPDATE' and row(new.offer_id,new.item_id,new.organization_id,new.store_id,new.starts_at,new.ends_at) is distinct from row(old.offer_id,old.item_id,old.organization_id,old.store_id,old.starts_at,old.ends_at) then raise exception 'Equipamento e período de uma reserva existente são preservados.'; end if;
 if tg_op='INSERT' and new.status='reserved' and exists(select 1 from public.food_module_settings where store_id=new.store_id and rental_requires_deposit) then new.status:='requested'; end if;
 if new.status='reserved' and (tg_op='INSERT' or old.status<>'reserved') then
  select maintenance into strict in_maintenance from public.food_rental_assets where offer_id=new.offer_id for update;
  if in_maintenance then raise exception 'Ativo em manutenção ou indisponível.'; end if;
  if exists(select 1 from public.food_rental_reservations r where r.offer_id=new.offer_id and r.id<>new.id and ((r.status='reserved' and r.starts_at<new.ends_at and r.ends_at>new.starts_at) or (r.checked_out_at is not null and r.returned_at is null and r.starts_at<new.ends_at and greatest(r.ends_at,clock_timestamp())>new.starts_at))) then raise exception 'Ativo já reservado neste período.'; end if;
 end if;
 return new;
end $$;

create function food_modules_private.catalog_source_guard() returns trigger language plpgsql security definer set search_path='' as $$begin if new.stock_quantity is not null and exists(select 1 from public.food_module_catalog_sources where offer_id=new.id) then raise exception 'Oferta vinculada usa o estoque do catálogo, sem saldo separado.'; end if; return new; end $$;
create trigger food_module_catalog_source_guard before update on public.food_module_offers for each row execute function food_modules_private.catalog_source_guard();
revoke all on function food_modules_private.catalog_source_guard() from public,anon,authenticated;

-- New API delegates established actions; no replacement of legacy checkout or contracts.
create function public.food_evolution_command_v1(p_store uuid,p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid; result jsonb; obj uuid; v uuid; p public.food_products%rowtype;
 h public.food_module_catalog_holds%rowtype; previous_location text; rental_count integer; amount bigint; ref text;
begin
 if auth.uid() is null or not public.food_is_store_admin(p_store) then raise exception 'Gestão da mesma loja obrigatória.' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Dados inválidos.'; end if;
 select organization_id into org from public.food_module_settings where store_id=p_store;
 if org is null then raise exception 'Configure os módulos da loja antes de continuar.'; end if;
 if p_action='own_combo_save' then
  if jsonb_typeof(p_data->'items') is distinct from 'array' then raise exception 'Informe os componentes.'; end if;
  if exists(select 1 from jsonb_array_elements(p_data->'items') x left join public.food_module_offers o on o.id=(x->>'offer_id')::uuid where o.id is null or o.store_id<>p_store or not o.active or not o.published) then raise exception 'O combo deve conter apenas ofertas publicadas da própria loja.'; end if;
  if exists(select 1 from jsonb_array_elements(p_data->'items') x join public.food_module_offers o on o.id=(x->>'offer_id')::uuid where o.kind='product' and not exists(select 1 from public.food_module_catalog_sources s where s.offer_id=o.id)) then raise exception 'Vincule os produtos ao catálogo e ao local antes de criar o combo, sem duplicar saldo.'; end if;
  if exists(select 1 from jsonb_array_elements(p_data->'items') x group by x->>'offer_id' having count(*)>1) then raise exception 'Componente repetido.'; end if;
  if nullif(p_data->>'combo_id','') is not null and exists(select 1 from public.food_combo_versions where combo_id=(p_data->>'combo_id')::uuid and not store_only) then raise exception 'Crie um novo combo próprio; o legado com fornecedores será preservado.'; end if;
  result:=public.food_modules_command(p_store,'combo_save',p_data); obj:=(result->>'id')::uuid;
  update public.food_combo_versions set store_only=true where id=obj and seller_store_id=p_store;
  update public.food_combo_items set approval='approved',approved_by=auth.uid(),approved_at=now() where version_id=obj and store_id=p_store;
 elsif p_action='catalog_offer' then
  select * into strict p from public.food_products where id=(p_data->>'product_id')::uuid and store_id=p_store and active for update;
  obj:=coalesce(nullif(p_data->>'id','')::uuid,gen_random_uuid());
  if exists(select 1 from public.food_module_order_items where offer_id=obj) then raise exception 'Oferta com histórico: preserve o vínculo e crie uma nova oferta para outra origem.'; end if;
  if coalesce(p_data->>'kind','') not in ('product','printing3d','rental') then raise exception 'Tipo de vínculo inválido.'; end if;
  if p_data->>'kind'='rental' and p.track_stock then raise exception 'Equipamento de aluguel não pode consumir saldo de venda. Revise a ficha do produto.'; end if;
  if (p.track_stock or nullif(p_data->>'location_id','') is not null) and not exists(select 1 from public.food_stock_locations where id=nullif(p_data->>'location_id','')::uuid and store_id=p_store and active) then raise exception 'Selecione o ponto/local ativo da própria loja.'; end if;
  if exists(select 1 from public.food_module_offers where id=obj and stock_quantity is not null) then raise exception 'Não converta saldo alocado em vínculo. Crie uma nova oferta.'; end if;
  result:=public.food_modules_command(p_store,'offer_save',p_data||jsonb_build_object('id',obj,'name',p.name,'price_cents',round(coalesce(p.promotional_price,p.price)*100),'stock_quantity',null,'ready_now',not p.made_to_order,'lead_hours',greatest(p.production_days*24,coalesce((p_data->>'lead_hours')::integer,0))));
  insert into public.food_module_catalog_sources(offer_id,store_id,product_id,location_id) values(obj,p_store,p.id,case when p_data->>'kind'<>'rental' then nullif(p_data->>'location_id','')::uuid end)
   on conflict(offer_id) do update set product_id=excluded.product_id,location_id=excluded.location_id;
 elsif p_action='rental_logistics' then
  obj:=(p_data->>'order_id')::uuid;
  perform 1 from public.food_module_orders where id=obj and seller_store_id=p_store for update;
  if not found or not exists(select 1 from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id where i.order_id=obj and r.store_id=p_store) then raise exception 'Evento de aluguel da mesma loja obrigatório.'; end if;
  insert into public.food_rental_event_logistics(order_id,store_id,responsible,address,delivery_at,collection_at,notes) values(obj,p_store,trim(coalesce(p_data->>'responsible','')),trim(coalesce(p_data->>'address','')),nullif(p_data->>'delivery_at','')::timestamptz,nullif(p_data->>'collection_at','')::timestamptz,trim(coalesce(p_data->>'notes',''))) on conflict(order_id) do update set responsible=excluded.responsible,address=excluded.address,delivery_at=excluded.delivery_at,collection_at=excluded.collection_at,notes=excluded.notes;
 elsif p_action='rental_policy' then
  if jsonb_typeof(p_data->'requires_deposit') is distinct from 'boolean' then raise exception 'Escolha quando a data é garantida.'; end if;
  update public.food_module_settings set rental_requires_deposit=(p_data->>'requires_deposit')::boolean where store_id=p_store;
  obj:=p_store;
 elsif p_action='rental_confirm' then
  obj:=(p_data->>'order_id')::uuid; amount:=(p_data->>'deposit_cents')::bigint; ref:=trim(coalesce(p_data->>'reference',''));
  if amount is null or amount<=0 or length(ref) not between 3 and 200 then raise exception 'Informe o sinal recebido e sua referência conferida.'; end if;
  perform 1 from public.food_module_orders where id=obj and seller_store_id=p_store and status<>'cancelled' and (status='paid' or expires_at>now()) for update;
  if not found then raise exception 'Solicitação cancelada, expirada ou de outra loja.'; end if;
  -- Acquire every equipment lock in the same order as checkout; all-or-nothing.
  perform 1 from public.food_module_offers where id in(select r.offer_id from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id where i.order_id=obj and r.store_id=p_store) order by id for update;
  select count(*) into rental_count from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id where i.order_id=obj and r.store_id=p_store and r.status='requested';
  if rental_count=0 then
   if exists(select 1 from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id where i.order_id=obj and r.store_id=p_store and r.status='reserved') and not exists(select 1 from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id where i.order_id=obj and r.store_id=p_store and (r.status<>'reserved' or r.deposit_reference is distinct from ref)) and amount=(select sum(r.deposit_cents) from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id where i.order_id=obj and r.store_id=p_store) then return jsonb_build_object('id',obj,'duplicate',true); end if;
   raise exception 'Nenhuma solicitação aguardando sinal neste pedido.';
  end if;
  if exists(select 1 from public.food_module_order_items where order_id=obj and store_id<>p_store) then raise exception 'Use a operação legada para pedidos com fornecedores.'; end if;
  select rr.id into v from public.food_rental_reservations rr join public.food_module_order_items ii on ii.id=rr.item_id where ii.order_id=obj and rr.status='requested' order by rr.id limit 1;
  update public.food_rental_reservations r set status='reserved',deposit_cents=case when r.id=v then amount else 0 end,deposit_reference=ref
   from public.food_module_order_items i where i.id=r.item_id and i.order_id=obj and r.store_id=p_store and r.status='requested';
  -- Signal is recorded once for the set, not repeated as income per asset.
 elsif p_action in ('catalog_fulfill','catalog_return') then
  obj:=(p_data->>'order_id')::uuid;
  perform 1 from public.food_module_orders where id=obj and seller_store_id=p_store and (status='paid' or p_action='catalog_return') for update;
  if not found then raise exception 'Pedido pago da mesma loja obrigatório para entregar.'; end if;
  if length(trim(coalesce(p_data->>'reference','')))<3 then raise exception 'Registre a conferência física.'; end if;
  perform 1 from public.food_products where id in(select held.product_id from public.food_module_catalog_holds held join public.food_module_order_items i on i.id=held.item_id where i.order_id=obj) order by id for update;
  for h in select held.* from public.food_module_catalog_holds held join public.food_module_order_items i on i.id=held.item_id where i.order_id=obj and held.store_id=p_store and held.state=case when p_action='catalog_return' then 'return_pending' else 'paid' end order by held.product_id,held.item_id for update of held loop
   previous_location:=current_setting('food.order_stock_location',true); perform set_config('food.order_stock_location',h.location_id::text,true);
   if p_action='catalog_fulfill' then
    update public.food_products set stock_quantity=stock_quantity-h.quantity,stock_reserved_quantity=stock_reserved_quantity-h.quantity where id=h.product_id and stock_quantity>=h.quantity and stock_reserved_quantity>=h.quantity;
    if not found then raise exception 'Saldo físico insuficiente para entregar. Confira o local.'; end if;
   else update public.food_products set stock_quantity=stock_quantity+h.quantity where id=h.product_id; end if;
   perform set_config('food.order_stock_location',coalesce(previous_location,''),true);
   update public.food_module_catalog_holds set state=case when p_action='catalog_return' then 'returned' else 'delivered' end,updated_at=now() where item_id=h.item_id;
  end loop;
 else raise exception 'Ação de evolução desconhecida.'; end if;
 perform food_modules_private.food_modules_audit(p_store,p_action,obj,jsonb_build_object('reference',left(p_data->>'reference',200)));
 return coalesce(result,jsonb_build_object('id',obj));
end $$;
revoke all on function public.food_evolution_command_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.food_evolution_command_v1(uuid,text,jsonb) to authenticated;

create function public.food_catalog_rental_link_v1(p_product uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('offer_id',o.id,'store_id',o.store_id) from public.food_module_catalog_sources src join public.food_module_offers o on o.id=src.offer_id join public.food_products p on p.id=src.product_id and p.store_id=src.store_id where p.id=p_product and p.active and o.active and o.published and o.kind='rental' and food_modules_private.food_modules_enabled(o.store_id,'rentals') order by o.id limit 1
$$;
revoke all on function public.food_catalog_rental_link_v1(uuid) from public;
grant execute on function public.food_catalog_rental_link_v1(uuid) to anon,authenticated;
create function food_modules_private.catalog_rental_checkout_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.food_catalog_rental_link_v1(new.product_id) is not null then raise exception 'Este item é alugado. Consulte o período e envie a solicitação no catálogo de eventos da loja.'; end if;
 return new;
end $$;
create trigger food_catalog_rental_checkout_guard before insert on public.food_order_items for each row execute function food_modules_private.catalog_rental_checkout_guard();
revoke all on function food_modules_private.catalog_rental_checkout_guard() from public,anon,authenticated;

-- Keep the established capability-protected projection and add only operational states.
alter function food_modules_private.food_modules_customer_view(uuid) rename to food_modules_customer_view_before_evolution;
create function food_modules_private.food_modules_customer_view(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select food_modules_private.food_modules_customer_view_before_evolution(p_order)||jsonb_build_object('store_only',coalesce((select v.store_only from public.food_module_orders o join public.food_combo_versions v on v.id=o.version_id where o.id=p_order),false),
 'rentals',coalesce((select jsonb_agg(jsonb_build_object('name',i.snapshot->>'name','status',r.status,'starts_at',r.starts_at,'ends_at',r.ends_at,'checked_out',r.checked_out_at is not null,'returned',r.returned_at is not null,'deposit_cents',r.deposit_cents)) from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id where i.order_id=p_order),'[]'::jsonb))
$$;
revoke all on function food_modules_private.food_modules_customer_view(uuid) from public,anon,authenticated;
alter function public.food_modules_catalog(uuid) rename to food_modules_catalog_before_evolution;
revoke all on function public.food_modules_catalog_before_evolution(uuid) from public,anon,authenticated;
create function public.food_modules_catalog(p_seller uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select result||jsonb_build_object('rental_requires_deposit',coalesce((select rental_requires_deposit from public.food_module_settings where store_id=p_seller),false),'combos',coalesce((select jsonb_agg(x||jsonb_build_object('store_only',coalesce((select store_only from public.food_combo_versions where id=(x->>'id')::uuid),false))) from jsonb_array_elements(result->'combos') x),'[]'::jsonb)) from (select public.food_modules_catalog_before_evolution(p_seller) result) base
$$;
revoke all on function public.food_modules_catalog(uuid) from public;
grant execute on function public.food_modules_catalog(uuid) to anon,authenticated,service_role;
commit;

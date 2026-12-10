-- Encomendas públicas: só produtos habilitados podem consumir saldo futuro.
-- Não altera estoque físico, lançamentos administrativos ou regras de aluguel.
begin;
set local lock_timeout = '5s';
create or replace function public.food_guard_public_item_future_stock()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  o public.food_orders%rowtype;
  p public.food_products%rowtype;
  v_location uuid;
  v_available integer;
  v_days integer;
  v_tz text;
begin
  select * into o from public.food_orders where id=new.order_id;
  if not found or o.source <> 'site' or new.product_id is null then return new; end if;
  select * into p from public.food_products where id=new.product_id and store_id=o.store_id for update;
  if not found then raise exception 'Produto indisponível nesta loja.'; end if;
  if not p.track_stock then return new; end if;
  v_location:=o.stock_location_id;
  if v_location is null then
    select id into v_location from public.food_stock_locations where store_id=o.store_id and is_default;
  end if;
  select greatest(stock_quantity-stock_reserved_quantity,0) into v_available
    from public.food_product_location_stock
    where store_id=o.store_id and product_id=p.id and location_id=v_location for update;
  if not found then raise exception 'Produto sem saldo no local selecionado.'; end if;
  if v_available>=new.quantity then return new; end if;
  if not coalesce(p.party_order_enabled,false) and (not coalesce(p.made_to_order,false) or v_available>0) then
    raise exception 'Quantidade indisponível para % neste ponto.',p.name;
  end if;
  select coalesce(nullif(opening_hours->>'timezone',''),'America/Sao_Paulo') into v_tz
    from public.food_stores where id=o.store_id;
  v_days:=greatest(1,case when p.party_order_enabled then coalesce(p.party_lead_time_days,0) else coalesce(p.production_days,1) end);
  if o.scheduled_for is null or (o.scheduled_for at time zone v_tz)::date < (now() at time zone v_tz)::date+v_days then
    raise exception 'A encomenda de % requer agendamento com pelo menos % dia(s) de antecedência.',p.name,v_days;
  end if;
  return new;
end $$;
revoke all on function public.food_guard_public_item_future_stock() from public,anon,authenticated;
drop trigger if exists food_guard_public_item_future_stock on public.food_order_items;
create trigger food_guard_public_item_future_stock before insert on public.food_order_items
for each row execute function public.food_guard_public_item_future_stock();

-- A compra em dinheiro via QR de retirada só pode ser entregue automaticamente se for imediata.
CREATE OR REPLACE FUNCTION public.food_create_public_order_with_receipt_v1(payload jsonb)
 RETURNS TABLE(order_id uuid, order_number bigint, order_total numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_store uuid := (payload->>'store_id')::uuid;
  v_point uuid := nullif(payload->>'receipt_pickup_location_id','')::uuid;
  v_request uuid := nullif(payload->>'public_request_id','')::uuid;
  v_existing boolean;
  v_inserted integer;
  v_result record;
  v_order public.food_orders%rowtype;
begin
  if v_point is not null then
    perform 1 from public.food_pickup_locations p
      join public.food_stock_locations l on l.id=p.stock_location_id and l.store_id=p.store_id and l.active
      where p.id=v_point and p.store_id=v_store and p.active and p.is_public for share of p,l;
    if not found then raise exception 'O ponto de origem do comprovante está indisponível. Confira o link da loja.' using errcode='22023'; end if;
  end if;
  select exists(select 1 from public.food_orders o where o.store_id=v_store and o.public_request_id=v_request)
    into v_existing;
  for v_result in select * from public.food_create_public_order(payload-'receipt_pickup_location_id') loop
    insert into public.food_order_receipt_sources(order_id,store_id,pickup_location_id)
      select o.id,o.store_id,v_point from public.food_orders o where o.id=v_result.order_id and o.store_id=v_store
      on conflict on constraint food_order_receipt_sources_pkey do nothing;
    get diagnostics v_inserted = row_count;
    if not exists(select 1 from public.food_order_receipt_sources s where s.order_id=v_result.order_id and s.store_id=v_store) then
      raise exception 'Não foi possível validar a origem do pedido';
    end if;

    select * into v_order from public.food_orders o where o.id=v_result.order_id and o.store_id=v_store for update;
    if not v_existing and v_inserted=1 and v_point is not null and v_order.payment_method='cash'
       and v_order.payment_status='pending' and v_order.status='received' and v_order.scheduled_for is null
       and v_order.delivery_type='pickup' and v_order.pickup_location_id=v_point then
      if not exists(select 1 from public.food_pickup_locations p
          join public.food_stock_locations l on l.id=p.stock_location_id and l.store_id=p.store_id and l.active
          where p.id=v_point and p.store_id=v_store and l.id=v_order.stock_location_id) then
        raise exception 'O estoque do pedido não corresponde ao ponto de retirada.' using errcode='23514';
      end if;
      -- O trigger de entrega baixa a reserva e reverte toda a transação em caso de falha.
      update public.food_orders set status='delivered',updated_at=now() where id=v_order.id and store_id=v_store;
      insert into public.food_platform_event_log(store_id,kind,action,result,route,metadata)
        values(v_store,'audit','cash_point_pickup_completed','success','/finalizar',
          jsonb_build_object('order_id',v_order.id,'pickup_location_id',v_point));
    end if;
    return query select v_result.order_id::uuid,v_result.order_number::bigint,v_result.order_total::numeric;
  end loop;
end $function$;
revoke all on function public.food_create_public_order_with_receipt_v1(jsonb) from public,anon,authenticated;
grant execute on function public.food_create_public_order_with_receipt_v1(jsonb) to service_role;
notify pgrst,'reload schema';
commit;

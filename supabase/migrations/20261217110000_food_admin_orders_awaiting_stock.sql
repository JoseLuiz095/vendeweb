-- Open manual orders can await physical stock without a promised date.
-- The opt-in is scoped to this order during item insertion. Public orders and
-- legacy callers keep their existing reservation rules.
do $migration$
declare
  definition text := pg_get_functiondef('public.food_create_admin_order_v1(jsonb)'::regprocedure);
  previous_guard constant text := $sql$and (v_allow_future or (p.availability_status<>'unavailable'$sql$;
  next_guard constant text := $sql$and ((v_allow_backorder and p.availability_status<>'unavailable' and p.stock_status<>'unavailable') or (not v_allow_backorder and v_allow_future) or (p.availability_status<>'unavailable'$sql$;
  items_loop constant text := $sql$  for v_item in select * from jsonb_array_elements(v_items_calculated) loop$sql$;
  order_result constant text := $sql$  return query select v_order_id,v_order_number,v_subtotal;$sql$;
begin
  if strpos(definition, next_guard) > 0 then return; end if;
  if strpos(definition, previous_guard) = 0 or strpos(definition, items_loop) = 0 or strpos(definition, order_result) = 0 then
    raise exception 'A definição de pedido avulso diverge da versão esperada.';
  end if;
  definition := replace(definition, '  v_items_calculated jsonb', $sql$  v_allow_backorder boolean := coalesce(payload->'allow_backorder' = 'true'::jsonb, false);
  v_previous_backorder text;
  v_items_calculated jsonb$sql$);
  definition := replace(definition, '  if nullif(payload->>''scheduled_for'','''') is not null then', $sql$  if v_allow_backorder and v_status not in ('received','confirmed','preparing') then
    raise exception 'Registre a encomenda como pedido aberto e conclua após repor o estoque.' using errcode='23514';
  end if;
  if nullif(payload->>'scheduled_for','') is not null then$sql$);
  definition := replace(definition, previous_guard, next_guard);
  definition := replace(definition, items_loop, $sql$  if v_allow_backorder then
    v_previous_backorder := current_setting('food.admin_backorder_id', true);
    perform set_config('food.admin_backorder_id', v_order_id::text, true);
  end if;
$sql$ || items_loop);
  definition := replace(definition, order_result, $sql$  if v_allow_backorder then
    perform set_config('food.admin_backorder_id', coalesce(v_previous_backorder, ''), true);
  end if;
$sql$ || order_result);
  execute definition;
end $migration$;

do $migration$
declare
  definition text := pg_get_functiondef('public.food_reserve_inventory_on_item_insert()'::regprocedure);
  previous_reservation constant text := $sql$  select r.reserved_quantity,r.awaiting_restock into v_reserved,v_awaiting from public.food_reserve_product_inventory(new.product_id,new.quantity,v_allow_future) r;$sql$;
begin
  if strpos(definition, 'food.admin_backorder_id') > 0 then return; end if;
  if strpos(definition, previous_reservation) = 0 then
    raise exception 'A definição da reserva de pedido diverge da versão esperada.';
  end if;
  definition := replace(definition, '  v_location_id uuid; v_previous_location text;', '  v_location_id uuid; v_previous_location text; v_available integer;');
  definition := replace(definition, previous_reservation, $sql$  if current_setting('food.admin_backorder_id', true) = v_order.id::text then
    -- The product is already locked above. Reserve only the physical balance
    -- of this location, including when no balance row has been opened yet.
    select greatest(stock_quantity - stock_reserved_quantity, 0) into v_available
      from public.food_product_location_stock
     where store_id = v_order.store_id and location_id = v_location_id and product_id = new.product_id
     for update;
    v_available := least(new.quantity, coalesce(v_available, 0));
    if v_available > 0 then
      select r.reserved_quantity into v_reserved from public.food_reserve_product_inventory(new.product_id, v_available, false) r;
    else
      v_reserved := 0;
    end if;
  else
$sql$ || previous_reservation || E'\n  end if;');
  execute definition;
end $migration$;

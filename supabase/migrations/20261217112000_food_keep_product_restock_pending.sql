-- Recipe reconciliation must not clear a physical product shortfall when
-- payment is confirmed or ingredient stock is replenished.
do $migration$
declare
  definition text := pg_get_functiondef('public.food_reconcile_order_recipe_consumption(uuid,boolean)'::regprocedure);
  previous_guard constant text := $sql$elsif v_order.inventory_status = 'awaiting_restock' then$sql$;
  next_guard constant text := $sql$elsif v_order.inventory_status = 'awaiting_restock' and not exists (
      select 1 from public.food_order_items oi
      join public.food_products p on p.id = oi.product_id and p.store_id = v_order.store_id
      where oi.order_id = p_order_id and p.track_stock
        and coalesce(oi.inventory_reserved_quantity, 0) < oi.quantity
        and not exists (select 1 from public.food_order_stock_movements m
                        where m.order_item_id = oi.id and m.event_type = 'sale')
    ) then$sql$;
begin
  if strpos(definition, next_guard) > 0 then return; end if;
  if strpos(definition, previous_guard) = 0 then
    raise exception 'A definição de conciliação de insumos diverge da versão esperada.';
  end if;
  execute replace(definition, previous_guard, next_guard);
end $migration$;

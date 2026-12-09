-- shared_future: preserve the installed dashboard contract and isolation.
-- Skip the expensive timezone catalog scan for the platform's known default.
-- Do not replace the rest of the RPC: historical branches differ in receipt metrics.
do $optimization$
declare
  v_definition text;
  v_updated text;
  v_pattern constant text := 'if v_tz is null or not exists[(]select 1 from pg_catalog[.]pg_timezone_names where name=v_tz[)] then v_tz:=''America/Sao_Paulo'';[[:space:]]*end if;';
  v_replacement constant text := 'if v_tz is null or v_tz = ''America/Sao_Paulo'' then
    v_tz := ''America/Sao_Paulo'';
  elsif not exists(select 1 from pg_catalog.pg_timezone_names where name=v_tz) then
    v_tz := ''America/Sao_Paulo'';
  end if;';
begin
  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p where p.oid=to_regprocedure('public.food_dashboard_metrics_v1(uuid)');
  if v_definition is null then
    raise exception 'Dashboard RPC missing; reconcile migrations before optimizing.';
  end if;
  if strpos(v_definition,v_replacement)>0 then return; end if;
  if (select count(*) from regexp_matches(v_definition,v_pattern,'g')) <> 1 then
    raise exception 'Dashboard timezone validation diverged; review before optimizing.';
  end if;
  v_updated := regexp_replace(v_definition,v_pattern,v_replacement);
  execute v_updated;
end;
$optimization$;

-- Access paths observed in the catalog, membership and store operations.
-- Non-unique indexes only; preserve FK constraints and every RLS policy.
create index if not exists food_product_images_product_sort_idx
  on public.food_product_images (product_id, sort_order);
create index if not exists food_delivery_zones_store_idx
  on public.food_delivery_zones (store_id);
create index if not exists food_store_users_user_store_idx
  on public.food_store_users (user_id, store_id);
create index if not exists food_order_items_product_idx
  on public.food_order_items (product_id);
create index if not exists food_platform_event_log_store_created_idx
  on public.food_platform_event_log (store_id, created_at desc);

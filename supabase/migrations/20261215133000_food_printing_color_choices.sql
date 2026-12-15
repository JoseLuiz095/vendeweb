alter table public.food_inventory_items
  add column printing_color_name text check (length(trim(printing_color_name)) between 1 and 80),
  add column printing_color_offered boolean not null default true;

-- NULL preserves a legacy manual color group. An empty array uses the store palette.
alter table public.food_products add column printing_color_item_ids uuid[];

create function public.food_sync_printing_product_colors(p_store uuid, p_product uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  selected_ids uuid[];
  color_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_product::text, 0));
  select printing_color_item_ids into selected_ids
  from public.food_products where id = p_product and store_id = p_store;
  if not found or not exists (
    select 1 from public.food_business_profiles where store_id = p_store and primary_segment = 'printing3d'
  ) then return; end if;

  if selected_ids is null then
    update public.food_option_groups set active = false where id = p_product and store_id = p_store;
    return;
  end if;

  insert into public.food_option_groups (id, store_id, name, kind, min_choices, max_choices, active)
  values (p_product, p_store, 'Cor', 'choice', 1, 1, false)
  on conflict (id) do nothing;

  insert into public.food_product_option_groups (store_id, product_id, option_group_id)
  values (p_store, p_product, p_product) on conflict do nothing;

  update public.food_option_groups set active = false where id = p_product and store_id = p_store;
  update public.food_option_items set active = false
  where group_id = p_product and store_id = p_store and active;

  insert into public.food_option_items (id, store_id, group_id, name, active)
  select md5(p_product::text || ':' || lower(trim(printing_color_name)))::uuid,
    p_store, p_product, min(trim(printing_color_name)), true
  from public.food_inventory_items
  where store_id = p_store and active and printing_color_offered and printing_color_name is not null
    and (cardinality(selected_ids) = 0 or id = any(selected_ids))
  group by lower(trim(printing_color_name))
  on conflict (id) do update set name = excluded.name, active = true
  where food_option_items.store_id = excluded.store_id and food_option_items.group_id = excluded.group_id;
  get diagnostics color_count = row_count;

  update public.food_option_groups set active = color_count > 0 where id = p_product and store_id = p_store;
end;
$$;
revoke all on function public.food_sync_printing_product_colors(uuid, uuid) from public, anon, authenticated;

create function public.food_refresh_printing_product_colors()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  product_id uuid;
  target_store uuid;
begin
  if TG_TABLE_NAME = 'food_products' then
    perform public.food_sync_printing_product_colors(NEW.store_id, NEW.id);
    return NEW;
  end if;

  if TG_OP = 'DELETE' then target_store := OLD.store_id;
  else target_store := NEW.store_id;
  end if;

  for product_id in select id from public.food_products
    where store_id = target_store and printing_color_item_ids is not null order by id
  loop
    perform public.food_sync_printing_product_colors(target_store, product_id);
  end loop;
  return null;
end;
$$;
revoke all on function public.food_refresh_printing_product_colors() from public, anon, authenticated;

create trigger food_printing_product_colors
after insert or update of printing_color_item_ids on public.food_products
for each row execute function public.food_refresh_printing_product_colors();

create trigger food_printing_inventory_colors
after insert or delete or update of printing_color_name, printing_color_offered, active on public.food_inventory_items
for each row execute function public.food_refresh_printing_product_colors();

-- Current 3D materials are free-form names, so keep the registered name until edited.
update public.food_inventory_items i
set printing_color_name = left(trim(i.name), 80)
where i.item_type in ('other', 'ingredient') and i.unit in ('g', 'kg')
  and exists (select 1 from public.food_business_profiles b where b.store_id = i.store_id and b.primary_segment = 'printing3d');

update public.food_products p set printing_color_item_ids = '{}'::uuid[]
where exists (select 1 from public.food_business_profiles b where b.store_id = p.store_id and b.primary_segment = 'printing3d')
  and not exists (
    select 1 from public.food_product_option_groups l join public.food_option_groups g
      on g.id = l.option_group_id and g.store_id = l.store_id
    where l.product_id = p.id and l.store_id = p.store_id and g.active
      and lower(trim(g.name)) in ('cor', 'cores', 'cor da peça', 'cor do filamento')
  );
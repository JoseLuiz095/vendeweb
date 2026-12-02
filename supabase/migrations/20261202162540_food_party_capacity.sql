-- food: capacity is an explicit number of product units/packages at a selected point/day.
begin;
create table public.food_party_capacity_windows (
 store_id uuid not null references public.food_stores(id),product_id uuid not null references public.food_products(id),
 location_id uuid not null references public.food_stock_locations(id),day date not null,units integer not null check(units>=0 and units<=1000000),
 primary key(store_id,product_id,location_id,day)
);
alter table public.food_party_capacity_windows enable row level security;
revoke all on public.food_party_capacity_windows from public,anon,authenticated;
grant select on public.food_party_capacity_windows to authenticated;
create policy party_capacity_read on public.food_party_capacity_windows for select to authenticated using(public.food_is_store_admin(store_id));
create function food_modules_private.party_used_units(p_store uuid,p_product uuid,p_location uuid,p_day date,p_exclude_order uuid default null,p_exclude_item uuid default null) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce((select sum(i.quantity) from public.food_order_items i join public.food_orders o on o.id=i.order_id where o.store_id=p_store and i.product_id=p_product and o.status<>'cancelled' and coalesce(o.stock_location_id,o.pickup_location_id,(select id from public.food_stock_locations where store_id=p_store and is_default limit 1))=p_location and coalesce((o.scheduled_for at time zone 'America/Sao_Paulo')::date,o.desired_date)=p_day and (p_exclude_order is null or o.id<>p_exclude_order) and (p_exclude_item is null or i.id<>p_exclude_item)),0)
 +coalesce((select sum(i.quantity) from public.food_module_order_items i join public.food_module_orders o on o.id=i.order_id join public.food_module_catalog_sources src on src.offer_id=i.offer_id where i.store_id=p_store and src.product_id=p_product and src.location_id=p_location and i.status='active' and o.status<>'cancelled' and (o.scheduled_for at time zone 'America/Sao_Paulo')::date=p_day and (p_exclude_item is null or i.id<>p_exclude_item)),0)
$$;
revoke all on function food_modules_private.party_used_units(uuid,uuid,uuid,date,uuid,uuid) from public,anon,authenticated;
create function public.food_party_plan_v1(p_store uuid,p_day date,p_location uuid,p_product uuid default null,p_units integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare used bigint;
begin
 if auth.uid() is null or not public.food_is_store_admin(p_store) then raise exception 'Gestão da mesma loja obrigatória.' using errcode='42501'; end if;
 if exists(select 1 from public.food_business_profiles where store_id=p_store and primary_segment not in ('food','confectionery')) then raise exception 'Planejamento específico de alimentação.'; end if;
 if p_day is null or not exists(select 1 from public.food_stock_locations where id=p_location and store_id=p_store and active) then raise exception 'Selecione dia e ponto/local ativos desta loja.'; end if;
 if p_product is not null then
  if p_units is null or p_units<0 or not exists(select 1 from public.food_products where id=p_product and store_id=p_store and active) then raise exception 'Produto ou capacidade inválidos.'; end if;
  insert into public.food_party_capacity_windows values(p_store,p_product,p_location,p_day,p_units) on conflict(store_id,product_id,location_id,day) do update set units=excluded.units;
  used:=food_modules_private.party_used_units(p_store,p_product,p_location,p_day);
  if p_units<used then raise exception 'O limite deve cobrir as unidades já comprometidas neste dia/ponto.'; end if;
 end if;
 return jsonb_build_object('day',p_day,'location_id',p_location,'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'units',food_modules_private.party_used_units(p_store,p.id,p_location,p_day),'capacity',w.units,'known_grams',(select sum(i.quantity*i.party_package_weight_grams) from public.food_order_items i join public.food_orders o on o.id=i.order_id where o.store_id=p_store and i.product_id=p.id and o.status<>'cancelled' and coalesce(o.stock_location_id,o.pickup_location_id,(select id from public.food_stock_locations where store_id=p_store and is_default limit 1))=p_location and coalesce((o.scheduled_for at time zone 'America/Sao_Paulo')::date,o.desired_date)=p_day))) from public.food_products p left join public.food_party_capacity_windows w on w.store_id=p.store_id and w.product_id=p.id and w.location_id=p_location and w.day=p_day where p.store_id=p_store and (w.product_id is not null or food_modules_private.party_used_units(p_store,p.id,p_location,p_day)>0)),'[]'::jsonb));
end $$;
revoke all on function public.food_party_plan_v1(uuid,date,uuid,uuid,integer) from public,anon;
grant execute on function public.food_party_plan_v1(uuid,date,uuid,uuid,integer) to authenticated;

create function food_modules_private.party_item_capacity_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare store uuid; product uuid; location uuid; day_value date; cap integer; cancelled boolean;
begin
 if tg_table_name='food_order_items' then
  select o.store_id,coalesce(o.stock_location_id,o.pickup_location_id,(select id from public.food_stock_locations where store_id=o.store_id and is_default limit 1)),coalesce((o.scheduled_for at time zone 'America/Sao_Paulo')::date,o.desired_date),o.status='cancelled' into store,location,day_value,cancelled from public.food_orders o where o.id=new.order_id;
  product:=new.product_id;
 else
  select i.store_id,src.product_id,src.location_id,(o.scheduled_for at time zone 'America/Sao_Paulo')::date,o.status='cancelled' or new.status<>'active' into store,product,location,day_value,cancelled from public.food_module_orders o join public.food_module_catalog_sources src on src.offer_id=new.offer_id join public.food_module_offers i on i.id=src.offer_id where o.id=new.order_id;
 end if;
 if coalesce(cancelled,false) or product is null or day_value is null then return new; end if;
 select w.units into cap from public.food_party_capacity_windows w where w.store_id=store and w.product_id=product and w.location_id=location and w.day=day_value for update;
 if found and food_modules_private.party_used_units(store,product,location,day_value,null,new.id)+new.quantity>cap then raise exception 'A quantidade excede a capacidade deste produto no dia e ponto escolhidos. Selecione outra data ou consulte a loja.'; end if;
 return new;
end $$;
create trigger food_party_item_capacity before insert or update of quantity,product_id,order_id on public.food_order_items for each row execute function food_modules_private.party_item_capacity_guard();
create trigger food_party_module_capacity before insert or update of quantity,status on public.food_module_order_items for each row execute function food_modules_private.party_item_capacity_guard();
revoke all on function food_modules_private.party_item_capacity_guard() from public,anon,authenticated;
-- Reopening or rescheduling an existing order must obey the destination window too.
create function food_modules_private.party_order_capacity_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare item record; cap integer; location uuid; day_value date;
begin
 if new.status='cancelled' then return new; end if;
 location:=coalesce(new.stock_location_id,new.pickup_location_id,(select id from public.food_stock_locations where store_id=new.store_id and is_default limit 1));
 day_value:=coalesce((new.scheduled_for at time zone 'America/Sao_Paulo')::date,new.desired_date);
 for item in select product_id,sum(quantity) quantity from public.food_order_items where order_id=new.id group by product_id order by product_id loop
  select units into cap from public.food_party_capacity_windows w where w.store_id=new.store_id and w.product_id=item.product_id and w.location_id=location and w.day=day_value for update;
  if found and food_modules_private.party_used_units(new.store_id,item.product_id,location,day_value,new.id,null)+item.quantity>cap then raise exception 'O reagendamento excede a capacidade do produto no dia/ponto escolhido.'; end if;
 end loop;
 return new;
end $$;
create trigger food_party_order_capacity before update of status,scheduled_for,desired_date,stock_location_id,pickup_location_id on public.food_orders for each row execute function food_modules_private.party_order_capacity_guard();
revoke all on function food_modules_private.party_order_capacity_guard() from public,anon,authenticated;
commit;

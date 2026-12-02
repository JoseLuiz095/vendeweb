begin;
alter table public.food_print_jobs add column module_item_id uuid unique references public.food_module_order_items(id);
-- The sales component and the physical lot remain separate; only finishing a lot consumes materials.
create function public.food_print_event_jobs_v1(p_store uuid,p_item uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i public.food_module_order_items%rowtype; o public.food_module_orders%rowtype; result jsonb; job uuid;
begin
 if not coalesce(public.food_is_store_admin(p_store),false) or not exists(select 1 from public.food_business_profiles where store_id=p_store and primary_segment='printing3d') or not food_modules_private.food_modules_enabled(p_store,'custom') then raise exception 'Operação 3D da própria loja obrigatória.' using errcode='42501'; end if;
 if p_item is not null then
  select ord.* into o from public.food_module_orders ord join public.food_module_order_items it on it.order_id=ord.id where it.id=p_item and it.store_id=p_store and ord.seller_store_id=p_store and ord.status<>'cancelled' and (ord.status='paid' or ord.expires_at>now()) for update of ord;
  select * into i from public.food_module_order_items where id=p_item and store_id=p_store and exists(select 1 from public.food_module_offers f where f.id=offer_id and f.kind='printing3d') and status='active' for update;
  if o.id is null or i.id is null then raise exception 'Componente 3D ativo da própria loja obrigatório.'; end if;
  select id into job from public.food_print_jobs where module_item_id=p_item and store_id=p_store;
  if job is null then
   if not exists(select 1 from public.food_module_catalog_sources s join public.food_products p on p.id=s.product_id and p.store_id=s.store_id where s.offer_id=i.offer_id and s.store_id=p_store and not coalesce((to_jsonb(p)->>'track_stock')::boolean,false)) then raise exception 'Vincule uma peça sem saldo de pronta entrega antes de preparar a produção.'; end if;
   result:=public.food_printing3d_command_v1(p_store,'job_save',jsonb_build_object('description','Evento '||o.code||' · '||coalesce(i.snapshot->>'name','Componente 3D'),'quantity',i.quantity,'classification','custom','plan',jsonb_build_object('hours',0,'time_basis','batch','materials','[]'::jsonb)),p_item);
   job:=(result->>'id')::uuid;
   update public.food_print_jobs set module_item_id=p_item where id=job and store_id=p_store;
  end if;
  return jsonb_build_object('id',job);
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',it.id,'order_code',ord.code,'name',it.snapshot->>'name','quantity',it.quantity,'job_id',j.id,'job_status',j.status) order by ord.created_at desc) from public.food_module_order_items it join public.food_module_orders ord on ord.id=it.order_id left join public.food_print_jobs j on j.module_item_id=it.id where it.store_id=p_store and ord.seller_store_id=p_store and ord.status<>'cancelled' and (ord.status='paid' or ord.expires_at>now()) and it.status='active' and exists(select 1 from public.food_module_offers f where f.id=it.offer_id and f.kind='printing3d')),'[]'::jsonb);
end $$;
revoke all on function public.food_print_event_jobs_v1(uuid,uuid) from public,anon;
grant execute on function public.food_print_event_jobs_v1(uuid,uuid) to authenticated;
commit;

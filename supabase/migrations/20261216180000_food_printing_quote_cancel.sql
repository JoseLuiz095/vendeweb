alter table public.food_custom_requests drop constraint food_custom_requests_status_check;
alter table public.food_custom_requests add constraint food_custom_requests_status_check
  check (status in ('quote', 'artwork_whatsapp', 'approved', 'rejected', 'completed', 'cancelled'));

create function public.food_cancel_print_quote_v1(p_store uuid, p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  org uuid;
begin
  select organization_id into org from public.food_module_stores where store_id = p_store;
  if (select auth.uid()) is null or org is null
    or not coalesce(food_modules_private.food_modules_access(org, p_store, true), false)
    or not coalesce(public.food_is_store_admin(p_store), false)
    or not coalesce(food_modules_private.food_modules_enabled(p_store, 'custom'), false)
    or not exists (select 1 from public.food_business_profiles where store_id = p_store and primary_segment = 'printing3d')
  then raise exception 'Acesso negado.' using errcode = '42501'; end if;

  update public.food_custom_requests set status = 'cancelled'
  where id = p_request and store_id = p_store and organization_id = org
    and status in ('quote', 'artwork_whatsapp');
  if found then
    perform food_modules_private.food_modules_audit(p_store, 'printing3d.quote_cancel', p_request, '{}'::jsonb);
  elsif not exists (select 1 from public.food_custom_requests where id = p_request
    and store_id = p_store and organization_id = org and status = 'cancelled')
  then
    raise exception 'Somente orçamentos em aberto podem ser cancelados.';
  end if;
end;
$$;
revoke all on function public.food_cancel_print_quote_v1(uuid, uuid) from public, anon;
grant execute on function public.food_cancel_print_quote_v1(uuid, uuid) to authenticated;

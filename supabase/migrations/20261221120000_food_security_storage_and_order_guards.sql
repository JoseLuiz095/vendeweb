-- Hardening multi-tenant storage policies (finance documents and custom 3D files)
-- and deterministic row locking + aggregated quantity validation in food_create_admin_order_v1.
begin;

-- 1. Safe path validator for food-finance-documents (prevents 22P02 UUID cast errors
--    on malformed paths and blocks directory traversal).
create or replace function public.food_finance_document_path_access(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_store_id uuid;
begin
  if auth.uid() is null or p_path is null or length(p_path) > 512 then
    return false;
  end if;
  if p_path ~ '[[:cntrl:]]' or strpos(p_path, '..') > 0 or strpos(p_path, '//') > 0 then
    return false;
  end if;
  if p_path !~ '^stores/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-zA-Z0-9._/-]+\.(pdf|jpg|jpeg|png|webp)$' then
    return false;
  end if;
  v_store_id := split_part(p_path, '/', 2)::uuid;
  return coalesce(public.food_can_manage_finance(v_store_id), false);
end;
$$;

revoke all on function public.food_finance_document_path_access(text) from public, anon;
grant execute on function public.food_finance_document_path_access(text) to authenticated;

drop policy if exists food_finance_documents_storage_select on storage.objects;
create policy food_finance_documents_storage_select on storage.objects
  for select to authenticated
  using (bucket_id = 'food-finance-documents' and public.food_finance_document_path_access(name));

drop policy if exists food_finance_documents_storage_insert on storage.objects;
create policy food_finance_documents_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'food-finance-documents' and public.food_finance_document_path_access(name));

drop policy if exists food_finance_documents_storage_update on storage.objects;
create policy food_finance_documents_storage_update on storage.objects
  for update to authenticated
  using (bucket_id = 'food-finance-documents' and public.food_finance_document_path_access(name))
  with check (bucket_id = 'food-finance-documents' and public.food_finance_document_path_access(name));

drop policy if exists food_finance_documents_storage_delete on storage.objects;
create policy food_finance_documents_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'food-finance-documents' and public.food_finance_document_path_access(name));

-- 2. Harden food_modules_private.food_modules_file_access to require exact 4-segment
--    canonical path (<org_uuid>/<store_uuid>/<request_uuid>/<safe_filename>.<ext>).
create or replace function food_modules_private.food_modules_file_access(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_path is not null
    and length(p_path) <= 512
    and p_path !~ '[[:cntrl:]]'
    and strpos(p_path, '..') = 0
    and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp|pdf|stl|obj|3mf)$'
    and exists (
      select 1 from public.food_custom_requests r
      where split_part(p_path, '/', 1) = r.organization_id::text
        and split_part(p_path, '/', 2) = r.store_id::text
        and split_part(p_path, '/', 3) = r.id::text
        and food_modules_private.food_modules_access(r.organization_id, r.store_id, true)
    );
$$;

-- 3. Add deterministic ordered locking (FOR UPDATE) and aggregated per-product
--    stock validation in food_create_admin_order_v1 when present.
do $migration$
declare
  definition text;
  anchor constant text := $sql$  if jsonb_array_length(payload->'items')>50 then raise exception 'O pedido excede o limite de itens.'; end if;$sql$;
  lock_block constant text := $sql$  if jsonb_array_length(payload->'items')>50 then raise exception 'O pedido excede o limite de itens.'; end if;
  -- Lock products and location balances in deterministic product_id order to avoid
  -- TOCTOU races and deadlocks when concurrent admin orders compete for stock.
  declare
    v_req record;
    v_chk record;
    v_chk_pid uuid;
    v_chk_qty integer;
    v_eff_loc uuid;
    v_loc_avail integer;
    v_prod_row public.food_products%rowtype;
  begin
    for v_chk in select value as elem from jsonb_array_elements(payload->'items') loop
      begin
        v_chk_pid := (v_chk.elem->>'product_id')::uuid;
        v_chk_qty := (v_chk.elem->>'quantity')::integer;
      exception when others then
        raise exception 'Produto ou quantidade inválidos.';
      end;
      if v_chk_qty < 1 or v_chk_qty > 99 then
        raise exception 'Quantidade inválida.';
      end if;
    end loop;
    v_eff_loc := coalesce(v_location_id, (select id from public.food_stock_locations where store_id=v_store_id and is_default and active limit 1));
    for v_req in
      select (elem->>'product_id')::uuid as product_id, sum((elem->>'quantity')::integer)::integer as total_qty
      from jsonb_array_elements(payload->'items') elem
      group by 1
      order by 1
    loop
      select * into v_prod_row from public.food_products where id=v_req.product_id and store_id=v_store_id for update;
      if found and v_prod_row.track_stock and not v_allow_future and not v_allow_backorder then
        select greatest(ls.stock_quantity - ls.stock_reserved_quantity, 0) into v_loc_avail
        from public.food_product_location_stock ls
        where ls.store_id=v_store_id and ls.product_id=v_req.product_id and ls.location_id=v_eff_loc
        for update;
        if coalesce(v_loc_avail, 0) < v_req.total_qty then
          raise exception 'Um dos produtos não está disponível.';
        end if;
      end if;
    end loop;
  end;$sql$;
begin
  if to_regprocedure('public.food_create_admin_order_v1(jsonb)') is null then
    return;
  end if;
  definition := pg_get_functiondef('public.food_create_admin_order_v1(jsonb)'::regprocedure);
  if strpos(definition, 'Lock products and location balances in deterministic product_id order') > 0 then
    return;
  end if;
  if strpos(definition, anchor) = 0 then
    raise exception 'A definição de food_create_admin_order_v1 diverge da versão esperada.';
  end if;
  execute replace(definition, anchor, lock_block);
end $migration$;

commit;

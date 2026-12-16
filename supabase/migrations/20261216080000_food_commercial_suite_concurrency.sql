-- shared_future: optimistic concurrency control for commercial suite persistence; no automatic production apply.
begin;

create or replace function public.food_commercial_suite_save_v2(
  p_store uuid,
  p_payload jsonb,
  p_expected_revision bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_rev bigint;
  v_rev bigint;
  v_updated_at timestamptz;
begin
  if p_store is null or not food_commercial_private.can_access(p_store, true) then
    raise exception 'Acesso negado para salvar dados comerciais desta loja.' using errcode = '42501';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Payload comercial inválido.' using errcode = '22023';
  end if;

  if pg_column_size(p_payload) > 2097152 then
    raise exception 'Payload comercial excede o limite permitido.' using errcode = '22023';
  end if;

  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Revisão esperada inválida.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-commercial:' || p_store::text, 0));

  select coalesce(
    (select s.revision from food_commercial_private.store_suite s where s.store_id = p_store),
    0
  ) into v_current_rev;

  if v_current_rev <> p_expected_revision then
    raise exception 'Conflito de revisão na central comercial (esperada %, atual %).', p_expected_revision, v_current_rev
      using errcode = '40001';
  end if;

  insert into food_commercial_private.store_suite (store_id, payload, revision, updated_by, updated_at)
  values (p_store, p_payload, v_current_rev + 1, auth.uid(), now())
  on conflict (store_id) do update
  set payload = excluded.payload,
      revision = food_commercial_private.store_suite.revision + 1,
      updated_by = excluded.updated_by,
      updated_at = now()
  returning revision, updated_at into v_rev, v_updated_at;

  insert into food_commercial_private.audit (store_id, actor_id, revision)
  values (p_store, auth.uid(), v_rev);

  return jsonb_build_object(
    'store_id', p_store,
    'revision', v_rev,
    'updated_at', v_updated_at
  );
end;
$$;
revoke all on function public.food_commercial_suite_save_v2(uuid, jsonb, bigint) from public, anon;
grant execute on function public.food_commercial_suite_save_v2(uuid, jsonb, bigint) to authenticated, service_role;

commit;

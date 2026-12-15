-- shared_future: isolated commercial suite persistence for Zunu/Fluxson operational modules; no automatic production apply.
begin;

create schema if not exists food_commercial_private;
revoke all on schema food_commercial_private from public, anon, authenticated;
grant usage on schema food_commercial_private to authenticated, service_role;

create table if not exists food_commercial_private.store_suite (
  store_id uuid primary key references public.food_stores(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 2097152),
  revision bigint not null default 0 check (revision >= 0),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists food_commercial_private.audit (
  id bigint generated always as identity primary key,
  store_id uuid not null references public.food_stores(id) on delete cascade,
  actor_id uuid references auth.users(id),
  revision bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists food_commercial_audit_store_idx
  on food_commercial_private.audit (store_id, created_at desc);

alter table food_commercial_private.store_suite enable row level security;
alter table food_commercial_private.audit enable row level security;
revoke all on food_commercial_private.store_suite from public, anon, authenticated;
revoke all on food_commercial_private.audit from public, anon, authenticated;

create or replace function food_commercial_private.can_access(p_store uuid, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and (
      public.food_is_platform_admin()
      or exists (
        select 1
        from public.food_store_users u
        where u.store_id = p_store
          and u.user_id = auth.uid()
          and coalesce(u.active, true) = true
          and (
            (not p_write and u.role in ('owner', 'admin', 'manager', 'attendant', 'finance'))
            or (p_write and u.role in ('owner', 'admin', 'manager', 'attendant'))
          )
      )
    );
$$;
revoke all on function food_commercial_private.can_access(uuid, boolean) from public, anon, authenticated;

create or replace function public.food_commercial_suite_get_v1(p_store uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row food_commercial_private.store_suite%rowtype;
begin
  if p_store is null or not food_commercial_private.can_access(p_store, false) then
    raise exception 'Acesso negado à central comercial desta loja.' using errcode = '42501';
  end if;

  select * into v_row
  from food_commercial_private.store_suite
  where store_id = p_store;

  return jsonb_build_object(
    'store_id', p_store,
    'revision', coalesce(v_row.revision, 0),
    'updated_at', v_row.updated_at,
    'payload', coalesce(v_row.payload, '{}'::jsonb)
  );
end;
$$;
revoke all on function public.food_commercial_suite_get_v1(uuid) from public, anon;
grant execute on function public.food_commercial_suite_get_v1(uuid) to authenticated, service_role;

create or replace function public.food_commercial_suite_save_v1(p_store uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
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

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-commercial:' || p_store::text, 0));

  insert into food_commercial_private.store_suite (store_id, payload, revision, updated_by, updated_at)
  values (p_store, p_payload, 1, auth.uid(), now())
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
revoke all on function public.food_commercial_suite_save_v1(uuid, jsonb) from public, anon;
grant execute on function public.food_commercial_suite_save_v1(uuid, jsonb) to authenticated, service_role;

commit;

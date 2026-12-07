-- food vertical (Fitness + Nutrição): Central 1-Clique, pré-atribuição de treino/cardápio
-- por cadastro (client_id) antes do primeiro acesso do aluno, e vínculo automático ao entrar no portal.
-- Aditivo: não altera tabelas do FloriWeb e preserva todos os invariantes de RLS/consentimento existentes.
begin;

create table if not exists public.food_fitness_client_preassignments (
  store_id uuid not null references public.food_stores(id) on delete cascade,
  client_id uuid not null,
  workout_id uuid,
  workout_professional_user_id uuid references auth.users(id) on delete set null,
  nutrition_title text not null default '' check (length(nutrition_title) <= 120),
  nutrition_meals jsonb not null default '[]'::jsonb,
  nutrition_notes text not null default '' check (length(nutrition_notes) <= 2000),
  nutrition_restrictions text not null default '' check (length(nutrition_restrictions) <= 2000),
  nutrition_valid_until date,
  nutrition_professional_user_id uuid references auth.users(id) on delete set null,
  nutrition_author_name text not null default '' check (length(nutrition_author_name) <= 160),
  nutrition_author_registration text not null default '' check (length(nutrition_author_registration) <= 80),
  nutrition_status text not null default 'none' check (nutrition_status in ('none', 'requested', 'ready')),
  quick_access_code text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) check (length(quick_access_code) between 6 and 40),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (store_id, client_id),
  unique (store_id, quick_access_code),
  foreign key (client_id, store_id) references public.food_business_clients(id, store_id) on delete cascade,
  foreign key (workout_id, store_id) references public.food_fitness_workouts(id, store_id) on delete set null
);

create index if not exists food_fitness_client_preassignments_client_idx
  on public.food_fitness_client_preassignments(client_id, store_id);
create index if not exists food_fitness_client_preassignments_workout_idx
  on public.food_fitness_client_preassignments(workout_id, store_id);
create index if not exists food_fitness_client_preassignments_workout_prof_idx
  on public.food_fitness_client_preassignments(workout_professional_user_id);
create index if not exists food_fitness_client_preassignments_nutri_prof_idx
  on public.food_fitness_client_preassignments(nutrition_professional_user_id);
create index if not exists food_fitness_client_preassignments_updated_by_idx
  on public.food_fitness_client_preassignments(updated_by);

alter table public.food_fitness_client_preassignments enable row level security;

revoke all on public.food_fitness_client_preassignments from public, anon;
grant select, insert, update, delete on public.food_fitness_client_preassignments to authenticated;

create policy food_fitness_client_preassignments_select
  on public.food_fitness_client_preassignments
  for select
  to authenticated
  using (
    public.food_is_store_admin(store_id)
    or exists (
      select 1
      from public.food_service_professionals p
      join public.food_store_users u on u.store_id = p.store_id and u.user_id = p.user_id and u.active
      where p.store_id = food_fitness_client_preassignments.store_id
        and p.user_id = (select auth.uid())
        and p.active
    )
    or exists (
      select 1
      from public.food_fitness_students st
      where st.store_id = food_fitness_client_preassignments.store_id
        and st.client_id = food_fitness_client_preassignments.client_id
        and st.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.food_fitness_combo_orders co
      where co.store_id = food_fitness_client_preassignments.store_id
        and co.client_id = food_fitness_client_preassignments.client_id
        and co.payment_state <> 'cancelled'
        and (
          (co.partner_store_id is not null and public.food_is_store_admin(co.partner_store_id))
          or (
            co.partner_link_id is not null
            and exists (
              select 1
              from public.food_fitness_partner_links pl
              where pl.id = co.partner_link_id
                and pl.store_id = co.store_id
                and pl.active
                and pl.partner_user_id = (select auth.uid())
            )
          )
        )
    )
  );

create policy food_fitness_client_preassignments_insert
  on public.food_fitness_client_preassignments
  for insert
  to authenticated
  with check (
    public.food_is_store_admin(store_id)
    or exists (
      select 1
      from public.food_service_professionals p
      join public.food_store_users u on u.store_id = p.store_id and u.user_id = p.user_id and u.active
      where p.store_id = food_fitness_client_preassignments.store_id
        and p.user_id = (select auth.uid())
        and p.active
    )
  );

create policy food_fitness_client_preassignments_update
  on public.food_fitness_client_preassignments
  for update
  to authenticated
  using (
    public.food_is_store_admin(store_id)
    or exists (
      select 1
      from public.food_service_professionals p
      join public.food_store_users u on u.store_id = p.store_id and u.user_id = p.user_id and u.active
      where p.store_id = food_fitness_client_preassignments.store_id
        and p.user_id = (select auth.uid())
        and p.active
    )
  )
  with check (
    public.food_is_store_admin(store_id)
    or exists (
      select 1
      from public.food_service_professionals p
      join public.food_store_users u on u.store_id = p.store_id and u.user_id = p.user_id and u.active
      where p.store_id = food_fitness_client_preassignments.store_id
        and p.user_id = (select auth.uid())
        and p.active
    )
  );

create policy food_fitness_client_preassignments_delete
  on public.food_fitness_client_preassignments
  for delete
  to authenticated
  using (public.food_is_store_admin(store_id));

-- 1-click workout assignment + pre-assignment for any store client (even before student portal signup)
create or replace function public.food_fitness_quick_assign_workout_v1(
  p_store uuid,
  p_client uuid,
  p_workout_id uuid default null,
  p_title text default '',
  p_level text default 'basic',
  p_description text default '',
  p_exercises jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_workout_id uuid := p_workout_id;
  v_workout public.food_fitness_workouts%rowtype;
  v_student_uid uuid;
  v_has_auth boolean := false;
  v_saved jsonb;
  v_code text;
begin
  if v_uid is null
    or not food_fitness_private.is_fitness(p_store)
    or not food_business_private.module_enabled(p_store, 'training')
    or not exists (
      select 1
      from public.food_service_professionals p
      join public.food_store_users u on u.store_id = p.store_id and u.user_id = p.user_id and u.active
      where p.store_id = p_store
        and p.user_id = v_uid
        and p.active
        and p.kind = 'training'
        and p.council = 'CREF'
    ) then
    raise exception 'Profissional CREF ativo nesta loja é obrigatório.' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.food_business_clients c
    where c.id = p_client and c.store_id = p_store and c.active
  ) then
    raise exception 'Aluno não encontrado nesta loja.' using errcode = '22023';
  end if;

  if v_workout_id is null then
    v_saved := public.food_fitness_save_workout(
      p_store,
      null,
      coalesce(nullif(trim(p_level), ''), 'basic'),
      p_title,
      coalesce(p_description, ''),
      p_exercises,
      'custom'
    );
    v_workout_id := (v_saved->>'id')::uuid;
    perform public.food_fitness_approve_workout(p_store, v_workout_id);
  else
    select * into v_workout
    from public.food_fitness_workouts
    where id = v_workout_id and store_id = p_store
    for update;

    if v_workout.id is null then
      raise exception 'Ficha de treino não encontrada nesta loja.' using errcode = '22023';
    end if;

    if v_workout.status = 'draft' then
      if v_workout.created_by <> v_uid then
        raise exception 'Somente o autor do rascunho pode aprová-lo em 1 clique.' using errcode = '42501';
      end if;
      perform public.food_fitness_approve_workout(p_store, v_workout_id);
    elsif v_workout.status <> 'approved' then
      raise exception 'Ficha indisponível para atribuição.' using errcode = '22023';
    end if;
  end if;

  select * into v_workout
  from public.food_fitness_workouts
  where id = v_workout_id and store_id = p_store;

  insert into public.food_fitness_client_preassignments(
    store_id,
    client_id,
    workout_id,
    workout_professional_user_id,
    updated_by,
    updated_at
  ) values (
    p_store,
    p_client,
    v_workout_id,
    coalesce(v_workout.approved_by, v_uid),
    v_uid,
    now()
  )
  on conflict (store_id, client_id) do update set
    workout_id = excluded.workout_id,
    workout_professional_user_id = excluded.workout_professional_user_id,
    updated_by = excluded.updated_by,
    updated_at = now()
  returning quick_access_code into v_code;

  insert into public.food_fitness_workout_assignments(store_id, workout_id, client_id, assigned_by, active)
  values (p_store, v_workout_id, p_client, coalesce(v_workout.approved_by, v_uid), true)
  on conflict (store_id, workout_id, client_id) do update set
    active = true,
    assigned_by = excluded.assigned_by,
    assigned_at = now();

  select st.user_id into v_student_uid
  from public.food_fitness_students st
  where st.store_id = p_store and st.client_id = p_client;

  if v_student_uid is not null then
    select exists (
      select 1
      from public.food_fitness_professional_authorizations a
      where a.store_id = p_store
        and a.student_user_id = v_student_uid
        and a.professional_user_id = coalesce(v_workout.approved_by, v_uid)
        and a.purpose = 'training'
        and a.active
    ) into v_has_auth;
  end if;

  update public.food_fitness_combo_orders
  set training_state = 'delivered', updated_at = now()
  where store_id = p_store
    and client_id = p_client
    and training_state = 'pending'
    and payment_state <> 'cancelled';

  insert into public.food_business_audit(store_id, actor_id, action, details)
  values (
    p_store,
    v_uid,
    'fitness.quick_workout_assigned',
    jsonb_build_object(
      'workout_id', v_workout_id,
      'client_id', p_client,
      'linked_student', v_student_uid is not null,
      'consent_active', v_has_auth
    )
  );

  return jsonb_build_object(
    'workout_id', v_workout_id,
    'workout_title', v_workout.title,
    'client_id', p_client,
    'quick_access_code', v_code,
    'student_linked', v_student_uid is not null,
    'consent_active', v_has_auth
  );
end;
$$;

-- 1-click nutrition template / request / delivery on student card
create or replace function public.food_fitness_quick_nutrition_action_v1(
  p_store uuid,
  p_client uuid,
  p_action text,
  p_title text default '',
  p_meals jsonb default '[]'::jsonb,
  p_notes text default '',
  p_restrictions text default '',
  p_valid_until date default null,
  p_author_name text default '',
  p_author_registration text default ''
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_admin boolean := public.food_is_store_admin(p_store);
  v_is_nutri boolean := false;
  v_is_partner boolean := false;
  v_prof public.food_service_professionals%rowtype;
  v_student_uid uuid;
  v_valid date := coalesce(p_valid_until, ((now() at time zone 'America/Sao_Paulo')::date + 90));
  v_saved_plan jsonb;
  v_code text;
  v_status text;
  v_author_name text := trim(coalesce(p_author_name, ''));
  v_author_reg text := trim(coalesce(p_author_registration, ''));
begin
  if v_uid is null or not food_fitness_private.is_fitness(p_store) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  if p_action is null or p_action not in ('request_partner', 'deliver_template') then
    raise exception 'Ação nutricional inválida.' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.food_business_clients c
    where c.id = p_client and c.store_id = p_store and c.active
  ) then
    raise exception 'Aluno não encontrado nesta loja.' using errcode = '22023';
  end if;

  select p.* into v_prof
  from public.food_service_professionals p
  join public.food_store_users u on u.store_id = p.store_id and u.user_id = p.user_id and u.active
  where p.store_id = p_store
    and p.user_id = v_uid
    and p.active
    and p.kind = 'nutrition'
    and p.council = 'CRN';

  v_is_nutri := v_prof.user_id is not null;

  select exists (
    select 1
    from public.food_fitness_partner_links pl
    where pl.store_id = p_store
      and pl.active
      and (
        pl.partner_user_id = v_uid
        or (pl.partner_store_id is not null and public.food_is_store_admin(pl.partner_store_id))
      )
  ) into v_is_partner;

  if not v_is_admin and not v_is_nutri and not v_is_partner then
    raise exception 'Sem permissão para atualizar nutrição deste aluno.' using errcode = '42501';
  end if;

  if p_action = 'request_partner' then
    v_status := 'requested';
    insert into public.food_fitness_client_preassignments(
      store_id,
      client_id,
      nutrition_status,
      nutrition_notes,
      updated_by,
      updated_at
    ) values (
      p_store,
      p_client,
      'requested',
      left(trim(coalesce(p_notes, '')), 2000),
      v_uid,
      now()
    )
    on conflict (store_id, client_id) do update set
      nutrition_status = case
        when food_fitness_client_preassignments.nutrition_status = 'ready' then 'ready'
        else 'requested'
      end,
      nutrition_notes = case
        when length(trim(coalesce(p_notes, ''))) > 0 then left(trim(p_notes), 2000)
        else food_fitness_client_preassignments.nutrition_notes
      end,
      updated_by = v_uid,
      updated_at = now()
    returning quick_access_code, nutrition_status into v_code, v_status;

    return jsonb_build_object(
      'client_id', p_client,
      'nutrition_status', v_status,
      'quick_access_code', v_code
    );
  end if;

  -- deliver_template
  if length(trim(coalesce(p_title, ''))) < 3
    or jsonb_typeof(p_meals) is distinct from 'array'
    or jsonb_array_length(p_meals) not between 1 and 42 then
    raise exception 'Informe um cardápio válido com ao menos uma refeição.' using errcode = '22023';
  end if;

  if v_is_nutri then
    v_author_name := coalesce(nullif(v_author_name, ''), v_prof.name);
    v_author_reg := coalesce(nullif(v_author_reg, ''), v_prof.registration);
  elsif v_author_name = '' then
    select pl.partner_name, pl.registration
      into v_author_name, v_author_reg
    from public.food_fitness_partner_links pl
    where pl.store_id = p_store and pl.active and pl.partner_role = 'nutrition'
    order by pl.created_at asc
    limit 1;
    v_author_name := coalesce(nullif(v_author_name, ''), 'Nutricionista parceira');
    v_author_reg := coalesce(v_author_reg, '');
  end if;

  insert into public.food_fitness_client_preassignments(
    store_id,
    client_id,
    nutrition_title,
    nutrition_meals,
    nutrition_notes,
    nutrition_restrictions,
    nutrition_valid_until,
    nutrition_professional_user_id,
    nutrition_author_name,
    nutrition_author_registration,
    nutrition_status,
    updated_by,
    updated_at
  ) values (
    p_store,
    p_client,
    left(trim(p_title), 120),
    p_meals,
    left(trim(coalesce(p_notes, '')), 2000),
    left(trim(coalesce(p_restrictions, '')), 2000),
    v_valid,
    case when v_is_nutri then v_uid else null end,
    left(v_author_name, 160),
    left(v_author_reg, 80),
    'ready',
    v_uid,
    now()
  )
  on conflict (store_id, client_id) do update set
    nutrition_title = excluded.nutrition_title,
    nutrition_meals = excluded.nutrition_meals,
    nutrition_notes = excluded.nutrition_notes,
    nutrition_restrictions = excluded.nutrition_restrictions,
    nutrition_valid_until = excluded.nutrition_valid_until,
    nutrition_professional_user_id = coalesce(excluded.nutrition_professional_user_id, food_fitness_client_preassignments.nutrition_professional_user_id),
    nutrition_author_name = excluded.nutrition_author_name,
    nutrition_author_registration = excluded.nutrition_author_registration,
    nutrition_status = 'ready',
    updated_by = v_uid,
    updated_at = now()
  returning quick_access_code into v_code;

  -- If the caller is an active CRN nutritionist on this store AND the student already linked + consented, also persist native clinical plan
  if v_is_nutri and food_business_private.module_enabled(p_store, 'nutrition') then
    select st.user_id into v_student_uid
    from public.food_fitness_students st
    where st.store_id = p_store and st.client_id = p_client;

    if v_student_uid is not null and food_fitness_private.nutrition_consent(p_store, v_student_uid, v_uid) then
      v_saved_plan := public.food_fitness_nutrition_save_v1(
        p_store,
        null,
        v_student_uid,
        trim(p_title),
        v_valid,
        p_meals,
        coalesce(p_restrictions, ''),
        coalesce(p_notes, '')
      );
      perform public.food_fitness_nutrition_approve_v1(p_store, (v_saved_plan->>'id')::uuid);
    end if;
  end if;

  update public.food_fitness_combo_orders
  set nutrition_state = 'delivered', updated_at = now()
  where store_id = p_store
    and client_id = p_client
    and nutrition_state = 'pending'
    and payment_state <> 'cancelled';

  return jsonb_build_object(
    'client_id', p_client,
    'nutrition_status', 'ready',
    'nutrition_title', left(trim(p_title), 120),
    'quick_access_code', v_code,
    'clinical_plan_id', v_saved_plan->>'id'
  );
end;
$$;

-- Public read-only preview by quick_access_code (no PII like phone/email exposed; only first name + workout + meal sheet)
create or replace function public.food_fitness_public_quick_sheet_v1(
  p_store uuid,
  p_code text
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pre public.food_fitness_client_preassignments%rowtype;
  v_client public.food_business_clients%rowtype;
  v_store_name text;
  v_workout_json jsonb := null;
  v_nutrition_json jsonb := null;
  v_clean_code text := trim(coalesce(p_code, ''));
begin
  if p_store is null or length(v_clean_code) < 6 or length(v_clean_code) > 40 then
    raise exception 'Código de ficha inválido.' using errcode = '22023';
  end if;

  select s.name into v_store_name
  from public.food_stores s
  where s.id = p_store and s.active and s.access_status = 'online';

  if v_store_name is null or not food_fitness_private.is_fitness(p_store) then
    raise exception 'Loja indisponível.' using errcode = '42501';
  end if;

  select * into v_pre
  from public.food_fitness_client_preassignments
  where store_id = p_store and quick_access_code = v_clean_code;

  if v_pre.client_id is null then
    raise exception 'Ficha rápida não encontrada.' using errcode = '42501';
  end if;

  select * into v_client
  from public.food_business_clients
  where id = v_pre.client_id and store_id = p_store and active;

  if v_client.id is null then
    raise exception 'Cadastro inativo.' using errcode = '42501';
  end if;

  if v_pre.workout_id is not null then
    select to_jsonb(w) || jsonb_build_object(
      'professional', coalesce(
        (
          select jsonb_build_object('user_id', sp.user_id, 'name', sp.name, 'council', sp.council, 'registration', sp.registration)
          from public.food_service_professionals sp
          where sp.store_id = w.store_id and sp.user_id = coalesce(w.approved_by, w.created_by)
          limit 1
        ),
        jsonb_build_object('name', v_store_name, 'council', 'CREF', 'registration', '')
      ),
      'exercises', coalesce(
        (
          select jsonb_agg(to_jsonb(e) - 'professional_notes' order by e.position)
          from public.food_fitness_exercises e
          where e.workout_id = w.id and e.store_id = w.store_id
        ),
        '[]'::jsonb
      )
    )
    into v_workout_json
    from public.food_fitness_workouts w
    where w.id = v_pre.workout_id and w.store_id = p_store and w.status = 'approved';
  end if;

  if v_pre.nutrition_status = 'ready' and jsonb_typeof(v_pre.nutrition_meals) = 'array' and jsonb_array_length(v_pre.nutrition_meals) > 0 then
    v_nutrition_json := jsonb_build_object(
      'id', v_pre.client_id,
      'title', v_pre.nutrition_title,
      'valid_until', coalesce(v_pre.nutrition_valid_until::text, ''),
      'meals', v_pre.nutrition_meals,
      'reported_restrictions', v_pre.nutrition_restrictions,
      'notes', v_pre.nutrition_notes,
      'status', 'approved',
      'professional_name', v_pre.nutrition_author_name,
      'registration', v_pre.nutrition_author_registration
    );
  end if;

  return jsonb_build_object(
    'store_id', p_store,
    'store_name', v_store_name,
    'client_id', v_client.id,
    'student_first_name', split_part(trim(v_client.name), ' ', 1),
    'nutrition_status', v_pre.nutrition_status,
    'workout', v_workout_json,
    'nutrition_plan', v_nutrition_json
  );
end;
$$;

-- Student claims pre-assigned workout/nutrition when logging into the student portal
create or replace function public.food_fitness_claim_preassignment_v1(
  p_store uuid,
  p_code text default ''
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_student_client uuid;
  v_pre public.food_fitness_client_preassignments%rowtype;
  v_clean_code text := trim(coalesce(p_code, ''));
  v_phone text;
  v_email text;
  v_matched_client uuid;
begin
  perform food_fitness_private.require_student_session(p_store);

  select client_id into v_student_client
  from public.food_fitness_students
  where store_id = p_store and user_id = v_uid;

  if v_student_client is null then
    raise exception 'Aluno ainda não registrado nesta loja.' using errcode = '42501';
  end if;

  select * into v_pre
  from public.food_fitness_client_preassignments
  where store_id = p_store and client_id = v_student_client;

  if v_pre.client_id is null then
    if length(v_clean_code) between 6 and 40 then
      select p.client_id into v_matched_client
      from public.food_fitness_client_preassignments p
      join public.food_business_clients c on c.id = p.client_id and c.store_id = p.store_id and c.active
      where p.store_id = p_store
        and p.quick_access_code = v_clean_code
        and not exists (
          select 1 from public.food_fitness_students st
          where st.store_id = p.store_id and st.client_id = p.client_id and st.user_id <> v_uid
        )
      limit 1;
    end if;

    if v_matched_client is null then
      select
        regexp_replace(coalesce(case when phone_confirmed_at is not null then phone else '' end, ''), '\D', '', 'g'),
        lower(trim(coalesce(case when email_confirmed_at is not null then email else '' end, '')))
      into v_phone, v_email
      from auth.users
      where id = v_uid;

      if length(v_phone) >= 10 or length(v_email) >= 5 then
        select p.client_id into v_matched_client
        from public.food_fitness_client_preassignments p
        join public.food_business_clients c on c.id = p.client_id and c.store_id = p.store_id and c.active
        where p.store_id = p_store
          and not exists (
            select 1 from public.food_fitness_students st
            where st.store_id = p.store_id and st.client_id = p.client_id and st.user_id <> v_uid
          )
          and (
            (length(v_email) >= 5 and lower(trim(coalesce(c.email, ''))) = v_email)
            or (
              length(v_phone) >= 10
              and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10) = right(v_phone, 10)
            )
          )
        order by p.updated_at desc
        limit 1;
      end if;
    end if;

    if v_matched_client is not null and v_matched_client <> v_student_client then
      select * into v_pre
      from public.food_fitness_client_preassignments
      where store_id = p_store and client_id = v_matched_client;

      if v_pre.client_id is not null then
        insert into public.food_fitness_client_preassignments(
          store_id, client_id, workout_id, workout_professional_user_id,
          nutrition_title, nutrition_meals, nutrition_notes, nutrition_restrictions,
          nutrition_valid_until, nutrition_professional_user_id,
          nutrition_author_name, nutrition_author_registration, nutrition_status, updated_by, updated_at
        ) values (
          p_store, v_student_client, v_pre.workout_id, v_pre.workout_professional_user_id,
          v_pre.nutrition_title, v_pre.nutrition_meals, v_pre.nutrition_notes, v_pre.nutrition_restrictions,
          v_pre.nutrition_valid_until, v_pre.nutrition_professional_user_id,
          v_pre.nutrition_author_name, v_pre.nutrition_author_registration, v_pre.nutrition_status, v_uid, now()
        )
        on conflict (store_id, client_id) do update set
          workout_id = coalesce(food_fitness_client_preassignments.workout_id, excluded.workout_id),
          workout_professional_user_id = coalesce(food_fitness_client_preassignments.workout_professional_user_id, excluded.workout_professional_user_id),
          nutrition_title = case when food_fitness_client_preassignments.nutrition_status = 'ready' then food_fitness_client_preassignments.nutrition_title else excluded.nutrition_title end,
          nutrition_meals = case when food_fitness_client_preassignments.nutrition_status = 'ready' then food_fitness_client_preassignments.nutrition_meals else excluded.nutrition_meals end,
          nutrition_notes = case when food_fitness_client_preassignments.nutrition_status = 'ready' then food_fitness_client_preassignments.nutrition_notes else excluded.nutrition_notes end,
          nutrition_restrictions = case when food_fitness_client_preassignments.nutrition_status = 'ready' then food_fitness_client_preassignments.nutrition_restrictions else excluded.nutrition_restrictions end,
          nutrition_valid_until = case when food_fitness_client_preassignments.nutrition_status = 'ready' then food_fitness_client_preassignments.nutrition_valid_until else excluded.nutrition_valid_until end,
          nutrition_author_name = case when food_fitness_client_preassignments.nutrition_status = 'ready' then food_fitness_client_preassignments.nutrition_author_name else excluded.nutrition_author_name end,
          nutrition_author_registration = case when food_fitness_client_preassignments.nutrition_status = 'ready' then food_fitness_client_preassignments.nutrition_author_registration else excluded.nutrition_author_registration end,
          nutrition_status = case when food_fitness_client_preassignments.nutrition_status = 'ready' then 'ready' else excluded.nutrition_status end,
          updated_at = now();

        insert into public.food_fitness_student_intake(
          store_id, client_id, student_user_id, primary_goal, experience_level,
          weekly_days, joint_cares, dietary_tags, routine_meals, water_cups_goal, short_note, updated_by_role, updated_at
        )
        select
          store_id, v_student_client, v_uid, primary_goal, experience_level,
          weekly_days, joint_cares, dietary_tags, routine_meals, water_cups_goal, short_note, updated_by_role, now()
        from public.food_fitness_student_intake
        where store_id = p_store and client_id = v_matched_client
        on conflict (store_id, client_id) do nothing;

        select * into v_pre
        from public.food_fitness_client_preassignments
        where store_id = p_store and client_id = v_student_client;
      end if;
    end if;
  end if;

  if v_pre.client_id is null then
    return jsonb_build_object('claimed', false);
  end if;

  if v_pre.workout_id is not null and v_pre.workout_professional_user_id is not null then
    insert into public.food_fitness_workout_assignments(store_id, workout_id, client_id, assigned_by, active)
    values (p_store, v_pre.workout_id, v_student_client, v_pre.workout_professional_user_id, true)
    on conflict (store_id, workout_id, client_id) do update set active = true, assigned_at = now();

    insert into public.food_fitness_professional_authorizations(
      store_id, student_user_id, professional_user_id, purpose, authorized_at, revoked_at, active
    ) values (
      p_store, v_uid, v_pre.workout_professional_user_id, 'training', now(), null, true
    )
    on conflict (store_id, student_user_id, professional_user_id, purpose)
    do update set active = true, revoked_at = null, authorized_at = now()
    where food_fitness_professional_authorizations.revoked_at is null;
  end if;

  if v_pre.nutrition_professional_user_id is not null then
    insert into public.food_fitness_professional_authorizations(
      store_id, student_user_id, professional_user_id, purpose, authorized_at, revoked_at, active
    ) values (
      p_store, v_uid, v_pre.nutrition_professional_user_id, 'nutrition', now(), null, true
    )
    on conflict (store_id, student_user_id, professional_user_id, purpose)
    do update set active = true, revoked_at = null, authorized_at = now()
    where food_fitness_professional_authorizations.revoked_at is null;
  end if;

  return jsonb_build_object(
    'claimed', true,
    'client_id', v_student_client,
    'workout_id', v_pre.workout_id,
    'nutrition_status', v_pre.nutrition_status,
    'nutrition_plan', case
      when v_pre.nutrition_status = 'ready' and jsonb_typeof(v_pre.nutrition_meals) = 'array' and jsonb_array_length(v_pre.nutrition_meals) > 0 then
        jsonb_build_object(
          'id', v_student_client,
          'title', v_pre.nutrition_title,
          'valid_until', coalesce(v_pre.nutrition_valid_until::text, ''),
          'meals', v_pre.nutrition_meals,
          'reported_restrictions', v_pre.nutrition_restrictions,
          'notes', v_pre.nutrition_notes,
          'status', 'approved',
          'professional_name', v_pre.nutrition_author_name,
          'registration', v_pre.nutrition_author_registration
        )
      else null
    end
  );
end;
$$;

revoke all on function public.food_fitness_quick_assign_workout_v1(uuid, uuid, uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.food_fitness_quick_assign_workout_v1(uuid, uuid, uuid, text, text, text, jsonb) to authenticated;

revoke all on function public.food_fitness_quick_nutrition_action_v1(uuid, uuid, text, text, jsonb, text, text, date, text, text) from public, anon;
grant execute on function public.food_fitness_quick_nutrition_action_v1(uuid, uuid, text, text, jsonb, text, text, date, text, text) to authenticated;

revoke all on function public.food_fitness_public_quick_sheet_v1(uuid, text) from public;
grant execute on function public.food_fitness_public_quick_sheet_v1(uuid, text) to anon, authenticated;

revoke all on function public.food_fitness_claim_preassignment_v1(uuid, text) from public, anon;
grant execute on function public.food_fitness_claim_preassignment_v1(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;

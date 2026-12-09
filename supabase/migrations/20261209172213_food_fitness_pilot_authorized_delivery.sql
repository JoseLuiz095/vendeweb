begin;

-- Old links still open the student portal. Their code no longer grants access
-- or creates consent. The authenticated workout and nutrition APIs own delivery.
revoke execute on function public.food_fitness_public_quick_sheet_v1(uuid, text),
  public.food_fitness_claim_preassignment_v1(uuid, text),
  public.food_fitness_quick_assign_workout_v1(uuid, uuid, uuid, text, text, text, jsonb)
  from public, anon, authenticated;

-- Keep the existing RPC signature while limiting the shortcut to a referral.
-- Approved plans and original documents use their existing review workflows.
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
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not food_fitness_private.is_fitness(p_store)
    or not public.food_is_store_admin(p_store) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  if p_action is distinct from 'request_partner' then
    raise exception 'Use o fluxo profissional para aprovar e entregar o plano.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.food_fitness_partner_links
    where store_id = p_store and active and partner_role = 'nutrition'
  ) then
    raise exception 'Cadastre uma parceria ativa de nutrição antes de encaminhar.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.food_business_clients
    where store_id = p_store and id = p_client and active
  ) then
    raise exception 'Cadastro ativo não encontrado nesta loja.' using errcode = '22023';
  end if;

  insert into public.food_fitness_client_preassignments (
    store_id, client_id, nutrition_status, updated_by, updated_at
  ) values (p_store, p_client, 'requested', actor, now())
  on conflict (store_id, client_id) do update set
    nutrition_status = 'requested', updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  return jsonb_build_object('client_id', p_client, 'nutrition_status', 'requested');
end;
$$;

revoke all on function public.food_fitness_quick_nutrition_action_v1(uuid, uuid, text, text, jsonb, text, text, date, text, text)
  from public, anon, authenticated;
grant execute on function public.food_fitness_quick_nutrition_action_v1(uuid, uuid, text, text, jsonb, text, text, date, text, text)
  to authenticated;

create or replace function public.food_fitness_register_student(
  p_store uuid, p_name text, p_phone text default ''
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  phone_value text;
  email_value text;
  phone_digits text;
  matches uuid[];
  cid uuid;
begin
  if uid is null or not food_fitness_private.is_fitness(p_store)
    or not food_business_private.module_enabled(p_store, 'clients')
    or not food_business_private.module_enabled(p_store, 'training')
    or not food_fitness_private.identity_verified(uid) then
    raise exception 'Cadastro de aluno indisponível. Confirme o e-mail ou telefone da sua conta.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 2 and 120 then
    raise exception 'Informe um nome válido.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('fitness-student-profile:' || p_store::text, 0));
  select case when phone_confirmed_at is not null then coalesce(phone, '') else '' end,
    case when email_confirmed_at is not null then coalesce(email, '') else '' end
  into phone_value, email_value
  from auth.users where id = uid;

  if p_phone is not null and length(trim(p_phone)) > 0 and trim(p_phone) is distinct from phone_value then
    raise exception 'O telefone do perfil precisa ser o telefone verificado desta conta.' using errcode = '22023';
  end if;

  select client_id into cid from public.food_fitness_students where store_id = p_store and user_id = uid;
  if cid is null then
    phone_digits := regexp_replace(phone_value, '[^0-9]', '', 'g');
    -- A full Brazilian number may have been entered without its country code.
    select array_agg(c.id) into matches
    from public.food_business_clients c
    cross join lateral (select regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') as digits) p
    where c.store_id = p_store and c.active and (
      (email_value <> '' and lower(trim(c.email)) = lower(trim(email_value)))
      or (length(phone_digits) between 10 and 15 and (
        p.digits = phone_digits
        or (phone_digits like '55%' and length(p.digits) in (10, 11) and '55' || p.digits = phone_digits)
      ))
    );
    if cardinality(matches) = 1 then
      -- Lock the candidate and preserve the identity of any existing account.
      select id into cid from public.food_business_clients where store_id = p_store and id = matches[1] and active for update;
      if exists (select 1 from public.food_fitness_students where store_id = p_store and client_id = cid) then
        cid := null;
      end if;
    end if;
    if cid is null then
      insert into public.food_business_clients(store_id, name, email, phone)
      values (p_store, trim(p_name), email_value, phone_value) returning id into cid;
    end if;
    insert into public.food_fitness_students(store_id, user_id, client_id) values (p_store, uid, cid);
  else
    update public.food_business_clients
    set name = trim(p_name), email = coalesce(nullif(email_value, ''), email),
      phone = coalesce(nullif(phone_value, ''), phone), updated_at = now()
    where id = cid and store_id = p_store and active;
    if not found then
      raise exception 'Perfil de aluno indisponível.' using errcode = '42501';
    end if;
  end if;
  return jsonb_build_object('store_id', p_store, 'client_id', cid, 'professional', false);
end;
$$;

commit;

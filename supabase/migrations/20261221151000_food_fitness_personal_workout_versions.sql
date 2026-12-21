begin;

alter table public.food_fitness_workout_assignments
  add column superseded_at timestamptz;

create or replace function public.food_fitness_assign_workout(p_store uuid,p_workout uuid,p_client uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  target uuid;
  assigned_now boolean;
begin
  if not food_fitness_private.is_fitness(p_store) or not food_business_private.module_enabled(p_store,'training')
    or not exists(select 1 from public.food_service_professionals p
      join public.food_store_users u on u.store_id=p.store_id and u.user_id=p.user_id and u.active
      where p.store_id=p_store and p.user_id=auth.uid() and p.active and p.kind='training' and p.council='CREF') then
    raise exception 'Profissional CREF ativo obrigatório.' using errcode='42501';
  end if;
  if not exists(select 1 from public.food_fitness_workouts where id=p_workout and store_id=p_store and status='approved' and approved_by=auth.uid())
    or not exists(select 1 from public.food_fitness_students st where st.store_id=p_store and st.client_id=p_client
      and exists(select 1 from public.food_fitness_professional_authorizations a where a.store_id=st.store_id
        and a.student_user_id=st.user_id and a.professional_user_id=auth.uid() and a.purpose='training' and a.active)) then
    raise exception 'Ficha própria aprovada e autorização ativa do aluno são obrigatórias.' using errcode='42501';
  end if;

  perform 1 from public.food_business_clients where id=p_client and store_id=p_store and active for update;
  if not found then raise exception 'Cadastro de aluno ativo obrigatório.' using errcode='42501'; end if;
  if exists(select 1 from public.food_fitness_workout_assignments where store_id=p_store and client_id=p_client and workout_id=p_workout and superseded_at is not null) then
    raise exception 'Esta versão já foi substituída para este aluno. Crie uma nova revisão para voltar a usá-la.' using errcode='22023';
  end if;

  insert into public.food_fitness_workout_assignments(store_id,workout_id,client_id,assigned_by)
    values(p_store,p_workout,p_client,auth.uid())
    on conflict(store_id,workout_id,client_id) do update
      set active=true,assigned_by=auth.uid(),assigned_at=now(),purchase_id=null
      where not food_fitness_workout_assignments.active or food_fitness_workout_assignments.purchase_id is not null
    returning id into target;
  assigned_now := found;
  if not assigned_now then
    select id into target from public.food_fitness_workout_assignments where store_id=p_store and workout_id=p_workout and client_id=p_client;
  end if;

  -- Only retire ancestors actually assigned to this recipient. Their grants
  -- remain active for training history and sessions that have already started.
  with recursive ancestors(id) as (
    select previous_version_id from public.food_fitness_workouts where id=p_workout and store_id=p_store
    union
    select w.previous_version_id from public.food_fitness_workouts w join ancestors a on a.id=w.id where w.store_id=p_store
  )
  update public.food_fitness_workout_assignments a set superseded_at=now()
    from ancestors parent
    where a.store_id=p_store and a.client_id=p_client and a.assigned_by=auth.uid()
      and a.workout_id=parent.id and a.active and a.purchase_id is null and a.superseded_at is null;

  if assigned_now then
    insert into public.food_business_audit(store_id,actor_id,action,details)
      values(p_store,auth.uid(),'fitness.workout_assigned',jsonb_build_object('workout_id',p_workout,'client_id',p_client));
  end if;
  return jsonb_build_object('assignment_id',target,'workout_id',p_workout,'client_id',p_client,'professional_user_id',auth.uid());
end;
$$;

create function food_fitness_private.prevent_superseded_session()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_client uuid;
begin
  select st.client_id into v_client from public.food_fitness_students st
    where st.store_id=new.store_id and st.user_id=new.student_user_id;
  perform 1 from public.food_business_clients where id=v_client and store_id=new.store_id for update;
  if exists(select 1 from public.food_fitness_workout_assignments a where a.store_id=new.store_id
      and a.client_id=v_client and a.workout_id=new.workout_id and a.superseded_at is not null) then
    raise exception 'Esta ficha foi substituída. Abra a versão atual para iniciar uma sessão.' using errcode='22023';
  end if;
  return new;
end;
$$;

revoke all on function food_fitness_private.prevent_superseded_session() from public,anon,authenticated;
create trigger fit_personal_workout_version_before_session
  before insert on food_fitness_private.training_sessions
  for each row execute function food_fitness_private.prevent_superseded_session();

create or replace function public.food_fitness_student_workouts_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform food_fitness_private.require_student_session(p_store);
  return coalesce((
    select jsonb_agg(to_jsonb(w)||jsonb_build_object(
      'professional',jsonb_build_object('user_id',sp.user_id,'name',sp.name,'council',sp.council,'registration',sp.registration),
      'exercises',(select coalesce(jsonb_agg(to_jsonb(e)-'professional_notes' order by e.position),'[]'::jsonb)
        from public.food_fitness_exercises e where e.workout_id=w.id and e.store_id=w.store_id)) order by w.created_at desc)
    from public.food_fitness_workouts w
    join public.food_service_professionals sp on sp.store_id=w.store_id and sp.user_id=w.approved_by
    join public.food_fitness_students st on st.store_id=w.store_id and st.user_id=auth.uid()
    join public.food_fitness_workout_assignments a on a.store_id=w.store_id and a.workout_id=w.id and a.client_id=st.client_id
    where w.store_id=p_store and food_fitness_private.training_assignment(p_store,auth.uid(),w.id)
      and (a.superseded_at is null or exists(select 1 from food_fitness_private.training_sessions s
        where s.store_id=p_store and s.student_user_id=auth.uid() and s.workout_id=w.id and s.status='active'))
  ),'[]'::jsonb);
end;
$$;

notify pgrst, 'reload schema';
commit;

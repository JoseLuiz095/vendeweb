begin;

alter table food_fitness_private.review_followups
  drop constraint review_followups_context_type_check,
  add constraint review_followups_context_type_check
    check(context_type in ('session','assessment','assignment'));

create function public.food_fitness_assignment_followup_v1(p_store uuid,p_student uuid,p_workout uuid,p_due timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_assignment public.food_fitness_workout_assignments%rowtype;
  v_followup uuid;
begin
  if not food_fitness_private.followup_actor(p_store,'training')
    or not food_fitness_private.followup_consent(p_store,p_student,auth.uid(),'training') then
    raise exception 'Profissional e autorização de treino obrigatórios.' using errcode='42501';
  end if;
  if p_due is null or p_due<=now() or p_due>now()+interval '2 years' then
    raise exception 'Informe um prazo futuro para o retorno.' using errcode='22023';
  end if;

  select a.* into v_assignment
  from public.food_fitness_workout_assignments a join public.food_fitness_students s
    on s.store_id=a.store_id and s.client_id=a.client_id
  where a.store_id=p_store and s.user_id=p_student and a.workout_id=p_workout
    and a.assigned_by=auth.uid() and a.active and a.superseded_at is null
    and food_fitness_private.training_assignment(p_store,p_student,p_workout)
  for update of a;
  if v_assignment.id is null then
    raise exception 'Atribuição atual deste aluno obrigatória.' using errcode='42501';
  end if;

  select followup_id into v_followup from food_fitness_private.review_followups
    where store_id=p_store and professional_user_id=auth.uid()
      and purpose='training' and context_type='assignment' and context_id=v_assignment.id;
  if v_followup is null then
    insert into public.food_business_followups(store_id,client_id,title,type,due_at)
      values(p_store,v_assignment.client_id,'Retorno sobre o primeiro treino','training',p_due)
      returning id into v_followup;
    insert into food_fitness_private.review_followups(followup_id,store_id,student_user_id,professional_user_id,purpose,context_type,context_id)
      values(v_followup,p_store,p_student,auth.uid(),'training','assignment',v_assignment.id);
  else
    update public.food_business_followups set due_at=p_due,status='pending',updated_at=now()
      where id=v_followup and store_id=p_store;
  end if;
  return jsonb_build_object('id',v_followup,'due_at',p_due);
end;
$$;

create or replace function public.food_fitness_review_followups_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not food_fitness_private.is_fitness(p_store) then
    raise exception 'Conta obrigatória.' using errcode='42501';
  end if;
  if not (food_fitness_private.followup_actor(p_store,'training') or food_fitness_private.followup_actor(p_store,'nutrition')) then
    perform food_fitness_private.require_student_session(p_store);
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',f.id,'title',f.title,'due_at',f.due_at,'status',f.status,'purpose',r.purpose,'context_type',r.context_type,
    'student_name',c.name,'professional_name',p.name,'client_id',f.client_id,'can_complete',r.professional_user_id=auth.uid()) order by f.due_at)
    from food_fitness_private.review_followups r
    join public.food_business_followups f on f.id=r.followup_id and f.store_id=r.store_id
    join public.food_fitness_students st on st.store_id=r.store_id and st.user_id=r.student_user_id and st.client_id=f.client_id
    join public.food_business_clients c on c.store_id=f.store_id and c.id=f.client_id and c.active
    join public.food_service_professionals p on p.store_id=r.store_id and p.user_id=r.professional_user_id
    where r.store_id=p_store and f.status='pending'
      and food_fitness_private.followup_consent(p_store,r.student_user_id,r.professional_user_id,r.purpose)
      and (r.student_user_id=auth.uid() or r.professional_user_id=auth.uid() and food_fitness_private.followup_actor(p_store,r.purpose))
      and (r.context_type<>'assignment' or exists(select 1 from public.food_fitness_workout_assignments a
        where a.id=r.context_id and a.store_id=r.store_id and a.client_id=f.client_id and a.active and a.superseded_at is null))
  ),'[]'::jsonb);
end;
$$;

revoke all on function public.food_fitness_assignment_followup_v1(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.food_fitness_assignment_followup_v1(uuid,uuid,uuid,timestamptz) to authenticated;
notify pgrst, 'reload schema';
commit;

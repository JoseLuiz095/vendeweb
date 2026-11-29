-- shared_future: atendimento individual Fitness. Sem alteração em contratos de outros ramos.
begin;
create table food_fitness_private.training_sessions (
  id uuid primary key,
  store_id uuid not null references public.food_stores(id),
  student_user_id uuid not null references auth.users(id),
  workout_id uuid not null,
  professional_user_id uuid not null references auth.users(id),
  day text not null check(day in ('A','B','C','D','E','F','G')),
  prescription jsonb not null,
  status text not null default 'active' check(status in ('active','completed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  review text not null default '' check(length(review)<=2000),
  reviewed_at timestamptz,
  foreign key(workout_id,store_id) references public.food_fitness_workouts(id,store_id)
);
create unique index food_fitness_one_active_day on food_fitness_private.training_sessions(store_id,student_user_id,workout_id,day) where status='active';
create index food_fitness_training_history on food_fitness_private.training_sessions(store_id,student_user_id,started_at desc);
create table food_fitness_private.training_results (
  session_id uuid not null references food_fitness_private.training_sessions(id),
  exercise_id uuid not null,
  set_number integer not null check(set_number between 1 and 20),
  load_kg numeric check(load_kg between 0 and 2000),
  repetitions integer not null check(repetitions between 0 and 1000),
  perception text not null check(perception in ('expected','easy','hard','guidance')),
  recorded_at timestamptz not null default now(),
  removed_at timestamptz,
  primary key(session_id,exercise_id,set_number)
);
create table food_fitness_private.assessments (
  id uuid primary key,
  store_id uuid not null references public.food_stores(id),
  student_user_id uuid not null references auth.users(id),
  professional_user_id uuid not null references auth.users(id),
  kind text not null check(kind in ('training','nutrition')),
  title text not null check(length(title) between 3 and 120),
  measured_on date not null,
  measurements jsonb not null,
  interpretation text not null check(length(interpretation)<=3000),
  released boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index food_fitness_assessment_student on food_fitness_private.assessments(store_id,student_user_id,measured_on desc);
alter table food_fitness_private.training_sessions enable row level security;
alter table food_fitness_private.training_results enable row level security;
alter table food_fitness_private.assessments enable row level security;
revoke all on food_fitness_private.training_sessions,food_fitness_private.training_results,food_fitness_private.assessments from public,anon,authenticated;

create function food_fitness_private.followup_actor(p_store uuid,p_kind text)
returns boolean language sql stable security definer set search_path='' as $$
 select food_fitness_private.active_identity(p_store,p_kind) and food_fitness_private.identity_verified(auth.uid());
$$;
revoke all on function food_fitness_private.followup_actor(uuid,text) from public,anon,authenticated;
create function food_fitness_private.followup_consent(p_store uuid,p_student uuid,p_professional uuid,p_kind text)
returns boolean language sql stable security definer set search_path='' as $$
 select food_fitness_private.is_fitness(p_store) and food_business_private.module_enabled(p_store,p_kind)
 and exists(select 1 from public.food_fitness_professional_authorizations a
 join public.food_service_professionals p on p.store_id=a.store_id and p.user_id=a.professional_user_id and p.active and p.kind=p_kind
 join public.food_store_users u on u.store_id=p.store_id and u.user_id=p.user_id and u.active
 join public.food_fitness_students st on st.store_id=a.store_id and st.user_id=a.student_user_id
 join public.food_business_clients c on c.store_id=st.store_id and c.id=st.client_id and c.active
 where a.store_id=p_store and a.student_user_id=p_student and a.professional_user_id=p_professional and a.purpose=p_kind and a.active
 and p.council=case when p_kind='nutrition' then 'CRN' else 'CREF' end);
$$;
create function food_fitness_private.training_assignment(p_store uuid,p_student uuid,p_workout uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.food_fitness_workouts w
 join public.food_fitness_workout_assignments a on a.workout_id=w.id and a.store_id=w.store_id and a.active
 join public.food_fitness_students st on st.client_id=a.client_id and st.store_id=a.store_id and st.user_id=p_student
 where w.id=p_workout and w.store_id=p_store and w.status='approved'
 and food_fitness_private.followup_consent(p_store,p_student,w.approved_by,'training'));
$$;
create function food_fitness_private.session_payload(p_session uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(s)||jsonb_build_object('results',coalesce((select jsonb_agg(to_jsonb(r)-'removed_at' order by r.exercise_id,r.set_number)
 from food_fitness_private.training_results r where r.session_id=s.id and r.removed_at is null),'[]'::jsonb))
 from food_fitness_private.training_sessions s where s.id=p_session;
$$;

create function public.food_fitness_training_session_v1(p_store uuid,p_workout uuid,p_day text,p_session uuid,p_action text default 'open')
returns jsonb language plpgsql security definer set search_path='' as $$
declare s food_fitness_private.training_sessions%rowtype; plan jsonb; professional uuid;
begin
 perform food_fitness_private.require_student_session(p_store);
 if p_session is null or p_day is null or p_day not in ('A','B','C','D','E','F','G') or p_action is null or p_action not in ('open','finish','status')
 or not food_fitness_private.training_assignment(p_store,auth.uid(),p_workout) then raise exception 'Ficha, dia ou autorização inválidos.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_store::text||auth.uid()::text||p_workout::text||p_day,0));
 select * into s from food_fitness_private.training_sessions where id=p_session;
 if found and (s.store_id<>p_store or s.student_user_id<>auth.uid() or s.workout_id<>p_workout or s.day<>p_day) then raise exception 'Sessão de treino inválida.' using errcode='42501'; end if;
 if s.id is null then
   select * into s from food_fitness_private.training_sessions where store_id=p_store and student_user_id=auth.uid() and workout_id=p_workout and day=p_day and status='active' for update;
 end if;
 if p_action='status' then return case when s.id is null then null else food_fitness_private.session_payload(s.id) end; end if;
 if s.id is null then
   if p_action<>'open' then raise exception 'Inicie o treino antes de concluir.' using errcode='22023'; end if;
   select jsonb_build_object('title',w.title,'exercises',(select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'sets',e.sets,'repetitions',e.repetitions,'rest_seconds',e.rest_seconds,'load_or_effort',e.load_or_effort) order by e.position) from public.food_fitness_exercises e where e.store_id=w.store_id and e.workout_id=w.id and e.day=p_day)),w.approved_by into plan,professional from public.food_fitness_workouts w where w.store_id=p_store and w.id=p_workout;
   if jsonb_typeof(plan->'exercises') is distinct from 'array' then raise exception 'Este dia não tem exercícios.' using errcode='22023'; end if;
   insert into food_fitness_private.training_sessions(id,store_id,student_user_id,workout_id,professional_user_id,day,prescription) values(p_session,p_store,auth.uid(),p_workout,professional,p_day,plan) returning * into s;
 end if;
 if p_action='finish' and s.status='active' then
   if not exists(select 1 from food_fitness_private.training_results where session_id=s.id and removed_at is null) then raise exception 'Registre ao menos uma série antes de concluir.' using errcode='22023'; end if;
   update food_fitness_private.training_sessions set status='completed',completed_at=now() where id=s.id;
 end if;
 return food_fitness_private.session_payload(s.id);
end; $$;

create function public.food_fitness_training_set_v1(p_store uuid,p_session uuid,p_exercise uuid,p_set integer,p_load numeric,p_repetitions integer,p_perception text,p_action text default 'save')
returns jsonb language plpgsql security definer set search_path='' as $$
declare s food_fitness_private.training_sessions%rowtype; e jsonb; r food_fitness_private.training_results%rowtype;
begin
 perform food_fitness_private.require_student_session(p_store);
 select * into s from food_fitness_private.training_sessions where id=p_session and store_id=p_store and student_user_id=auth.uid() for update;
 if s.id is null or s.status<>'active' or not food_fitness_private.training_assignment(p_store,auth.uid(),s.workout_id) then raise exception 'Treino indisponível para registro.' using errcode='42501'; end if;
 select value into e from jsonb_array_elements(s.prescription->'exercises') where value->>'id'=p_exercise::text;
 if e is null or p_set is null or p_set<1 or p_set>(e->>'sets')::int or p_action is null or p_action not in ('save','undo') then raise exception 'Exercício ou série inválidos.' using errcode='22023'; end if;
 if p_action='undo' then
   update food_fitness_private.training_results set removed_at=coalesce(removed_at,now()) where session_id=s.id and exercise_id=p_exercise and set_number=p_set;
 else
   if p_repetitions is null or p_repetitions not between 0 and 1000 or p_load<0 or p_load>2000 or p_perception is null or p_perception not in ('expected','easy','hard','guidance') then raise exception 'Confira carga, repetições e percepção.' using errcode='22023'; end if;
   select * into r from food_fitness_private.training_results where session_id=s.id and exercise_id=p_exercise and set_number=p_set;
   if r.session_id is not null and r.removed_at is null and (r.load_kg is distinct from p_load or r.repetitions<>p_repetitions or r.perception<>p_perception) then raise exception 'Série já registrada com outros valores. Desfaça antes de corrigir.' using errcode='22023'; end if;
   insert into food_fitness_private.training_results(session_id,exercise_id,set_number,load_kg,repetitions,perception) values(s.id,p_exercise,p_set,p_load,p_repetitions,p_perception)
   on conflict(session_id,exercise_id,set_number) do update set load_kg=excluded.load_kg,repetitions=excluded.repetitions,perception=excluded.perception,removed_at=null;
 end if;
 return food_fitness_private.session_payload(s.id);
end; $$;

create function public.food_fitness_training_history_v1(p_store uuid,p_student uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare student uuid:=coalesce(p_student,auth.uid()); professional boolean;
begin
 professional:=student<>auth.uid() and food_fitness_private.followup_actor(p_store,'training');
 if student=auth.uid() then perform food_fitness_private.require_student_session(p_store);
 elsif not professional or not food_fitness_private.followup_consent(p_store,student,auth.uid(),'training') then raise exception 'Aluno não autorizado.' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(food_fitness_private.session_payload(x.id) order by x.started_at desc),'[]'::jsonb) from
 (select s.id,s.started_at from food_fitness_private.training_sessions s where s.store_id=p_store and s.student_user_id=student
 and food_fitness_private.training_assignment(p_store,student,s.workout_id)
 and (not professional or s.professional_user_id=auth.uid()) order by s.started_at desc limit 100) x);
end; $$;
create function public.food_fitness_training_review_v1(p_store uuid,p_session uuid,p_review text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s food_fitness_private.training_sessions%rowtype;
begin
 if not food_fitness_private.followup_actor(p_store,'training') or p_review is null or length(trim(p_review)) not between 1 and 2000 then raise exception 'Revisão profissional inválida.' using errcode='42501'; end if;
 select * into s from food_fitness_private.training_sessions where id=p_session and store_id=p_store and professional_user_id=auth.uid() for update;
 if s.id is null or not food_fitness_private.followup_consent(p_store,s.student_user_id,auth.uid(),'training') or not food_fitness_private.training_assignment(p_store,s.student_user_id,s.workout_id) then raise exception 'Aluno não autorizado.' using errcode='42501'; end if;
 update food_fitness_private.training_sessions set review=trim(p_review),reviewed_at=now() where id=s.id;
 return food_fitness_private.session_payload(s.id);
end; $$;

create function public.food_fitness_assessment_save_v1(p_store uuid,p_id uuid,p_student uuid,p_kind text,p_title text,p_date date,p_measurements jsonb,p_interpretation text,p_release boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid:=p_id; m jsonb;
begin
 if target is null or p_kind is null or p_kind not in ('training','nutrition') or not food_fitness_private.followup_actor(p_store,p_kind) or not food_fitness_private.followup_consent(p_store,p_student,auth.uid(),p_kind) then raise exception 'Profissional e autorização específica obrigatórios.' using errcode='42501'; end if;
 if p_date is null or p_date>current_date or p_title is null or length(trim(p_title)) not between 3 and 120 or p_interpretation is null or length(p_interpretation)>3000
 or jsonb_typeof(p_measurements) is distinct from 'array' or jsonb_array_length(p_measurements) not between 1 and 30 or octet_length(p_measurements::text)>20000 or p_release is null then raise exception 'Dados da avaliação inválidos.' using errcode='22023'; end if;
 if p_release and length(trim(p_interpretation))<3 then raise exception 'Revise a interpretação antes de liberar.' using errcode='22023'; end if;
 for m in select value from jsonb_array_elements(p_measurements) loop
  if jsonb_typeof(m) is distinct from 'object' or (m-array['name','value','unit'])<>'{}'::jsonb or length(coalesce(m->>'name','')) not between 1 and 100 or length(coalesce(m->>'value','')) not between 1 and 80 or length(coalesce(m->>'unit',''))>30 then raise exception 'Informe nome, valor e unidade de cada medida.' using errcode='22023'; end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended(target::text,0));
 if exists(select 1 from food_fitness_private.assessments where id=target and (store_id<>p_store or student_user_id<>p_student or professional_user_id<>auth.uid() or kind<>p_kind)) then raise exception 'Avaliação de outro vínculo.' using errcode='42501'; end if;
 if exists(select 1 from food_fitness_private.assessments where id=target and released) then
   if exists(select 1 from food_fitness_private.assessments where id=target and title=trim(p_title) and measured_on=p_date and measurements=p_measurements and interpretation=p_interpretation and released=p_release) then return jsonb_build_object('id',target,'released',true); end if;
   raise exception 'Avaliação liberada é preservada. Crie uma nova avaliação.' using errcode='22023';
 end if;
 insert into food_fitness_private.assessments(id,store_id,student_user_id,professional_user_id,kind,title,measured_on,measurements,interpretation,released)
 values(target,p_store,p_student,auth.uid(),p_kind,trim(p_title),p_date,p_measurements,p_interpretation,p_release)
 on conflict(id) do update set title=excluded.title,measured_on=excluded.measured_on,measurements=excluded.measurements,interpretation=excluded.interpretation,released=excluded.released,updated_at=now();
 insert into public.food_business_audit(store_id,actor_id,action,details) values(p_store,auth.uid(),'fitness.assessment_saved',jsonb_build_object('assessment_id',target,'released',p_release));
 return jsonb_build_object('id',target,'released',p_release);
end; $$;
create function public.food_fitness_assessments_v1(p_store uuid,p_student uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_student is null then perform food_fitness_private.require_student_session(p_store);
 elsif not (food_fitness_private.followup_actor(p_store,'training') or food_fitness_private.followup_actor(p_store,'nutrition')) then raise exception 'Perfil profissional obrigatório.' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.measured_on desc,x.created_at desc),'[]'::jsonb) from
 (select a.*,p.name professional_name,p.registration from food_fitness_private.assessments a join public.food_service_professionals p on p.store_id=a.store_id and p.user_id=a.professional_user_id
 where a.store_id=p_store and a.student_user_id=coalesce(p_student,auth.uid())
 and food_fitness_private.followup_consent(p_store,a.student_user_id,a.professional_user_id,a.kind)
 and ((p_student is null and a.released) or (p_student is not null and a.professional_user_id=auth.uid() and food_fitness_private.followup_actor(p_store,a.kind))) order by a.measured_on desc,a.created_at desc limit 100) x);
end; $$;
revoke all on function food_fitness_private.followup_consent(uuid,uuid,uuid,text),food_fitness_private.training_assignment(uuid,uuid,uuid),food_fitness_private.session_payload(uuid) from public,anon,authenticated;
revoke all on function public.food_fitness_training_session_v1(uuid,uuid,text,uuid,text),public.food_fitness_training_set_v1(uuid,uuid,uuid,integer,numeric,integer,text,text),public.food_fitness_training_history_v1(uuid,uuid),public.food_fitness_training_review_v1(uuid,uuid,text),public.food_fitness_assessment_save_v1(uuid,uuid,uuid,text,text,date,jsonb,text,boolean),public.food_fitness_assessments_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.food_fitness_training_session_v1(uuid,uuid,text,uuid,text),public.food_fitness_training_set_v1(uuid,uuid,uuid,integer,numeric,integer,text,text),public.food_fitness_training_history_v1(uuid,uuid),public.food_fitness_training_review_v1(uuid,uuid,text),public.food_fitness_assessment_save_v1(uuid,uuid,uuid,text,text,date,jsonb,text,boolean),public.food_fitness_assessments_v1(uuid,uuid) to authenticated;
create function public.food_fitness_student_modules_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform food_fitness_private.require_student_session(p_store);
 return jsonb_build_object('training',food_business_private.module_enabled(p_store,'training'),'nutrition',food_business_private.module_enabled(p_store,'nutrition'),'appointments',food_business_private.module_enabled(p_store,'appointments'));
end; $$;
create function public.food_fitness_professional_agenda_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not food_fitness_private.is_fitness(p_store) or not (food_fitness_private.followup_actor(p_store,'training') or food_fitness_private.followup_actor(p_store,'nutrition')) then raise exception 'Perfil profissional obrigatório.' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at),'[]'::jsonb) from
 (select a.id,a.starts_at,a.ends_at,a.status,s.name service_name from public.food_business_appointments a
 join public.food_business_services s on s.id=a.service_id and s.store_id=a.store_id
 where a.store_id=p_store and a.professional_id=auth.uid() and a.starts_at>=now()-interval '1 day'
 order by a.starts_at limit 100) x);
end; $$;
revoke all on function public.food_fitness_student_modules_v1(uuid),public.food_fitness_professional_agenda_v1(uuid) from public,anon,authenticated;
grant execute on function public.food_fitness_student_modules_v1(uuid),public.food_fitness_professional_agenda_v1(uuid) to authenticated;
create function public.food_fitness_professional_areas_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.food_store_users where store_id=p_store and user_id=auth.uid() and active) then raise exception 'Vínculo profissional obrigatório.' using errcode='42501'; end if;
 return jsonb_build_object('needs_mfa',coalesce(auth.jwt()->>'aal','')<>'aal2' and exists(select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified'),'fitness',food_fitness_private.is_fitness(p_store),'training',food_fitness_private.is_fitness(p_store) and food_fitness_private.followup_actor(p_store,'training'),'nutrition',food_fitness_private.is_fitness(p_store) and food_fitness_private.followup_actor(p_store,'nutrition'));
end; $$;
revoke all on function public.food_fitness_professional_areas_v1(uuid) from public,anon,authenticated;
grant execute on function public.food_fitness_professional_areas_v1(uuid) to authenticated;
notify pgrst,'reload schema';
commit;

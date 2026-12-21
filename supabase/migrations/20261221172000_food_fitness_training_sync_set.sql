-- Expose the revision of an undone slot so an intentional new set can reuse it.
create or replace function food_fitness_private.session_payload(p_session uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(s)||jsonb_build_object(
  'results',coalesce((select jsonb_agg(to_jsonb(r)-'removed_at' order by r.exercise_id,r.set_number)
    from food_fitness_private.training_results r where r.session_id=s.id and r.removed_at is null),'[]'::jsonb),
  'removed_sets',coalesce((select jsonb_agg(jsonb_build_object(
      'exercise_id',r.exercise_id,'set_number',r.set_number,'removed_at',r.removed_at))
    from food_fitness_private.training_results r where r.session_id=s.id and r.removed_at is not null),'[]'::jsonb))
 from food_fitness_private.training_sessions s where s.id=p_session;
$$;

create function public.food_fitness_training_sync_set_v1(
 p_store uuid,p_session uuid,p_exercise uuid,p_set integer,p_load numeric,
 p_repetitions integer,p_perception text,p_removed_at timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s food_fitness_private.training_sessions%rowtype; r food_fitness_private.training_results%rowtype;
begin
 perform food_fitness_private.require_student_session(p_store);
 select * into s from food_fitness_private.training_sessions
  where id=p_session and store_id=p_store and student_user_id=auth.uid() for update;
 if s.id is null or not food_fitness_private.training_assignment(p_store,auth.uid(),s.workout_id) then
   raise exception 'Treino indisponível para registro.' using errcode='42501';
 end if;
 select * into r from food_fitness_private.training_results
  where session_id=s.id and exercise_id=p_exercise and set_number=p_set;
 if found and r.removed_at is null then
   if r.load_kg is not distinct from p_load and r.repetitions is not distinct from p_repetitions
      and r.perception is not distinct from p_perception then
     return food_fitness_private.session_payload(s.id);
   end if;
   raise exception 'Série já registrada com outros valores.' using errcode='PT409';
 end if;
 if s.status <> 'active' or r.removed_at is distinct from p_removed_at then
   raise exception 'A sessão ou a série foi alterada em outro aparelho.' using errcode='PT409';
 end if;
 return public.food_fitness_training_set_v1(p_store,p_session,p_exercise,p_set,p_load,p_repetitions,p_perception,'save');
end; $$;

revoke all on function public.food_fitness_training_sync_set_v1(uuid,uuid,uuid,integer,numeric,integer,text,timestamptz) from public,anon,authenticated;
grant execute on function public.food_fitness_training_sync_set_v1(uuid,uuid,uuid,integer,numeric,integer,text,timestamptz) to authenticated;

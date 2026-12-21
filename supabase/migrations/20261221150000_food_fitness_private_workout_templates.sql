begin;

alter table public.food_fitness_workouts
  add column is_private_template boolean not null default false,
  add constraint food_fitness_template_must_be_draft
    check (not is_private_template or status = 'draft');

create function public.food_fitness_workout_template_save_v1(p_store uuid, p_workout uuid, p_title text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_id uuid;
begin
  if length(v_title) not between 2 and 120 then
    raise exception 'Informe um nome de 2 a 120 caracteres para o modelo.' using errcode='22023';
  end if;

  -- The existing revision RPC enforces active CREF, store scope, and ownership.
  v_id := (public.food_fitness_workout_revision_v1(p_store, p_workout)->>'id')::uuid;

  update public.food_fitness_workouts
    set is_private_template=true, title=v_title, previous_version_id=null
    where store_id=p_store and id=v_id;

  if to_regclass('food_fitness_private.workout_exercise_notes') is not null then
    delete from food_fitness_private.workout_exercise_notes n
      using public.food_fitness_exercises e
      where e.store_id=p_store and e.workout_id=v_id
        and n.store_id=e.store_id and n.exercise_id=e.id;
  else
    update public.food_fitness_exercises
      set professional_notes=''
      where store_id=p_store and workout_id=v_id;
  end if;

  return jsonb_build_object('id', v_id);
end;
$$;

revoke all on function public.food_fitness_workout_template_save_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.food_fitness_workout_template_save_v1(uuid,uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;

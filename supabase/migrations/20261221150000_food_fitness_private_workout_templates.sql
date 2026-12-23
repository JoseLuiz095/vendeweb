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
  w public.food_fitness_workouts%rowtype;
  exercises jsonb;
begin
  if length(v_title) not between 2 and 120 then
    raise exception 'Informe um nome de 2 a 120 caracteres para o modelo.' using errcode='22023';
  end if;

  -- Create a new draft without copying private notes; never delete source or copied rows.
  if not food_fitness_private.has_training_identity(p_store,auth.uid()) then
    raise exception 'Profissional CREF obrigatório.' using errcode='42501';
  end if;
  select * into w from public.food_fitness_workouts
    where id=p_workout and store_id=p_store and created_by=auth.uid() for update;
  if w.id is null then raise exception 'Ficha própria não encontrada.' using errcode='42501'; end if;
  select jsonb_agg((to_jsonb(e)-array['id','store_id','workout_id','position','professional_notes'])
      ||jsonb_build_object('professional_notes','') order by e.position)
    into exercises from public.food_fitness_exercises e where e.store_id=p_store and e.workout_id=w.id;
  v_id := (public.food_fitness_save_workout(p_store,null,w.level,v_title,w.description,exercises,'custom')->>'id')::uuid;
  update public.food_fitness_workouts
    set is_private_template=true, previous_version_id=null
    where store_id=p_store and id=v_id;

  return jsonb_build_object('id', v_id);
end;
$$;

revoke all on function public.food_fitness_workout_template_save_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.food_fitness_workout_template_save_v1(uuid,uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;

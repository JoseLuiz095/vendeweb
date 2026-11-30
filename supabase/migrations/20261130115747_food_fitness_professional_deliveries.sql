-- Order-scoped clinical tasks; no commercial amounts, billing or admin privileges.
begin;
do $$ begin
 if to_regprocedure('public.food_fitness_deliver_order_workout_v1(uuid,uuid,uuid,boolean)') is null then raise exception 'Instale a entrega guiada Fitness antes das tarefas profissionais.'; end if;
end $$;
create index food_fitness_orders_professional_pending on public.food_fitness_offer_orders(store_id,(snapshot->>'professional_user_id'),created_at)
 where state='paid' and fulfillment_state='review_pending' and snapshot->>'kind'='workout' and snapshot->>'delivery_mode'='personalized';
create function public.food_fitness_professional_deliveries_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if food_fitness_private.followup_actor(p_store,'training') is distinct from true then raise exception 'Perfil de treinamento ativo obrigatório.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'client_id',o.client_id,'student_name',c.name,'offer_name',o.offer_name,'created_at',o.created_at) order by o.created_at)
 from public.food_fitness_offer_orders o
 join public.food_business_clients c on c.id=o.client_id and c.store_id=o.store_id and c.active
 join public.food_fitness_students st on st.store_id=o.store_id and st.client_id=o.client_id and st.user_id=o.student_user_id
 where o.store_id=p_store and o.state='paid' and o.fulfillment_state='review_pending'
 and o.snapshot->>'kind'='workout' and o.snapshot->>'delivery_mode'='personalized'
 and o.snapshot->>'professional_user_id'=auth.uid()::text
 and food_fitness_private.followup_consent(p_store,o.student_user_id,auth.uid(),'training')),'[]'::jsonb);
end; $$;
revoke all on function public.food_fitness_professional_deliveries_v1(uuid) from public,anon,authenticated;
grant execute on function public.food_fitness_professional_deliveries_v1(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;

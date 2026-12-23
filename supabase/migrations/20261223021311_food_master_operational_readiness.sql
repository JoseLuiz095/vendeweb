begin;
-- Master-only, read-only database readiness. Never claims provider/Edge health.
create or replace function public.food_platform_feature_readiness_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.food_is_platform_admin(),false) then raise exception 'Acesso Master com MFA necessário.' using errcode='42501'; end if;
 return jsonb_build_object('scope','database','features',jsonb_build_array(
  jsonb_build_object('code','ai_history','label','Histórico privado de IA','ready',to_regclass('public.food_ai_conversations') is not null and to_regprocedure('public.food_ai_append_turn(uuid,uuid,uuid,text,text,text,jsonb)') is not null),
  jsonb_build_object('code','manual_finance','label','Proteção de lançamentos manuais','ready',to_regprocedure('public.food_financial_manual_create_v1(uuid,uuid,jsonb)') is not null),
  jsonb_build_object('code','order_conversation','label','Conversa vinculada ao pedido','ready',to_regprocedure('public.food_order_conversation_issue_v1(uuid,uuid,uuid,text)') is not null),
  jsonb_build_object('code','printing','label','Comandos da oficina 3D','ready',to_regprocedure('public.food_printing3d_command_v1(uuid,text,jsonb,uuid)') is not null),
  jsonb_build_object('code','dashboard','label','Indicadores da loja','ready',to_regprocedure('public.food_dashboard_metrics_v1(uuid)') is not null),
  jsonb_build_object('code','printing_costs','label','Impressão 3D · histórico de custos','ready',to_regclass('public.food_print_product_cost_revisions') is not null and to_regprocedure('public.food_print_product_cost_v1(uuid,uuid,uuid,jsonb,jsonb,integer,integer,integer,bigint,bigint,boolean)') is not null),
  jsonb_build_object('code','commercial','label','Comércio e Serviços · Central Comercial','ready',to_regprocedure('public.food_commercial_suite_get_v1(uuid)') is not null and to_regprocedure('public.food_commercial_suite_save_v2(uuid,jsonb,bigint)') is not null),
  jsonb_build_object('code','service_acceptance','label','Serviços · aceite de orçamento','ready',to_regprocedure('public.food_service_accept_quote_v1(uuid,jsonb,text)') is not null),
  jsonb_build_object('code','florist_delivery','label','Floricultura · tentativas de entrega','ready',to_regprocedure('public.food_florist_delivery_attempt_v1(uuid,uuid,uuid,text)') is not null),
  jsonb_build_object('code','campaign_sales','label','Influenciador · visitas e vendas por campanha','ready',to_regprocedure('public.food_campaign_sales_v1(uuid,timestamptz,timestamptz)') is not null),
  jsonb_build_object('code','rental_availability','label','Locações · disponibilidade por período','ready',to_regprocedure('public.food_rental_availability_v1(uuid,timestamptz,timestamptz)') is not null),
  jsonb_build_object('code','rental_units','label','Locações · unidades físicas e devolução','ready',to_regclass('public.food_rental_physical_units') is not null),
  jsonb_build_object('code','beauty','label','Beleza · agenda e encaixes','ready',to_regprocedure('public.food_beauty_admin_v1(uuid,text,jsonb)') is not null and exists(select 1 from information_schema.columns where table_schema='food_beauty_private' and table_name='leads' and column_name='variant_id')),
  jsonb_build_object('code','fitness_templates','label','Fitness · modelos privados de treino','ready',to_regprocedure('public.food_fitness_workout_template_save_v1(uuid,uuid,text)') is not null),
  jsonb_build_object('code','fitness_versions','label','Fitness · revisão das fichas atribuídas','ready',exists(select 1 from information_schema.columns where table_schema='public' and table_name='food_fitness_workout_assignments' and column_name='superseded_at')),
  jsonb_build_object('code','fitness_followup','label','Fitness · retorno do primeiro treino','ready',to_regprocedure('public.food_fitness_assignment_followup_v1(uuid,uuid,uuid,timestamptz)') is not null),
  jsonb_build_object('code','fitness_sync','label','Fitness · sincronização das séries','ready',to_regprocedure('public.food_fitness_training_sync_set_v1(uuid,uuid,uuid,integer,numeric,integer,text,timestamptz)') is not null),
  jsonb_build_object('code','catalog_setup','label','Todos os ramos · preparação inicial do catálogo','ready',to_regprocedure('public.food_catalog_initialize_v1(uuid,text,text,jsonb)') is not null),
  jsonb_build_object('code','segment_prices','label','Planos por ramo · configuração','ready',to_regclass('public.food_segment_plan_prices') is not null)
 ));
end $$;
revoke all on function public.food_platform_feature_readiness_v1() from public,anon;
grant execute on function public.food_platform_feature_readiness_v1() to authenticated;

notify pgrst, 'reload schema';
commit;

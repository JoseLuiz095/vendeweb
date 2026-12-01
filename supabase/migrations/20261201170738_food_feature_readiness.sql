-- Master-only, read-only database readiness. Never claims provider/Edge health.
create function public.food_platform_feature_readiness_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.food_is_platform_admin(),false) then raise exception 'Acesso Master com MFA necessário.' using errcode='42501'; end if;
 return jsonb_build_object('scope','database','features',jsonb_build_array(
  jsonb_build_object('code','ai_history','label','Histórico privado de IA','ready',to_regclass('public.food_ai_conversations') is not null and to_regprocedure('public.food_ai_append_turn(uuid,uuid,uuid,text,text,text,jsonb)') is not null),
  jsonb_build_object('code','manual_finance','label','Proteção de lançamentos manuais','ready',to_regprocedure('public.food_financial_manual_create_v1(uuid,uuid,jsonb)') is not null),
  jsonb_build_object('code','order_conversation','label','Conversa vinculada ao pedido','ready',to_regprocedure('public.food_order_conversation_issue_v1(uuid,uuid,uuid,text)') is not null),
  jsonb_build_object('code','printing','label','Comandos da oficina 3D','ready',to_regprocedure('public.food_printing3d_command_v1(uuid,text,jsonb,uuid)') is not null)
 ));
end $$;
revoke all on function public.food_platform_feature_readiness_v1() from public,anon;
grant execute on function public.food_platform_feature_readiness_v1() to authenticated;

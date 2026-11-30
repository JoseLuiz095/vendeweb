-- Vertical: food Fitness. Assisted administration never impersonates a student.
begin;
do $$ begin
 if (select md5(replace(prosrc,E'\r','')) from pg_proc where oid='public.food_fitness_confirm_order_v1(uuid,uuid,text)'::regprocedure) is distinct from '85c7a7c143f936883842ba25d043bfaf'
 or (select md5(replace(prosrc,E'\r','')) from pg_proc where oid='public.food_fitness_assign_workout(uuid,uuid,uuid)'::regprocedure) is distinct from 'ee624ceb61a73cc8b7ef158c152083a1'
 then raise exception 'Contratos Fitness mudaram: revise o diff antes de aplicar a entrega guiada.'; end if;
end $$;
alter table public.food_fitness_offer_orders add column origin text not null default 'site' check(origin in ('site','assisted'));
alter table public.food_fitness_offer_orders add column delivered_workout_id uuid;
alter table public.food_fitness_offer_orders add column delivered_by uuid references auth.users(id);
alter table public.food_fitness_offer_orders add column delivered_at timestamptz;
alter table public.food_fitness_offer_orders add constraint food_fitness_delivered_workout_store_fk foreign key(delivered_workout_id,store_id) references public.food_fitness_workouts(id,store_id);
create index food_fitness_order_delivered_workout on public.food_fitness_offer_orders(store_id,client_id,delivered_workout_id) where state='paid';
create table food_fitness_private.assisted_sales (
 id uuid primary key default gen_random_uuid(), store_id uuid not null references public.food_stores(id),
 client_id uuid not null, offer_id uuid not null, request_id uuid not null,
 snapshot jsonb not null, order_id uuid, created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 unique(store_id,request_id), foreign key(client_id,store_id) references public.food_business_clients(id,store_id),
 foreign key(offer_id,store_id) references public.food_fitness_offers(id,store_id),
 foreign key(order_id,store_id) references public.food_fitness_offer_orders(id,store_id)
);
create index food_fitness_assisted_pending on food_fitness_private.assisted_sales(store_id,created_at desc) where order_id is null;
alter table food_fitness_private.assisted_sales enable row level security;
revoke all on food_fitness_private.assisted_sales from public,anon,authenticated;
create function food_fitness_private.require_sales_admin(p_store uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not food_fitness_private.is_fitness(p_store) or not public.food_is_store_admin(p_store)
 or auth.uid() is null or coalesce(auth.jwt()->>'aal','')<>'aal2'
 or not exists(select 1 from auth.sessions s where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=auth.uid() and (s.not_after is null or s.not_after>now()))
 then raise exception 'FITNESS_ADMIN_MFA_REQUIRED' using errcode='42501'; end if;
end; $$;
revoke all on function food_fitness_private.require_sales_admin(uuid) from public,anon,authenticated;

create function public.food_fitness_assisted_sale_v1(p_store uuid,p_client uuid,p_offer uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.food_fitness_offers%rowtype; sale food_fitness_private.assisted_sales%rowtype; student uuid; target uuid; purpose text;
begin
 perform food_fitness_private.require_sales_admin(p_store);
 if p_request is null or not exists(select 1 from public.food_business_clients c where c.id=p_client and c.store_id=p_store and c.active) then raise exception 'Selecione uma pessoa ativa desta loja.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('food-fitness-assisted:'||p_store::text||':'||p_request::text,0));
 select * into sale from food_fitness_private.assisted_sales where store_id=p_store and request_id=p_request for update;
 if sale.id is not null and (sale.client_id<>p_client or sale.offer_id<>p_offer) then raise exception 'Referência já utilizada para outra venda.' using errcode='23505'; end if;
 if sale.order_id is not null then return jsonb_build_object('id',sale.id,'order_id',sale.order_id,'status','registered'); end if;
 select * into f from public.food_fitness_offers where id=p_offer and store_id=p_store for share;
 if f.id is null or not food_fitness_private.offer_ready(f) then raise exception 'Oferta indisponível; revise antes de registrar a venda.' using errcode='22023'; end if;
 if sale.id is not null and sale.snapshot is distinct from to_jsonb(f) then raise exception 'A oferta mudou desde o rascunho. Confira as novas condições e registre uma nova venda.' using errcode='22023'; end if;
 if sale.id is null then
  insert into food_fitness_private.assisted_sales(store_id,client_id,offer_id,request_id,snapshot,created_by)
  values(p_store,p_client,p_offer,p_request,to_jsonb(f),auth.uid()) returning * into sale;
  insert into public.food_business_audit(store_id,actor_id,action,details) values(p_store,auth.uid(),'fitness.assisted_draft',jsonb_build_object('sale_id',sale.id,'client_id',p_client));
 end if;
 select st.user_id into student from public.food_fitness_students st where st.store_id=p_store and st.client_id=p_client;
 purpose:=case when f.kind in ('nutrition_consult','nutrition_plan') then 'nutrition' else 'training' end;
 if student is null or not food_fitness_private.identity_verified(student) then return jsonb_build_object('id',sale.id,'order_id',null,'status','account_pending'); end if;
 if not food_fitness_private.followup_consent(p_store,student,f.professional_user_id,purpose) then return jsonb_build_object('id',sale.id,'order_id',null,'status','consent_pending'); end if;
 insert into public.food_fitness_offer_orders(store_id,offer_id,student_user_id,client_id,request_id,price_cents,offer_name,origin)
 values(p_store,p_offer,student,p_client,sale.id,f.price_cents,f.name,'assisted') returning id into target;
 update food_fitness_private.assisted_sales set order_id=target where id=sale.id;
 insert into public.food_business_audit(store_id,actor_id,action,details) values(p_store,auth.uid(),'fitness.assisted_registered',jsonb_build_object('sale_id',sale.id,'order_id',target));
 return jsonb_build_object('id',sale.id,'order_id',target,'status','registered');
end; $$;
create function public.food_fitness_assisted_drafts_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not food_fitness_private.is_fitness(p_store) or not public.food_is_store_admin(p_store) then raise exception 'Admin da loja obrigatório.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'client_id',s.client_id,'client_name',c.name,'offer_id',s.offer_id,'offer_name',s.snapshot->>'name','price_cents',s.snapshot->'price_cents','request_id',s.request_id,'created_at',s.created_at) order by s.created_at desc)
 from food_fitness_private.assisted_sales s join public.food_business_clients c on c.id=s.client_id and c.store_id=s.store_id where s.store_id=p_store and s.order_id is null),'[]'::jsonb);
end; $$;

-- Clinical delivery is performed by the contracted professional, not any manager.
create function public.food_fitness_deliver_order_workout_v1(p_store uuid,p_order uuid,p_workout uuid,p_reviewed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.food_fitness_offer_orders%rowtype; w public.food_fitness_workouts%rowtype;
begin
 if p_reviewed is distinct from true or food_fitness_private.followup_actor(p_store,'training') is distinct from true then raise exception 'Revisão individual e perfil de treinamento obrigatórios.' using errcode='42501'; end if;
 select * into o from public.food_fitness_offer_orders where id=p_order and store_id=p_store for update;
 if o.id is null or o.state<>'paid' or (o.snapshot->>'kind') is distinct from 'workout' or (o.snapshot->>'delivery_mode') is distinct from 'personalized'
 or (o.snapshot->>'professional_user_id')::uuid is distinct from auth.uid()
 or food_fitness_private.followup_consent(p_store,o.student_user_id,auth.uid(),'training') is distinct from true
 or not exists(select 1 from public.food_fitness_students st where st.store_id=p_store and st.user_id=o.student_user_id and st.client_id=o.client_id)
 then raise exception 'Compra paga e autorização para o profissional contratado são obrigatórias.' using errcode='42501'; end if;
 if o.fulfillment_state='delivered' then
  if o.delivered_workout_id=p_workout then return jsonb_build_object('id',o.id,'workout_id',p_workout,'state','delivered'); end if;
  raise exception 'Entrega concluída é imutável. Prepare uma nova versão em outro atendimento.' using errcode='22023';
 end if;
 if o.fulfillment_state<>'review_pending' then raise exception 'Esta contratação não aguarda entrega de treino.' using errcode='22023'; end if;
 select * into w from public.food_fitness_workouts where id=p_workout and store_id=p_store for share;
 if w.id is null or w.status<>'approved' or w.approved_by is distinct from auth.uid() or w.created_by is distinct from auth.uid()
 or not exists(select 1 from public.food_fitness_exercises where workout_id=w.id and store_id=p_store)
 then raise exception 'Escolha uma versão própria aprovada, com exercícios.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('food-fitness-grant:'||p_store::text||':'||o.client_id::text||':'||p_workout::text,0));
 if exists(select 1 from public.food_fitness_workout_assignments where store_id=p_store and client_id=o.client_id and workout_id=p_workout and purchase_id is null and not active) then raise exception 'Atribuição manual retirada exige revisão própria.' using errcode='42501'; end if;
 insert into public.food_fitness_workout_assignments(store_id,workout_id,client_id,assigned_by,purchase_id)
 values(p_store,p_workout,o.client_id,auth.uid(),o.id)
 on conflict(store_id,workout_id,client_id) do update set active=true,assigned_by=excluded.assigned_by,assigned_at=now(),purchase_id=excluded.purchase_id
 where food_fitness_workout_assignments.purchase_id is not null;
 update public.food_fitness_offer_orders set fulfillment_state='delivered',delivered_workout_id=p_workout,delivered_by=auth.uid(),delivered_at=now() where id=o.id;
 insert into public.food_fitness_order_notifications(store_id,order_id,student_user_id,event_kind) values(p_store,o.id,o.student_user_id,'delivered') on conflict(order_id,event_kind) do nothing;
 insert into public.food_business_audit(store_id,actor_id,action,details) values(p_store,auth.uid(),'fitness.order_workout_delivered',jsonb_build_object('order_id',o.id,'workout_id',p_workout,'client_id',o.client_id));
 return jsonb_build_object('id',o.id,'workout_id',p_workout,'state','delivered');
end; $$;
create or replace function public.food_fitness_admin_orders_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.food_is_store_admin(p_store) then raise exception 'Sem acesso aos pedidos.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(o)||jsonb_build_object('student_name',c.name) order by o.created_at desc) from public.food_fitness_offer_orders o join public.food_business_clients c on c.id=o.client_id and c.store_id=o.store_id where o.store_id=p_store),'[]'::jsonb);
end; $$;

create or replace function public.food_fitness_confirm_order_v1(p_store uuid,p_order uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.food_fitness_offer_orders%rowtype; offer public.food_fitness_offers%rowtype;
  grant_workout uuid;
  sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'aal','') <> 'aal2' or sid is null
    or not exists(select 1 from auth.sessions s where s.id=sid and s.user_id=auth.uid() and (s.not_after is null or s.not_after>now()))
    or not exists(select 1 from public.food_store_users u where u.store_id=p_store and u.user_id=auth.uid()
      and u.active and u.role in ('owner','admin')) then raise exception 'FITNESS_ADMIN_MFA_REQUIRED' using errcode='42501'; end if;
  if p_action is null or p_action not in ('confirm','refund') then raise exception 'Ação inválida.' using errcode='22023'; end if;
  select * into v from public.food_fitness_offer_orders where id=p_order and store_id=p_store for update;
  if v.id is null then raise exception 'Pedido não encontrado nesta loja.' using errcode='42501'; end if;
  select * into offer from public.food_fitness_offers where id=v.offer_id and store_id=v.store_id;
  grant_workout:=coalesce(v.delivered_workout_id,offer.workout_id);
  if grant_workout is not null then perform pg_advisory_xact_lock(hashtextextended('food-fitness-grant:'||p_store::text||':'||v.client_id::text||':'||grant_workout::text,0)); end if;
  if p_action='confirm' then
    if v.state='paid' then return jsonb_build_object('id',v.id,'state','paid'); end if;
    if v.state<>'pending' or not food_fitness_private.offer_ready(offer) or offer.price_cents<>v.price_cents then
      raise exception 'Pedido ou oferta mudou; revisão manual obrigatória.' using errcode='22023';
    end if;
    if not exists(select 1 from public.food_fitness_students st where st.store_id=p_store and st.user_id=v.student_user_id and st.client_id=v.client_id) then raise exception 'O vínculo da pessoa mudou. Revise esta contratação.' using errcode='42501'; end if;
    update public.food_fitness_offer_orders set state='paid',paid_at=now(),confirmed_by=auth.uid(),fulfillment_state=case when offer.kind in ('assessment','combo','nutrition_consult') then 'booking_pending' when offer.kind='nutrition_plan' or offer.delivery_mode='personalized' then 'review_pending' else 'delivered' end where id=v.id;
    if offer.kind='workout' and offer.delivery_mode='ready' and offer.workout_id is not null then
      if exists(select 1 from public.food_fitness_workout_assignments a where a.store_id=p_store
        and a.workout_id=offer.workout_id and a.client_id=v.client_id and a.purchase_id is null and not a.active) then
        raise exception 'Atribuição manual revogada exige revisão profissional.' using errcode='42501';
      end if;
      insert into public.food_fitness_workout_assignments(store_id,workout_id,client_id,assigned_by,purchase_id)
      values(p_store,offer.workout_id,v.client_id,offer.professional_user_id,v.id)
      on conflict(store_id,workout_id,client_id) do update set active=true,assigned_by=excluded.assigned_by,
        assigned_at=now(),purchase_id=excluded.purchase_id
      where food_fitness_workout_assignments.purchase_id is not null;
    end if;
  else
    if v.state='refunded' then return jsonb_build_object('id',v.id,'state','refunded'); end if;
    if v.state<>'paid' then raise exception 'Somente compra paga pode ser reembolsada.' using errcode='22023'; end if;
    if v.appointment_id is not null and exists(select 1 from public.food_business_appointments a where a.id=v.appointment_id and (a.status='completed' or a.starts_at<=now() and a.status<>'cancelled')) then raise exception 'Atendimento iniciado exige revisão profissional antes do reembolso.' using errcode='22023'; end if;
    if v.appointment_id is not null then update public.food_business_appointments set status='cancelled',updated_at=now() where id=v.appointment_id and store_id=p_store; end if;
    update public.food_fitness_offer_orders set state='refunded',revoked_at=now(),fulfillment_state='refunded' where id=v.id;
    if grant_workout is not null and not exists(select 1 from public.food_fitness_offer_orders other
      join public.food_fitness_offers f on f.id=other.offer_id and f.store_id=other.store_id
      where other.store_id=p_store and other.client_id=v.client_id and other.id<>v.id and other.state='paid'
        and other.fulfillment_state='delivered' and coalesce(other.delivered_workout_id,f.workout_id)=grant_workout) then
      update public.food_fitness_workout_assignments set active=false
      where store_id=p_store and workout_id=grant_workout and client_id=v.client_id and purchase_id is not null;
    end if;
  end if;
  insert into public.food_business_audit(store_id,actor_id,action,details)
    values(p_store,auth.uid(),'fitness.order_'||p_action,jsonb_build_object('order_id',v.id,'student_user_id',v.student_user_id));
  insert into public.food_fitness_order_notifications(store_id,order_id,student_user_id,event_kind)
    values(p_store,v.id,v.student_user_id,case when p_action='confirm' then 'paid' else 'refunded' end);
  return jsonb_build_object('id',v.id,'state',case when p_action='confirm' then 'paid' else 'refunded' end);
end; $$;

create or replace function public.food_fitness_assign_workout(p_store uuid,p_workout uuid,p_client uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if not food_fitness_private.is_fitness(p_store) or not food_business_private.module_enabled(p_store,'training') or not exists(select 1 from public.food_service_professionals p join public.food_store_users u on u.store_id=p.store_id and u.user_id=p.user_id and u.active where p.store_id=p_store and p.user_id=auth.uid() and p.active and p.kind='training' and p.council='CREF') then raise exception 'Profissional CREF ativo obrigatório.' using errcode='42501'; end if;
  if not exists(select 1 from public.food_fitness_workouts where id=p_workout and store_id=p_store and status='approved' and approved_by=auth.uid())
    or not exists(select 1 from public.food_fitness_students st where st.store_id=p_store and st.client_id=p_client and exists(select 1 from public.food_fitness_professional_authorizations a where a.store_id=st.store_id and a.student_user_id=st.user_id and a.professional_user_id=auth.uid() and a.purpose='training' and a.active)) then
    raise exception 'Ficha própria aprovada e autorização ativa do aluno são obrigatórias.' using errcode='42501';
  end if;
  insert into public.food_fitness_workout_assignments(store_id,workout_id,client_id,assigned_by) values(p_store,p_workout,p_client,auth.uid())
  on conflict(store_id,workout_id,client_id) do update set active=true,assigned_by=auth.uid(),assigned_at=now(),purchase_id=null returning id into target;
  insert into public.food_business_audit(store_id,actor_id,action,details) values(p_store,auth.uid(),'fitness.workout_assigned',jsonb_build_object('workout_id',p_workout,'client_id',p_client));
  return jsonb_build_object('assignment_id',target,'workout_id',p_workout,'client_id',p_client,'professional_user_id',auth.uid());
end; $$;

-- Explicit student projection also works when the same identity has a professional role.
create function public.food_fitness_student_workouts_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform food_fitness_private.require_student_session(p_store);
 return coalesce((select jsonb_agg(to_jsonb(w)||jsonb_build_object('professional',jsonb_build_object('user_id',sp.user_id,'name',sp.name,'council',sp.council,'registration',sp.registration),'exercises',(select coalesce(jsonb_agg(to_jsonb(e)-'professional_notes' order by e.position),'[]'::jsonb) from public.food_fitness_exercises e where e.workout_id=w.id and e.store_id=w.store_id)) order by w.created_at desc)
 from public.food_fitness_workouts w join public.food_service_professionals sp on sp.store_id=w.store_id and sp.user_id=w.approved_by
 where w.store_id=p_store and food_fitness_private.training_assignment(p_store,auth.uid(),w.id)),'[]'::jsonb);
end; $$;
revoke all on function public.food_fitness_student_workouts_v1(uuid) from public,anon,authenticated;
grant execute on function public.food_fitness_student_workouts_v1(uuid) to authenticated;
revoke all on function public.food_fitness_assisted_sale_v1(uuid,uuid,uuid,uuid),public.food_fitness_assisted_drafts_v1(uuid),public.food_fitness_deliver_order_workout_v1(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.food_fitness_assisted_sale_v1(uuid,uuid,uuid,uuid),public.food_fitness_assisted_drafts_v1(uuid),public.food_fitness_deliver_order_workout_v1(uuid,uuid,uuid,boolean) to authenticated;
notify pgrst, 'reload schema';
commit;

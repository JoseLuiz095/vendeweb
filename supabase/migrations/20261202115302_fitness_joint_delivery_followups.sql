-- Fitness only: optional joint delivery, private clinical context, existing followup queue.
begin;
alter table public.food_fitness_offers add column nutrition_professional_user_id uuid,
 add column nutrition_delivery_terms text not null default '' check(length(nutrition_delivery_terms)<=1000),
 add foreign key(store_id,nutrition_professional_user_id) references public.food_service_professionals(store_id,user_id);

alter function food_fitness_private.offer_ready(public.food_fitness_offers) rename to offer_ready_before_joint_v1;
revoke all on function food_fitness_private.offer_ready_before_joint_v1(public.food_fitness_offers) from public,anon,authenticated;
create function food_fitness_private.offer_ready(p_offer public.food_fitness_offers)
returns boolean language sql stable security definer set search_path='' as $$
 select food_fitness_private.offer_ready_before_joint_v1(p_offer) and
 (p_offer.nutrition_professional_user_id is null or (p_offer.kind='workout' and p_offer.delivery_mode='personalized'
 and length(trim(p_offer.nutrition_delivery_terms))>=3 and food_business_private.module_enabled(p_offer.store_id,'nutrition')
 and exists(select 1 from public.food_service_professionals p join public.food_store_users u on u.store_id=p.store_id and u.user_id=p.user_id and u.active
 where p.store_id=p_offer.store_id and p.user_id=p_offer.nutrition_professional_user_id and p.active and p.kind='nutrition' and p.council='CRN' and length(trim(p.registration))>0)));
$$;
revoke all on function food_fitness_private.offer_ready(public.food_fitness_offers) from public,anon,authenticated;
grant execute on function food_fitness_private.offer_ready(public.food_fitness_offers) to authenticated;

create function public.food_fitness_offer_joint_v1(p_store uuid,p_offer uuid,p_professional uuid,p_terms text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.food_fitness_offers%rowtype;
begin
 perform food_fitness_private.require_sales_admin(p_store);
 select * into o from public.food_fitness_offers where store_id=p_store and id=p_offer for update;
 if o.id is null then raise exception 'Oferta desta loja obrigatória.' using errcode='42501'; end if;
 if (o.nutrition_professional_user_id is distinct from p_professional or o.nutrition_delivery_terms is distinct from coalesce(trim(p_terms),''))
 and exists(select 1 from public.food_fitness_offer_orders where store_id=p_store and offer_id=p_offer) then raise exception 'Oferta contratada é preservada. Crie outra versão.' using errcode='22023'; end if;
 if p_professional is not null and (o.kind<>'workout' or o.delivery_mode<>'personalized' or p_terms is null or length(trim(p_terms)) not between 3 and 1000
 or not food_business_private.module_enabled(p_store,'nutrition') or not exists(select 1 from public.food_service_professionals p join public.food_store_users u on u.store_id=p.store_id and u.user_id=p.user_id and u.active where p.store_id=p_store and p.user_id=p_professional and p.active and p.kind='nutrition' and p.council='CRN' and length(trim(p.registration))>0)) then raise exception 'Nutricionista ativa desta loja, CRN e condições próprias obrigatórios.' using errcode='42501'; end if;
 update public.food_fitness_offers set nutrition_professional_user_id=p_professional,nutrition_delivery_terms=case when p_professional is null then '' else trim(p_terms) end,published=false,updated_at=now() where id=o.id;
 return jsonb_build_object('id',o.id,'published',false);
end; $$;

create or replace function public.food_fitness_offers_v1(p_store uuid,p_admin boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_admin and not exists(select 1 from public.food_store_users where store_id=p_store and user_id=auth.uid() and active and role in ('owner','admin')) then raise exception 'Sem permissão para consultar rascunhos.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(o)||jsonb_build_object('professional_name',p.name,'professional_registration',p.registration,'professional_council',p.council,'nutrition_professional_name',np.name,'nutrition_registration',np.registration) order by o.created_at,o.id)
 from public.food_fitness_offers o join public.food_service_professionals p on p.store_id=o.store_id and p.user_id=o.professional_user_id
 left join public.food_service_professionals np on np.store_id=o.store_id and np.user_id=o.nutrition_professional_user_id
 where o.store_id=p_store and (p_admin or food_fitness_private.offer_ready(o))),'[]'::jsonb);
end; $$;

create table food_fitness_private.joint_deliveries (
 id uuid primary key default gen_random_uuid(),store_id uuid not null,order_id uuid not null,
 purpose text not null check(purpose in ('training','nutrition')),professional_user_id uuid not null,
 status text not null default 'pending' check(status in ('pending','delivered','cancelled')),
 content_id uuid,delivered_at timestamptz,
 unique(order_id,purpose),foreign key(order_id,store_id) references public.food_fitness_offer_orders(id,store_id),
 foreign key(store_id,professional_user_id) references public.food_service_professionals(store_id,user_id)
);
create index food_fitness_joint_pending on food_fitness_private.joint_deliveries(store_id,professional_user_id) where status='pending';
alter table food_fitness_private.joint_deliveries enable row level security;
revoke all on food_fitness_private.joint_deliveries from public,anon,authenticated;
create function food_fitness_private.freeze_joint_tasks() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' and nullif(new.snapshot->>'nutrition_professional_user_id','') is not null then
  insert into food_fitness_private.joint_deliveries(store_id,order_id,purpose,professional_user_id) values
   (new.store_id,new.id,'training',(new.snapshot->>'professional_user_id')::uuid),
   (new.store_id,new.id,'nutrition',(new.snapshot->>'nutrition_professional_user_id')::uuid);
 elsif tg_op='UPDATE' and new.state in ('cancelled','refunded') and new.state is distinct from old.state then
  update food_fitness_private.joint_deliveries set status='cancelled' where order_id=new.id;
 end if;
 return new;
end; $$;
revoke all on function food_fitness_private.freeze_joint_tasks() from public,anon,authenticated;
create trigger food_fitness_joint_tasks after insert or update of state on public.food_fitness_offer_orders for each row execute function food_fitness_private.freeze_joint_tasks();

create function public.food_fitness_joint_tasks_v1(p_store uuid,p_order uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=public.food_is_store_admin(p_store);
begin
 if auth.uid() is null or not food_fitness_private.is_fitness(p_store) then raise exception 'Conta desta loja obrigatória.' using errcode='42501'; end if;
 if not manager and not (food_fitness_private.followup_actor(p_store,'training') or food_fitness_private.followup_actor(p_store,'nutrition')) then perform food_fitness_private.require_student_session(p_store); end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'order_id',o.id,'client_id',o.client_id,'student_name',c.name,'offer_name',o.offer_name,'purpose',t.purpose,'professional_name',p.name,'professional_registration',p.registration,'status',t.status,'payment_state',o.state,
 'student_user_id',case when t.professional_user_id=auth.uid() and food_fitness_private.followup_consent(p_store,o.student_user_id,auth.uid(),t.purpose) then o.student_user_id else null end,'can_deliver',o.state='paid' and t.status='pending' and t.professional_user_id=auth.uid() and food_fitness_private.followup_actor(p_store,t.purpose) and food_fitness_private.followup_consent(p_store,o.student_user_id,auth.uid(),t.purpose)) order by o.created_at,t.purpose)
 from food_fitness_private.joint_deliveries t join public.food_fitness_offer_orders o on o.id=t.order_id and o.store_id=t.store_id
 join public.food_business_clients c on c.id=o.client_id and c.store_id=o.store_id join public.food_service_professionals p on p.store_id=t.store_id and p.user_id=t.professional_user_id
 where t.store_id=p_store and (p_order is null or t.order_id=p_order) and (p_order is not null or t.status='pending' and o.state='paid')
 and (manager or (o.student_user_id=auth.uid()) or (t.professional_user_id=auth.uid() and food_fitness_private.followup_actor(p_store,t.purpose) and food_fitness_private.followup_consent(p_store,o.student_user_id,auth.uid(),t.purpose)))),'[]'::jsonb);
end; $$;

-- Keep the tested legacy workout delivery and its grants; coordinate final package status afterwards.
alter function public.food_fitness_deliver_order_workout_v1(uuid,uuid,uuid,boolean) set schema food_fitness_private;
revoke all on function food_fitness_private.food_fitness_deliver_order_workout_v1(uuid,uuid,uuid,boolean) from public,anon,authenticated;
create function public.food_fitness_deliver_order_workout_v1(p_store uuid,p_order uuid,p_workout uuid,p_reviewed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; done boolean; prior food_fitness_private.joint_deliveries%rowtype;
begin
 select t.* into prior from food_fitness_private.joint_deliveries t join public.food_fitness_offer_orders o on o.id=t.order_id and o.store_id=t.store_id where t.store_id=p_store and t.order_id=p_order and t.purpose='training' and t.professional_user_id=auth.uid() and o.state='paid' for update of o,t;
 if prior.status='delivered' then
  if p_reviewed is distinct from true or prior.content_id is distinct from p_workout or not food_fitness_private.followup_actor(p_store,'training') or not exists(select 1 from public.food_fitness_offer_orders o where o.id=p_order and food_fitness_private.followup_consent(p_store,o.student_user_id,auth.uid(),'training')) then raise exception 'Entrega e autorização anteriores devem ser preservadas.' using errcode='42501'; end if;
  return jsonb_build_object('id',p_order,'workout_id',p_workout,'state',(select fulfillment_state from public.food_fitness_offer_orders where id=p_order));
 end if;
 result:=food_fitness_private.food_fitness_deliver_order_workout_v1(p_store,p_order,p_workout,p_reviewed);
 if exists(select 1 from food_fitness_private.joint_deliveries where store_id=p_store and order_id=p_order) then
  update food_fitness_private.joint_deliveries set status='delivered',content_id=p_workout,delivered_at=coalesce(delivered_at,now()) where store_id=p_store and order_id=p_order and purpose='training';
  done:=not exists(select 1 from food_fitness_private.joint_deliveries where store_id=p_store and order_id=p_order and status<>'delivered');
  if not done then
   update public.food_fitness_offer_orders set fulfillment_state='review_pending',delivered_at=null where store_id=p_store and id=p_order;
   delete from public.food_fitness_order_notifications where store_id=p_store and order_id=p_order and event_kind='delivered';
   result:=result||jsonb_build_object('state','review_pending');
  end if;
 end if;
 return result;
end; $$;

create function public.food_fitness_deliver_order_nutrition_v1(p_store uuid,p_order uuid,p_plan uuid,p_reviewed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.food_fitness_offer_orders%rowtype; task food_fitness_private.joint_deliveries%rowtype;
begin
 if p_reviewed is distinct from true or food_fitness_private.followup_actor(p_store,'nutrition') is distinct from true then raise exception 'Revisão e perfil de Nutrição obrigatórios.' using errcode='42501'; end if;
 select * into o from public.food_fitness_offer_orders where store_id=p_store and id=p_order for update;
 select * into task from food_fitness_private.joint_deliveries where store_id=p_store and order_id=p_order and purpose='nutrition' and professional_user_id=auth.uid() for update;
 if o.id is null or o.state<>'paid' or task.id is null or task.status='cancelled' or not food_fitness_private.followup_consent(p_store,o.student_user_id,auth.uid(),'nutrition')
 or not exists(select 1 from public.food_fitness_nutrition_plans where store_id=p_store and id=p_plan and student_user_id=o.student_user_id and professional_user_id=auth.uid() and status='approved' and valid_until>=current_date) and not exists(select 1 from food_fitness_private.nutrition_documents d join public.food_service_professionals p on p.store_id=d.store_id and p.user_id=auth.uid() where d.store_id=p_store and d.id=p_plan and d.student_user_id=o.student_user_id and d.client_id=o.client_id and d.status='ready' and lower(trim(d.author_registration))=lower(trim(p.registration))) then raise exception 'Plano próprio aprovado ou original de sua autoria e autorização ativa desta pessoa obrigatórios.' using errcode='42501'; end if;
 if task.status='delivered' and task.content_id is distinct from p_plan then raise exception 'Entrega preservada. Use outra contratação para uma nova versão.' using errcode='22023'; end if;
 update food_fitness_private.joint_deliveries set status='delivered',content_id=p_plan,delivered_at=coalesce(delivered_at,now()) where id=task.id;
 if not exists(select 1 from food_fitness_private.joint_deliveries where order_id=p_order and status<>'delivered') then
  update public.food_fitness_offer_orders set fulfillment_state='delivered',delivered_at=now() where id=p_order;
  insert into public.food_fitness_order_notifications(store_id,order_id,student_user_id,event_kind) values(p_store,p_order,o.student_user_id,'delivered') on conflict(order_id,event_kind) do nothing;
 end if;
 return jsonb_build_object('id',task.id,'state','delivered');
end; $$;

create function public.food_fitness_joint_nutrition_sources_v1(p_store uuid,p_order uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o public.food_fitness_offer_orders%rowtype;
begin
 select o1.* into o from public.food_fitness_offer_orders o1 join food_fitness_private.joint_deliveries t on t.order_id=o1.id and t.store_id=o1.store_id and t.purpose='nutrition' and t.professional_user_id=auth.uid() where o1.id=p_order and o1.store_id=p_store and o1.state='paid';
 if o.id is null or not food_fitness_private.followup_actor(p_store,'nutrition') or not food_fitness_private.followup_consent(p_store,o.student_user_id,auth.uid(),'nutrition') then raise exception 'Entrega nutricional própria e autorização ativa obrigatórias.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(x) from (
 select p.id,p.title,'plan'::text kind from public.food_fitness_nutrition_plans p where p.store_id=p_store and p.student_user_id=o.student_user_id and p.professional_user_id=auth.uid() and p.status='approved' and p.valid_until>=current_date
 union all select d.id,d.title,'original'::text kind from food_fitness_private.nutrition_documents d join public.food_service_professionals p on p.store_id=d.store_id and p.user_id=auth.uid() where d.store_id=p_store and d.student_user_id=o.student_user_id and d.client_id=o.client_id and d.status='ready' and lower(trim(d.author_registration))=lower(trim(p.registration))
 ) x),'[]'::jsonb);
end; $$;
revoke all on function public.food_fitness_joint_nutrition_sources_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.food_fitness_joint_nutrition_sources_v1(uuid,uuid) to authenticated;

-- No new agenda: administrative followup rows hold a neutral title; clinical linkage stays private.
create table food_fitness_private.review_followups (
 followup_id uuid primary key references public.food_business_followups(id) on delete cascade,
 store_id uuid not null,student_user_id uuid not null,professional_user_id uuid not null,
 purpose text not null check(purpose in ('training','nutrition')),context_type text not null check(context_type in ('session','assessment')),context_id uuid not null,
 unique(store_id,professional_user_id,purpose,context_type,context_id),
 foreign key(store_id,student_user_id) references public.food_fitness_students(store_id,user_id),
 foreign key(store_id,professional_user_id) references public.food_service_professionals(store_id,user_id)
);
create index food_fitness_review_student on food_fitness_private.review_followups(store_id,student_user_id);
alter table food_fitness_private.review_followups enable row level security;
revoke all on food_fitness_private.review_followups from public,anon,authenticated;
create function public.food_fitness_review_followup_save_v1(p_store uuid,p_student uuid,p_kind text,p_context_type text,p_context uuid,p_due timestamptz,p_review text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; client uuid;
begin
 if p_kind is null or p_kind not in ('training','nutrition') or not food_fitness_private.followup_actor(p_store,p_kind) or not food_fitness_private.followup_consent(p_store,p_student,auth.uid(),p_kind) then raise exception 'Profissional e autorização da finalidade obrigatórios.' using errcode='42501'; end if;
 if p_due is null or p_due<=now() or p_due>now()+interval '2 years' or p_context_type is null or p_context_type not in ('session','assessment') or p_context is null then raise exception 'Confira o contexto e o prazo futuro de revisão.' using errcode='22023'; end if;
 if p_context_type='session' then
  if p_kind<>'training' or not exists(select 1 from food_fitness_private.training_sessions where id=p_context and store_id=p_store and student_user_id=p_student and professional_user_id=auth.uid() and status='completed') then raise exception 'Sessão concluída própria obrigatória.' using errcode='42501'; end if;
  if p_review is not null then perform public.food_fitness_training_review_v1(p_store,p_context,p_review); end if;
 else
  if not exists(select 1 from food_fitness_private.assessments where id=p_context and store_id=p_store and student_user_id=p_student and professional_user_id=auth.uid() and kind=p_kind and released) then raise exception 'Avaliação própria liberada obrigatória.' using errcode='42501'; end if;
 end if;
 select client_id into client from public.food_fitness_students where store_id=p_store and user_id=p_student;
 perform pg_advisory_xact_lock(hashtextextended('fitness-review:'||p_store::text||auth.uid()::text||p_context::text,0));
 select followup_id into target from food_fitness_private.review_followups where store_id=p_store and professional_user_id=auth.uid() and purpose=p_kind and context_type=p_context_type and context_id=p_context;
 if target is null then
  insert into public.food_business_followups(store_id,client_id,title,type,due_at) values(p_store,client,case when p_kind='training' then 'Revisão de treinamento' else 'Revisão de Nutrição' end,p_kind,p_due) returning id into target;
  insert into food_fitness_private.review_followups(followup_id,store_id,student_user_id,professional_user_id,purpose,context_type,context_id) values(target,p_store,p_student,auth.uid(),p_kind,p_context_type,p_context);
 else update public.food_business_followups set due_at=p_due,status='pending',updated_at=now() where id=target and store_id=p_store; end if;
 return jsonb_build_object('id',target,'due_at',p_due);
end; $$;
create function public.food_fitness_review_followups_v1(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not food_fitness_private.is_fitness(p_store) then raise exception 'Conta obrigatória.' using errcode='42501'; end if;
 if not (food_fitness_private.followup_actor(p_store,'training') or food_fitness_private.followup_actor(p_store,'nutrition')) then perform food_fitness_private.require_student_session(p_store); end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'title',case when r.purpose='training' then 'Revisão de treinamento' else 'Revisão de Nutrição' end,'due_at',f.due_at,'status',f.status,'purpose',r.purpose,'student_name',c.name,'professional_name',p.name,'client_id',f.client_id,'can_complete',r.professional_user_id=auth.uid()) order by f.due_at)
 from food_fitness_private.review_followups r join public.food_business_followups f on f.id=r.followup_id and f.store_id=r.store_id
 join public.food_fitness_students st on st.store_id=r.store_id and st.user_id=r.student_user_id and st.client_id=f.client_id
 join public.food_business_clients c on c.store_id=f.store_id and c.id=f.client_id and c.active join public.food_service_professionals p on p.store_id=r.store_id and p.user_id=r.professional_user_id
 where r.store_id=p_store and f.status='pending' and food_fitness_private.followup_consent(p_store,r.student_user_id,r.professional_user_id,r.purpose)
 and (r.student_user_id=auth.uid() or r.professional_user_id=auth.uid() and food_fitness_private.followup_actor(p_store,r.purpose))),'[]'::jsonb);
end; $$;
create function food_fitness_private.guard_review_followup() returns trigger language plpgsql security definer set search_path='' as $$
declare r food_fitness_private.review_followups%rowtype;
begin
 select * into r from food_fitness_private.review_followups where followup_id=old.id;
 if r.followup_id is not null and auth.uid() is not null and (r.professional_user_id<>auth.uid() or not food_fitness_private.followup_actor(r.store_id,r.purpose) or not food_fitness_private.followup_consent(r.store_id,r.student_user_id,auth.uid(),r.purpose)) then raise exception 'Tarefa de revisão pertence ao profissional responsável.' using errcode='42501'; end if;
 if r.followup_id is not null and tg_op='UPDATE' and (new.store_id is distinct from old.store_id or new.client_id is distinct from old.client_id or new.type is distinct from old.type or new.title is distinct from old.title) then raise exception 'Vínculo e finalidade da revisão são preservados.' using errcode='22023'; end if;
 return case when tg_op='DELETE' then old else new end;
end; $$;
revoke all on function food_fitness_private.guard_review_followup() from public,anon,authenticated;
create trigger food_fitness_guard_review_followup before update or delete on public.food_business_followups for each row execute function food_fitness_private.guard_review_followup();
create function public.food_fitness_review_followup_complete_v1(p_store uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from food_fitness_private.review_followups r where r.followup_id=p_id and r.store_id=p_store and r.professional_user_id=auth.uid() and food_fitness_private.followup_actor(p_store,r.purpose) and food_fitness_private.followup_consent(p_store,r.student_user_id,auth.uid(),r.purpose)) then raise exception 'Revisão própria e autorização ativa obrigatórias.' using errcode='42501'; end if;
 update public.food_business_followups set status='done',updated_at=now() where store_id=p_store and id=p_id;
 return jsonb_build_object('id',p_id,'status','done');
end; $$;
revoke all on function public.food_fitness_offer_joint_v1(uuid,uuid,uuid,text),public.food_fitness_joint_tasks_v1(uuid,uuid),public.food_fitness_deliver_order_workout_v1(uuid,uuid,uuid,boolean),public.food_fitness_deliver_order_nutrition_v1(uuid,uuid,uuid,boolean),public.food_fitness_review_followup_save_v1(uuid,uuid,text,text,uuid,timestamptz,text),public.food_fitness_review_followups_v1(uuid),public.food_fitness_review_followup_complete_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.food_fitness_offer_joint_v1(uuid,uuid,uuid,text),public.food_fitness_joint_tasks_v1(uuid,uuid),public.food_fitness_deliver_order_workout_v1(uuid,uuid,uuid,boolean),public.food_fitness_deliver_order_nutrition_v1(uuid,uuid,uuid,boolean),public.food_fitness_review_followup_save_v1(uuid,uuid,text,text,uuid,timestamptz,text),public.food_fitness_review_followups_v1(uuid),public.food_fitness_review_followup_complete_v1(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;

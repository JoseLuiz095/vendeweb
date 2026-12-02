begin;
alter table public.food_print_external_models add column next_review_on date;
create table public.food_print_capacity_days(store_id uuid not null references public.food_stores(id),day date not null,hours numeric(8,2) not null check(hours>=0 and hours<=2400),primary key(store_id,day));
create table public.food_print_capacity_slots(job_id uuid primary key references public.food_print_jobs(id),store_id uuid not null references public.food_stores(id),day date not null,booked_hours numeric(8,2) not null check(booked_hours>0),foreign key(store_id,day) references public.food_print_capacity_days(store_id,day));
create index food_print_capacity_day on public.food_print_capacity_slots(store_id,day);
alter table public.food_print_capacity_days enable row level security;
alter table public.food_print_capacity_slots enable row level security;
revoke all on public.food_print_capacity_days,public.food_print_capacity_slots from public,anon,authenticated;
grant select on public.food_print_capacity_days,public.food_print_capacity_slots to authenticated;
create policy print_capacity_days_read on public.food_print_capacity_days for select to authenticated using(public.food_is_store_admin(store_id));
create policy print_capacity_slots_read on public.food_print_capacity_slots for select to authenticated using(public.food_is_store_admin(store_id));
create function public.food_print_capacity_v1(p_store uuid,p_action text,p_day date,p_hours numeric default null,p_job uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare capacity numeric; used numeric; needed numeric; j public.food_print_jobs%rowtype;
begin
 if auth.uid() is null or not public.food_is_store_admin(p_store) or not food_modules_private.food_modules_enabled(p_store,'custom') or not exists(select 1 from public.food_business_profiles where store_id=p_store and primary_segment='printing3d') then raise exception 'Gestão da oficina 3D obrigatória.' using errcode='42501'; end if;
 if p_day is null then raise exception 'Informe o dia da produção.'; end if;
 -- Serialize assignments and capacity edits for this store/day, before locking a job.
 perform pg_advisory_xact_lock(hashtextextended(p_store::text||p_day::text,182));
 if p_action='set_capacity' then
  select coalesce(sum(booked_hours),0) into used from public.food_print_capacity_slots where store_id=p_store and day=p_day;
  if p_hours is null or p_hours<used or p_hours<0 or p_hours>2400 then raise exception 'As horas precisam cobrir os lotes já previstos e estar entre 0 e 2400.'; end if;
  insert into public.food_print_capacity_days values(p_store,p_day,p_hours) on conflict(store_id,day) do update set hours=excluded.hours;
 elsif p_action in ('schedule','unschedule') then
  select * into strict j from public.food_print_jobs where id=p_job and store_id=p_store for update;
  if j.status not in ('waiting','printing') then raise exception 'O planejamento de um lote finalizado é preservado.'; end if;
  if exists(select 1 from public.food_print_capacity_slots where job_id=p_job and day<>p_day) then raise exception 'Retire o lote do dia anterior antes de reagendar.'; end if;
  if p_action='unschedule' then delete from public.food_print_capacity_slots where job_id=p_job and store_id=p_store and day=p_day;
  else
   select hours into capacity from public.food_print_capacity_days where store_id=p_store and day=p_day for update;
   if not found then raise exception 'Defina as horas disponíveis da oficina neste dia.'; end if;
   needed:=coalesce((j.plan->>'hours')::numeric,0)*case when j.plan->>'time_basis'='piece' then j.quantity else 1 end;
   select coalesce(sum(booked_hours),0) into used from public.food_print_capacity_slots where store_id=p_store and day=p_day and job_id<>p_job;
   if needed<=0 then raise exception 'Revise o tempo previsto no arquivo antes de reservar capacidade.'; end if;
   if used+needed>capacity then raise exception 'O lote não cabe nas horas disponíveis. Escolha outro dia ou revise a previsão.'; end if;
   insert into public.food_print_capacity_slots values(p_job,p_store,p_day,needed) on conflict(job_id) do update set booked_hours=excluded.booked_hours;
  end if;
 elsif p_action<>'get' then raise exception 'Ação de planejamento inválida.'; end if;
 return jsonb_build_object('day',p_day,'hours',(select hours from public.food_print_capacity_days where store_id=p_store and day=p_day),'used_hours',(select coalesce(sum(booked_hours),0) from public.food_print_capacity_slots where store_id=p_store and day=p_day),'slots',coalesce((select jsonb_agg(to_jsonb(s)) from public.food_print_capacity_slots s where s.store_id=p_store and s.day=p_day),'[]'::jsonb));
end $$;
revoke all on function public.food_print_capacity_v1(uuid,text,date,numeric,uuid) from public,anon;
grant execute on function public.food_print_capacity_v1(uuid,text,date,numeric,uuid) to authenticated;
-- A changed plan cannot silently exceed an already committed day.
create function food_modules_private.print_capacity_plan_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare slot public.food_print_capacity_slots%rowtype; needed numeric; used numeric; capacity numeric;
begin
 if row(new.plan,new.quantity) is not distinct from row(old.plan,old.quantity) then return new; end if;
 select * into slot from public.food_print_capacity_slots where job_id=new.id;
 if not found then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.store_id::text||slot.day::text,182));
 needed:=coalesce((new.plan->>'hours')::numeric,0)*case when new.plan->>'time_basis'='piece' then new.quantity else 1 end;
 select hours into capacity from public.food_print_capacity_days where store_id=new.store_id and day=slot.day;
 select coalesce(sum(booked_hours),0) into used from public.food_print_capacity_slots where store_id=new.store_id and day=slot.day and job_id<>new.id;
 if needed<=0 or used+needed>capacity then raise exception 'A alteração não cabe no dia planejado. Retire ou reagende o lote antes de alterar o tempo.'; end if;
 update public.food_print_capacity_slots set booked_hours=needed where job_id=new.id;
 return new;
end $$;
create trigger food_print_capacity_plan_guard before update on public.food_print_jobs for each row execute function food_modules_private.print_capacity_plan_guard();
revoke all on function food_modules_private.print_capacity_plan_guard() from public,anon,authenticated;

alter function public.food_print_external_model_v1(uuid,uuid,jsonb,jsonb) rename to food_print_external_model_before_review;
revoke all on function public.food_print_external_model_before_review(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
create or replace function food_modules_private.print_external_review(p_store uuid,p_product uuid,p_model jsonb,p_draft jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; review_date date;
begin
 -- Retain all established authorization, license, price and publication guards.
 result:=food_modules_private.print_external_model(p_store,p_product,p_model,p_draft);
 review_date:=nullif(p_model->>'next_review_on','')::date;
 update public.food_print_external_models set next_review_on=review_date where product_id=p_product and store_id=p_store;
 return result;
end $$;
revoke all on function food_modules_private.print_external_review(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function food_modules_private.print_external_review(uuid,uuid,jsonb,jsonb) to authenticated;
create function public.food_print_external_model_v1(p_store uuid,p_product uuid,p_model jsonb,p_draft jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select food_modules_private.print_external_review(p_store,p_product,p_model,p_draft)$$;
revoke all on function public.food_print_external_model_v1(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.food_print_external_model_v1(uuid,uuid,jsonb,jsonb) to authenticated;
commit;

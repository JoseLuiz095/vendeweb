-- shared_future: operation-specific tables isolated from existing product orders.
-- Only RPCs may write. No payment provider, automatic messages or production data migration.
begin;
create schema food_beauty_private;
revoke all on schema food_beauty_private from public,anon,authenticated;
grant usage on schema food_beauty_private to anon,authenticated,service_role;

create table food_beauty_private.settings(
 store_id uuid primary key references public.food_stores(id),
 public_enabled boolean not null default false,
 terms text not null default 'O salão confirma a reserva e informa as condições de cancelamento.' check(length(terms) between 5 and 2000),
 lead_minutes integer not null default 60 check(lead_minutes between 0 and 10080),
 hold_minutes integer not null default 120 check(hold_minutes between 15 and 1440)
);
create table food_beauty_private.staff(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id),
 name text not null check(length(trim(name)) between 2 and 120),
 weekdays int[] not null default array[1,2,3,4,5,6] check(cardinality(weekdays) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6]),
 opens time not null default '09:00',closes time not null default '18:00',break_start time,break_end time,
 commission_bps int not null default 0 check(commission_bps between 0 and 10000),
 active boolean not null default true,unique(store_id,id),
 check(opens<closes),check((break_start is null and break_end is null) or (break_start is not null and break_end is not null and opens<=break_start and break_start<break_end and break_end<=closes))
);
create table food_beauty_private.resources(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id),
 name text not null check(length(trim(name)) between 2 and 120),active boolean not null default true,unique(store_id,id)
);
create table food_beauty_private.services(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id),
 name text not null check(length(trim(name)) between 2 and 120),category text not null default 'Serviços' check(length(category) between 1 and 80),
 description text not null default '' check(length(description)<=1000),active boolean not null default true,unique(store_id,id)
);
create table food_beauty_private.variants(
 id uuid primary key default gen_random_uuid(),store_id uuid not null,service_id uuid not null,
 label text not null check(length(trim(label)) between 1 and 100),
 price_cents int not null check(price_cents between 0 and 10000000),
 minutes int not null check(minutes between 5 and 480),buffer_minutes int not null default 0 check(buffer_minutes between 0 and 120),
 resource_id uuid,active boolean not null default true,unique(store_id,id),
 foreign key(store_id,service_id) references food_beauty_private.services(store_id,id),
 foreign key(store_id,resource_id) references food_beauty_private.resources(store_id,id)
);
create table food_beauty_private.staff_services(
 store_id uuid not null,staff_id uuid not null,service_id uuid not null,
 primary key(store_id,staff_id,service_id),
 foreign key(store_id,staff_id) references food_beauty_private.staff(store_id,id),
 foreign key(store_id,service_id) references food_beauty_private.services(store_id,id)
);
create table food_beauty_private.blocks(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id),
 staff_id uuid,resource_id uuid,starts_at timestamptz not null,ends_at timestamptz not null,
 reason text not null default '' check(length(reason)<=200),
 check(ends_at>starts_at and ends_at<=starts_at+interval '60 days'),check(staff_id is null or resource_id is null),
 foreign key(store_id,staff_id) references food_beauty_private.staff(store_id,id),
 foreign key(store_id,resource_id) references food_beauty_private.resources(store_id,id)
);
create table food_beauty_private.rules(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id),
 starts_on date not null,ends_on date not null,service_id uuid,
 mode text not null check(mode in ('none','fixed','percent','full')),amount int not null check(amount between 0 and 10000000),
 priority int not null default 0 check(priority between 0 and 1000),active boolean not null default true,
 check(starts_on<=ends_on),check(mode<>'percent' or amount<=10000),
 foreign key(store_id,service_id) references food_beauty_private.services(store_id,id)
);
create table food_beauty_private.appointments(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id),
 staff_id uuid not null,client_id uuid,
 customer_name text not null check(length(trim(customer_name)) between 2 and 120),phone text not null check(phone='' or phone ~ '^[0-9]{10,13}$'),
 starts_at timestamptz not null,ends_at timestamptz not null,
 total_cents int not null check(total_cents between 0 and 50000000),deposit_cents int not null check(deposit_cents between 0 and total_cents),
 commission_cents int not null check(commission_cents between 0 and total_cents),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 5),
 resource_ids uuid[] not null default '{}',policy text not null,
 status text not null check(status in ('awaiting_deposit','confirmed','arrived','in_service','completed','cancelled','no_show','expired')),
 hold_until timestamptz,notes text not null default '' check(length(notes)<=2000),
 source text not null check(source in ('public','manual')),request_id uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(ends_at>starts_at and ends_at<=starts_at+interval '12 hours'),
 unique(store_id,id),unique(store_id,request_id),
 foreign key(store_id,staff_id) references food_beauty_private.staff(store_id,id),
 foreign key(client_id,store_id) references public.food_business_clients(id,store_id)
);
create index food_beauty_appointments_window on food_beauty_private.appointments(store_id,starts_at,ends_at);
create index food_beauty_appointments_staff on food_beauty_private.appointments(store_id,staff_id,starts_at);
create index food_beauty_appointments_phone on food_beauty_private.appointments(store_id,phone,created_at desc);
create index food_beauty_blocks_window on food_beauty_private.blocks(store_id,starts_at,ends_at);
create table food_beauty_private.receipts(
 id uuid primary key default gen_random_uuid(),store_id uuid not null,appointment_id uuid not null,
 amount_cents int not null check(amount_cents<>0 and abs(amount_cents)<=50000000),
 method text not null check(method in ('pix','card','cash','transfer','credit','other')),
 reference text not null default '' check(length(reference)<=150),request_id uuid not null,
 actor_id uuid not null references auth.users(id),created_at timestamptz not null default now(),
 unique(store_id,request_id),foreign key(store_id,appointment_id) references food_beauty_private.appointments(store_id,id)
);
create index food_beauty_receipts_appointment on food_beauty_private.receipts(store_id,appointment_id);
create table food_beauty_private.payouts(
 id uuid primary key default gen_random_uuid(),store_id uuid not null,appointment_id uuid not null,
 amount_cents int not null check(amount_cents<>0 and abs(amount_cents)<=50000000),
 reference text not null check(length(trim(reference)) between 3 and 150),request_id uuid not null,
 actor_id uuid not null references auth.users(id),created_at timestamptz not null default now(),
 unique(store_id,request_id),foreign key(store_id,appointment_id) references food_beauty_private.appointments(store_id,id)
);
create index food_beauty_payouts_appointment on food_beauty_private.payouts(store_id,appointment_id);
create table food_beauty_private.supplies(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id),
 name text not null check(length(trim(name)) between 2 and 120),unit text not null check(unit in ('g','ml','un')),
 quantity numeric(14,3) not null default 0 check(quantity>=0),minimum numeric(14,3) not null default 0 check(minimum>=0),
 unit_cost_cents numeric(14,4) not null default 0 check(unit_cost_cents>=0),active boolean not null default true,unique(store_id,id)
);
create table food_beauty_private.supply_moves(
 id uuid primary key default gen_random_uuid(),store_id uuid not null,supply_id uuid not null,appointment_id uuid,
 quantity numeric(14,3) not null check(quantity<>0),unit_cost_cents numeric(14,4) not null,reason text not null check(length(trim(reason)) between 2 and 200),
 request_id uuid not null,actor_id uuid not null references auth.users(id),created_at timestamptz not null default now(),
 unique(store_id,request_id),foreign key(store_id,supply_id) references food_beauty_private.supplies(store_id,id),
 foreign key(store_id,appointment_id) references food_beauty_private.appointments(store_id,id)
);
create index food_beauty_supply_moves_appointment on food_beauty_private.supply_moves(store_id,appointment_id);
create table food_beauty_private.leads(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id),
 name text not null check(length(trim(name)) between 2 and 120),phone text not null check(phone ~ '^[0-9]{10,13}$'),
 type text not null check(type in ('waitlist','quote','plan')),description text not null check(length(description) between 2 and 1000),
 status text not null default 'open' check(status in ('open','contacted','closed')),created_at timestamptz not null default now(),
 request_id uuid not null default gen_random_uuid(),unique(store_id,request_id)
);
create table food_beauty_private.audit(
 id bigint generated always as identity primary key,store_id uuid not null references public.food_stores(id),
 actor_id uuid,action text not null,entity_id uuid,created_at timestamptz not null default now()
);
create index food_beauty_audit_store on food_beauty_private.audit(store_id,created_at desc);
create table food_beauty_private.public_attempts(
 store_id uuid not null references public.food_stores(id),fingerprint text not null,window_start timestamptz not null,count int not null,
 primary key(store_id,fingerprint)
);
do $$ declare n text; begin
 for n in select tablename from pg_tables where schemaname='food_beauty_private' loop
  execute format('alter table food_beauty_private.%I enable row level security',n);
  execute format('revoke all on food_beauty_private.%I from public,anon,authenticated',n);
 end loop;
end $$;

-- Existing generic agenda cannot bypass the Beauty availability contract.
create function food_beauty_private.guard_generic_schedule() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.food_business_profiles where store_id=new.store_id and primary_segment='beauty') then raise exception 'Use a agenda de Beleza e Estética para este negócio.';end if;
 return new;
end $$;
create trigger food_beauty_generic_appointment_guard before insert or update on public.food_business_appointments for each row execute function food_beauty_private.guard_generic_schedule();
create trigger food_beauty_generic_service_guard before insert or update on public.food_business_services for each row execute function food_beauty_private.guard_generic_schedule();
create function food_beauty_private.guard_segment_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.primary_segment is distinct from new.primary_segment then
  perform pg_advisory_xact_lock(hashtextextended('food-beauty:'||new.store_id::text,0));
  if new.primary_segment='beauty' and exists(select 1 from public.food_business_appointments where store_id=new.store_id and status in ('scheduled','confirmed') and ends_at>now()) then raise exception 'Conclua ou cancele os horários da agenda anterior antes de mudar para Beleza.';end if;
  if old.primary_segment='beauty' and exists(select 1 from food_beauty_private.appointments where store_id=new.store_id and status in ('confirmed','arrived','in_service','awaiting_deposit') and (status<>'awaiting_deposit' or hold_until>now())) then raise exception 'Conclua ou cancele os atendimentos de Beleza antes de mudar o ramo.';end if;
 end if;
 return new;
end $$;
create trigger food_beauty_segment_guard before update of primary_segment on public.food_business_profiles for each row execute function food_beauty_private.guard_segment_change();
create function food_beauty_private.enabled(s uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.food_business_profiles where store_id=s and primary_segment='beauty')
 and food_business_private.module_enabled(s,'appointments') and food_business_private.module_enabled(s,'clients');
$$;
create function food_beauty_private.manager(s uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select food_beauty_private.enabled(s) and auth.uid() is not null and exists(
 select 1 from public.food_store_users where store_id=s and user_id=auth.uid() and active and role in ('owner','admin','manager') and not must_change_password);
$$;
create function food_beauty_private.public_enabled(s uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select food_beauty_private.enabled(s) and exists(select 1 from food_beauty_private.settings where store_id=s and public_enabled);
$$;
create function food_beauty_private.lock_store(s uuid) returns void language sql set search_path='' as $$
 select pg_advisory_xact_lock(hashtextextended('food-beauty:'||s::text,0));
$$;
create function food_beauty_private.expire(s uuid) returns void language sql set search_path='' as $$
 update food_beauty_private.appointments set status='expired',updated_at=now() where store_id=s and status='awaiting_deposit' and hold_until<=now();
$$;
create function food_beauty_private.price(s uuid,ids uuid[],day date,provider_uuid uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare v record; r record; total int:=0; duration int:=0; signal int:=0; amount int; parts jsonb:='[]'; resources uuid[]:='{}'; commission int;
begin
 if coalesce(cardinality(ids),0) not between 1 and 5 or cardinality(ids)<>(select count(distinct x) from unnest(ids) x) then raise exception 'Escolha entre 1 e 5 variações diferentes.'; end if;
 if (select count(distinct service_id) from food_beauty_private.variants where store_id=s and id=any(ids))<>cardinality(ids) then raise exception 'Escolha uma variação por serviço.';end if;
 select commission_bps into commission from food_beauty_private.staff where store_id=s and id=provider_uuid and active;
 if not found then raise exception 'Profissional indisponível.'; end if;
 for v in select vv.*,sv.name from unnest(ids) with ordinality as chosen(id,ord)
 join food_beauty_private.variants vv on vv.id=chosen.id and vv.store_id=s and vv.active
 join food_beauty_private.services sv on sv.store_id=s and sv.id=vv.service_id and sv.active
 join food_beauty_private.staff_services ss on ss.store_id=s and ss.staff_id=provider_uuid and ss.service_id=vv.service_id
 where vv.resource_id is null or exists(select 1 from food_beauty_private.resources rr where rr.store_id=s and rr.id=vv.resource_id and rr.active)
 order by chosen.ord loop
  total:=total+v.price_cents;duration:=duration+v.minutes+v.buffer_minutes;
  select * into r from food_beauty_private.rules b where b.store_id=s and b.active and day between b.starts_on and b.ends_on and (b.service_id is null or b.service_id=v.service_id)
  order by (b.service_id is not null) desc,b.priority desc,b.starts_on desc,b.id limit 1;
  amount:=case when not found then 0 when r.mode='full' then v.price_cents when r.mode='fixed' then least(r.amount,v.price_cents) when r.mode='percent' then round(v.price_cents*r.amount::numeric/10000)::int else 0 end;
  signal:=signal+amount;
  parts:=parts||jsonb_build_array(jsonb_build_object('variant_id',v.id,'service_id',v.service_id,'name',v.name,'label',v.label,'price_cents',v.price_cents,'minutes',v.minutes,'buffer_minutes',v.buffer_minutes,'deposit_cents',amount));
  if v.resource_id is not null and not v.resource_id=any(resources) then resources:=array_append(resources,v.resource_id);end if;
 end loop;
 if jsonb_array_length(parts)<>cardinality(ids) or duration>720 then raise exception 'Serviço não disponível para este profissional ou duração excedida.';end if;
 return jsonb_build_object('total_cents',total,'deposit_cents',signal,'minutes',duration,'commission_cents',round(total*commission::numeric/10000),'items',parts,'resources',to_jsonb(resources));
end $$;
create function food_beauty_private.free(s uuid,provider_uuid uuid,start_at timestamptz,finish_at timestamptz,resources uuid[],except_id uuid default null) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from food_beauty_private.staff st where st.store_id=s and st.id=provider_uuid and st.active
 and extract(dow from start_at at time zone 'America/Sao_Paulo')::int=any(st.weekdays)
 and (start_at at time zone 'America/Sao_Paulo')::date=(finish_at at time zone 'America/Sao_Paulo')::date
 and (start_at at time zone 'America/Sao_Paulo')::time>=st.opens and (finish_at at time zone 'America/Sao_Paulo')::time<=st.closes
 and (st.break_start is null or not ((start_at at time zone 'America/Sao_Paulo')::time<st.break_end and (finish_at at time zone 'America/Sao_Paulo')::time>st.break_start)))
 and not exists(select 1 from food_beauty_private.blocks b where b.store_id=s and ((b.staff_id is null and b.resource_id is null) or b.staff_id=provider_uuid or b.resource_id=any(resources)) and b.starts_at<finish_at and b.ends_at>start_at)
 and not exists(select 1 from food_beauty_private.appointments a where a.store_id=s and a.id is distinct from except_id and (a.staff_id=provider_uuid or a.resource_ids&&resources) and a.status in ('confirmed','arrived','in_service','completed','awaiting_deposit')
 and (a.status<>'awaiting_deposit' or a.hold_until>now()) and a.starts_at<finish_at and a.ends_at>start_at);
$$;
create function food_beauty_private.catalog(s uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not food_beauty_private.public_enabled(s) then return jsonb_build_object('enabled',false);end if;
 return jsonb_build_object('enabled',true,'terms',(select terms from food_beauty_private.settings where store_id=s),
 'services',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'category',t.category,'description',t.description,'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'price_cents',v.price_cents,'minutes',v.minutes) order by v.price_cents,v.id) from food_beauty_private.variants v where v.store_id=s and v.service_id=t.id and v.active and (v.resource_id is null or exists(select 1 from food_beauty_private.resources r where r.store_id=s and r.id=v.resource_id and r.active))),'[]')) order by t.category,t.name) from (select * from food_beauty_private.services where store_id=s and active order by id limit 200) t),'[]'),
 'staff',coalesce((select jsonb_agg(jsonb_build_object('id',st.id,'name',st.name,'service_ids',coalesce((select jsonb_agg(service_id) from food_beauty_private.staff_services where store_id=s and staff_id=st.id),'[]')) order by st.name) from (select * from food_beauty_private.staff where store_id=s and active limit 100) st),'[]'));
end $$;
create function food_beauty_private.slots(s uuid,ids uuid[],provider_uuid uuid,day date,admin_mode boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare cost jsonb; st record; starts timestamptz; finish timestamptz; resources uuid[]; slots jsonb:='[]'; lead int;
begin
 if admin_mode then if not food_beauty_private.manager(s) then raise exception 'Sem acesso.' using errcode='42501';end if;
 elsif not food_beauty_private.public_enabled(s) then raise exception 'Agenda indisponível.';end if;
 if day<(now() at time zone 'America/Sao_Paulo')::date or day>(now() at time zone 'America/Sao_Paulo')::date+90 then raise exception 'Escolha uma data nos próximos 90 dias.';end if;
 cost:=food_beauty_private.price(s,ids,day,provider_uuid);select coalesce(array_agg(value::uuid),'{}') into resources from jsonb_array_elements_text(cost->'resources');
 select * into st from food_beauty_private.staff where store_id=s and id=provider_uuid;
 select coalesce((select lead_minutes from food_beauty_private.settings where store_id=s),60) into lead;
 for starts in select generate_series((day+st.opens) at time zone 'America/Sao_Paulo',(day+st.closes) at time zone 'America/Sao_Paulo',interval '15 minutes') loop
  finish:=starts+make_interval(mins=>(cost->>'minutes')::int);
  if starts>=now()+make_interval(mins=>case when admin_mode then 0 else lead end) and food_beauty_private.free(s,provider_uuid,starts,finish,resources) then slots:=slots||jsonb_build_array(starts);end if;
 end loop;
 return jsonb_build_object('slots',slots,'total_cents',cost->'total_cents','deposit_cents',cost->'deposit_cents','minutes',cost->'minutes');
end $$;
create function food_beauty_private.create_booking(s uuid,p jsonb,public_mode boolean) returns jsonb
language plpgsql set search_path='' as $$
declare ids uuid[]; resources uuid[]; provider_uuid uuid; starts timestamptz; finish timestamptz; cost jsonb; setting record; a food_beauty_private.appointments%rowtype;
 req uuid; customer_name_text text; customer_phone text; client uuid; booking_state text; day date; request_fingerprint text; attempts int;
begin
 perform food_beauty_private.lock_store(s);perform food_beauty_private.expire(s);
 if public_mode and not food_beauty_private.public_enabled(s) then raise exception 'Agenda indisponível.';end if;
 select * into setting from food_beauty_private.settings where store_id=s;
 req:=(p->>'request_id')::uuid; if req is null then raise exception 'Identificador obrigatório.';end if;
 customer_name_text:=trim(coalesce(p->>'customer_name',''));customer_phone:=regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g');
 if length(customer_name_text) not between 2 and 120 or (public_mode and customer_phone !~ '^[0-9]{10,13}$') or (customer_phone<>'' and customer_phone !~ '^[0-9]{10,13}$') then raise exception 'Informe nome e telefone válidos.';end if;
 select * into a from food_beauty_private.appointments where store_id=s and request_id=req;
 if found then
  if a.customer_name<>customer_name_text or a.phone<>customer_phone or a.source<>(case when public_mode then 'public' else 'manual' end) then raise exception 'Solicitação inválida.'; end if;
  return jsonb_build_object('id',a.id,'status',a.status,'total_cents',a.total_cents,'deposit_cents',a.deposit_cents,'hold_until',a.hold_until);
 end if;
 if public_mode then
  request_fingerprint:=p->>'fingerprint';
  if request_fingerprint is null or request_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'Verificação inválida.';end if;
  delete from food_beauty_private.public_attempts where store_id=s and window_start<now()-interval '1 day';
  insert into food_beauty_private.public_attempts(store_id,fingerprint,window_start,count) values(s,request_fingerprint,now(),1)
   on conflict(store_id,fingerprint) do update set count=case when food_beauty_private.public_attempts.window_start<now()-interval '15 minutes' then 1 else food_beauty_private.public_attempts.count+1 end,
   window_start=case when food_beauty_private.public_attempts.window_start<now()-interval '15 minutes' then now() else food_beauty_private.public_attempts.window_start end returning count into attempts;
  if attempts>5 or (select count(*) from food_beauty_private.appointments where store_id=s and appointments.phone=customer_phone and source='public' and created_at>now()-interval '1 hour')>=3 then raise exception 'Aguarde antes de solicitar novos horários.';end if;
 end if;
 provider_uuid:=(p->>'staff_id')::uuid;starts:=(p->>'starts_at')::timestamptz;day:=(starts at time zone 'America/Sao_Paulo')::date;
 if starts is null or starts<now()+make_interval(mins=>case when public_mode then coalesce(setting.lead_minutes,60) else 0 end) or day>(now() at time zone 'America/Sao_Paulo')::date+90 then raise exception 'Horário inválido.';end if;
 select array_agg(value::uuid) into ids from jsonb_array_elements_text(p->'variant_ids');
 cost:=food_beauty_private.price(s,ids,day,provider_uuid);
 if (p->>'expected_total_cents')::int is distinct from (cost->>'total_cents')::int or (p->>'expected_deposit_cents')::int is distinct from (cost->>'deposit_cents')::int or (p->>'expected_minutes')::int is distinct from (cost->>'minutes')::int then raise exception 'Valor ou duração mudou. Consulte novamente.';end if;
 select coalesce(array_agg(value::uuid),'{}') into resources from jsonb_array_elements_text(cost->'resources');
 finish:=starts+make_interval(mins=>(cost->>'minutes')::int);
 if not food_beauty_private.free(s,provider_uuid,starts,finish,resources) then raise exception 'Horário ocupado. Escolha outro.';end if;
 if public_mode and p->>'accepted_terms' is distinct from coalesce(setting.terms,'') then raise exception 'A política mudou. Atualize e confirme as condições.';end if;
 if not public_mode and nullif(p->>'client_id','') is not null then
  select id into client from public.food_business_clients where store_id=s and id=(p->>'client_id')::uuid and active;
  if client is null then raise exception 'Cliente inválido.';end if;
 end if;
 if client is null and customer_phone<>'' then select id into client from public.food_business_clients c where c.store_id=s and c.active and c.phone=customer_phone and lower(c.name)=lower(customer_name_text) order by c.created_at limit 1;end if;
 if client is null then insert into public.food_business_clients(store_id,name,phone) values(s,customer_name_text,customer_phone) returning id into client;end if;
 booking_state:=case when (cost->>'deposit_cents')::int>0 then 'awaiting_deposit' else 'confirmed' end;
 insert into food_beauty_private.appointments(store_id,staff_id,client_id,customer_name,phone,starts_at,ends_at,total_cents,deposit_cents,commission_cents,items,resource_ids,policy,status,hold_until,source,request_id)
 values(s,provider_uuid,client,customer_name_text,customer_phone,starts,finish,(cost->>'total_cents')::int,(cost->>'deposit_cents')::int,(cost->>'commission_cents')::int,cost->'items',resources,coalesce(setting.terms,'Condições combinadas no salão.'),booking_state,
 case when booking_state='awaiting_deposit' then least(starts,now()+make_interval(mins=>coalesce(setting.hold_minutes,120))) end,case when public_mode then 'public' else 'manual' end,req) returning * into a;
 insert into food_beauty_private.audit(store_id,actor_id,action,entity_id) values(s,auth.uid(),'booking.create',a.id);
 return jsonb_build_object('id',a.id,'status',a.status,'total_cents',a.total_cents,'deposit_cents',a.deposit_cents,'hold_until',a.hold_until);
end $$;
create function food_beauty_private.snapshot(s uuid,day date) returns jsonb language plpgsql set search_path='' as $$
begin
 return jsonb_build_object('settings',coalesce((select to_jsonb(x)-'store_id' from food_beauty_private.settings x where store_id=s),'{"public_enabled":false,"lead_minutes":60,"hold_minutes":120,"terms":"O salão confirma a reserva e informa as condições de cancelamento."}'::jsonb),
 'staff',coalesce((select jsonb_agg(to_jsonb(t)-'store_id'||jsonb_build_object('service_ids',coalesce((select jsonb_agg(service_id) from food_beauty_private.staff_services where store_id=s and staff_id=t.id),'[]'))) from (select * from food_beauty_private.staff where store_id=s order by active desc,name limit 100) t),'[]'),
 'services',coalesce((select jsonb_agg(to_jsonb(t)-'store_id') from (select * from food_beauty_private.services where store_id=s order by active desc,name limit 200) t),'[]'),
 'variants',coalesce((select jsonb_agg(to_jsonb(t)-'store_id') from (select * from food_beauty_private.variants where store_id=s order by active desc,label limit 1000) t),'[]'),
 'resources',coalesce((select jsonb_agg(to_jsonb(t)-'store_id') from (select * from food_beauty_private.resources where store_id=s order by active desc,name limit 100) t),'[]'),
 'rules',coalesce((select jsonb_agg(to_jsonb(t)-'store_id') from (select * from food_beauty_private.rules where store_id=s order by active desc,starts_on desc limit 200) t),'[]'),
 'blocks',coalesce((select jsonb_agg(to_jsonb(t)-'store_id') from (select * from food_beauty_private.blocks where store_id=s and ends_at>(day-1)::timestamp at time zone 'America/Sao_Paulo' and starts_at<(day+31)::timestamp at time zone 'America/Sao_Paulo' order by starts_at limit 500) t),'[]'),
 'appointments',coalesce((select jsonb_agg(to_jsonb(t)-'store_id'-'request_id'||jsonb_build_object('paid_cents',coalesce((select sum(amount_cents) from food_beauty_private.receipts where store_id=s and appointment_id=t.id),0),'commission_paid_cents',coalesce((select sum(amount_cents) from food_beauty_private.payouts where store_id=s and appointment_id=t.id),0),'commission_due_cents',case when t.status='completed' and t.total_cents>0 then round(t.commission_cents*coalesce((select sum(amount_cents) from food_beauty_private.receipts where store_id=s and appointment_id=t.id),0)::numeric/t.total_cents) else 0 end,'materials_cost_cents',coalesce((select round(-sum(quantity*unit_cost_cents)) from food_beauty_private.supply_moves where store_id=s and appointment_id=t.id),0))) from (select * from food_beauty_private.appointments where store_id=s and starts_at>=day::timestamp at time zone 'America/Sao_Paulo' and starts_at<(day+1)::timestamp at time zone 'America/Sao_Paulo' order by starts_at limit 400) t),'[]'),
 'clients',coalesce((select jsonb_agg(to_jsonb(t)) from (select id,name,phone,email from public.food_business_clients where store_id=s and active order by name limit 500) t),'[]'),
 'supplies',coalesce((select jsonb_agg(to_jsonb(t)-'store_id') from (select * from food_beauty_private.supplies where store_id=s order by active desc,name limit 200) t),'[]'),
 'leads',coalesce((select jsonb_agg(to_jsonb(t)-'store_id') from (select * from food_beauty_private.leads where store_id=s order by created_at desc limit 200) t),'[]'),
 'receipts',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select r.id,r.appointment_id,r.amount_cents,r.method,r.reference,r.created_at,a.customer_name,a.starts_at from food_beauty_private.receipts r join food_beauty_private.appointments a on a.store_id=r.store_id and a.id=r.appointment_id where r.store_id=s and r.created_at>=day::timestamp at time zone 'America/Sao_Paulo' and r.created_at<(day+1)::timestamp at time zone 'America/Sao_Paulo' order by r.created_at desc limit 500) t),'[]'),
 'payout_today',coalesce((select sum(amount_cents) from food_beauty_private.payouts where store_id=s and created_at>=day::timestamp at time zone 'America/Sao_Paulo' and created_at<(day+1)::timestamp at time zone 'America/Sao_Paulo'),0),
 'cash_today',coalesce((select sum(amount_cents) from food_beauty_private.receipts where store_id=s and created_at>=day::timestamp at time zone 'America/Sao_Paulo' and created_at<(day+1)::timestamp at time zone 'America/Sao_Paulo'),0));
end $$;
create function food_beauty_private.admin(s uuid,action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare obj uuid; st uuid; service uuid; resource uuid; ids uuid[]; a food_beauty_private.appointments%rowtype; rule food_beauty_private.rules%rowtype;
 req uuid; qty numeric; cost numeric; amount int; net bigint; payout_net bigint; payout_due bigint; next_state text; start_at timestamptz; finish_at timestamptz; day date; existing uuid;
begin
 if not food_beauty_private.manager(s) then raise exception 'Acesso restrito à operação de beleza.' using errcode='42501';end if;
 if action='slots' then select array_agg(value::uuid) into ids from jsonb_array_elements_text(p->'variant_ids'); return food_beauty_private.slots(s,ids,(p->>'staff_id')::uuid,(p->>'day')::date,true);end if;
 perform food_beauty_private.lock_store(s);perform food_beauty_private.expire(s);
 if action='snapshot' then return food_beauty_private.snapshot(s,coalesce((p->>'day')::date,(now() at time zone 'America/Sao_Paulo')::date));end if;
 if action='booking.create' then return food_beauty_private.create_booking(s,p,false);end if;
 if action='client.history' then return coalesce((select jsonb_agg(to_jsonb(t) order by t.starts_at desc) from (select id,starts_at,items,status,total_cents from food_beauty_private.appointments where store_id=s and client_id=(p->>'id')::uuid order by starts_at desc limit 50) t),'[]');end if;
 obj:=nullif(p->>'id','')::uuid;
 if action='settings.save' then
  if coalesce((p->>'public_enabled')::boolean,false) and not exists(select 1 from food_beauty_private.staff_services ss join food_beauty_private.staff st on st.id=ss.staff_id and st.store_id=s and st.active join food_beauty_private.services sv on sv.id=ss.service_id and sv.store_id=s and sv.active join food_beauty_private.variants v on v.store_id=s and v.service_id=sv.id and v.active where ss.store_id=s) then raise exception 'Cadastre serviço, variação e profissional antes de publicar a agenda.';end if;
  insert into food_beauty_private.settings values(s,(p->>'public_enabled')::boolean,trim(p->>'terms'),(p->>'lead_minutes')::int,(p->>'hold_minutes')::int)
  on conflict(store_id) do update set public_enabled=excluded.public_enabled,terms=excluded.terms,lead_minutes=excluded.lead_minutes,hold_minutes=excluded.hold_minutes;
 elsif action='staff.save' then
  if obj is not null and not exists(select 1 from food_beauty_private.staff where store_id=s and id=obj) then raise exception 'Profissional inválido.';end if;
  obj:=coalesce(obj,gen_random_uuid());
  insert into food_beauty_private.staff(id,store_id,name,weekdays,opens,closes,break_start,break_end,commission_bps,active)
  values(obj,s,trim(p->>'name'),array(select value::int from jsonb_array_elements_text(p->'weekdays')),(p->>'opens')::time,(p->>'closes')::time,nullif(p->>'break_start','')::time,nullif(p->>'break_end','')::time,(p->>'commission_bps')::int,coalesce((p->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,weekdays=excluded.weekdays,opens=excluded.opens,closes=excluded.closes,break_start=excluded.break_start,break_end=excluded.break_end,commission_bps=excluded.commission_bps,active=excluded.active;
  delete from food_beauty_private.staff_services where store_id=s and staff_id=obj;
  insert into food_beauty_private.staff_services(store_id,staff_id,service_id) select s,obj,value::uuid from jsonb_array_elements_text(p->'service_ids');
 elsif action='service.save' then
  if obj is not null and not exists(select 1 from food_beauty_private.services where store_id=s and id=obj) then raise exception 'Serviço inválido.';end if;
  obj:=coalesce(obj,gen_random_uuid());
  insert into food_beauty_private.services(id,store_id,name,category,description,active) values(obj,s,trim(p->>'name'),trim(p->>'category'),coalesce(trim(p->>'description'),''),coalesce((p->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,category=excluded.category,description=excluded.description,active=excluded.active;
 elsif action='variant.save' then
  if obj is not null and not exists(select 1 from food_beauty_private.variants where store_id=s and id=obj) then raise exception 'Variação inválida.';end if;
  obj:=coalesce(obj,gen_random_uuid());
  insert into food_beauty_private.variants(id,store_id,service_id,label,price_cents,minutes,buffer_minutes,resource_id,active)
  values(obj,s,(p->>'service_id')::uuid,trim(p->>'label'),(p->>'price_cents')::int,(p->>'minutes')::int,coalesce((p->>'buffer_minutes')::int,0),nullif(p->>'resource_id','')::uuid,coalesce((p->>'active')::boolean,true))
  on conflict(id) do update set service_id=excluded.service_id,label=excluded.label,price_cents=excluded.price_cents,minutes=excluded.minutes,buffer_minutes=excluded.buffer_minutes,resource_id=excluded.resource_id,active=excluded.active;
 elsif action='resource.save' then
  if obj is not null and not exists(select 1 from food_beauty_private.resources where store_id=s and id=obj) then raise exception 'Recurso inválido.';end if;
  obj:=coalesce(obj,gen_random_uuid());
  insert into food_beauty_private.resources(id,store_id,name,active) values(obj,s,trim(p->>'name'),coalesce((p->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,active=excluded.active;
 elsif action='rule.save' then
  if obj is not null and not exists(select 1 from food_beauty_private.rules where store_id=s and id=obj) then raise exception 'Regra inválida.';end if;
  obj:=coalesce(obj,gen_random_uuid());service:=nullif(p->>'service_id','')::uuid;
  if coalesce((p->>'active')::boolean,true) and exists(select 1 from food_beauty_private.rules b where b.store_id=s and b.id<>obj and b.active and b.service_id is not distinct from service and b.priority=coalesce((p->>'priority')::int,0) and b.starts_on<=(p->>'ends_on')::date and b.ends_on>=(p->>'starts_on')::date) then raise exception 'Já existe uma regra de mesma prioridade no período.';end if;
  insert into food_beauty_private.rules(id,store_id,starts_on,ends_on,service_id,mode,amount,priority,active)
  values(obj,s,(p->>'starts_on')::date,(p->>'ends_on')::date,service,p->>'mode',(p->>'amount')::int,coalesce((p->>'priority')::int,0),coalesce((p->>'active')::boolean,true))
  on conflict(id) do update set starts_on=excluded.starts_on,ends_on=excluded.ends_on,service_id=excluded.service_id,mode=excluded.mode,amount=excluded.amount,priority=excluded.priority,active=excluded.active;
 elsif action='block.create' then
  st:=nullif(p->>'staff_id','')::uuid;resource:=nullif(p->>'resource_id','')::uuid;
  start_at:=(p->>'starts_at')::timestamptz;finish_at:=(p->>'ends_at')::timestamptz;
  if exists(select 1 from food_beauty_private.appointments x where x.store_id=s and x.status in ('confirmed','arrived','in_service','awaiting_deposit') and x.starts_at<finish_at and x.ends_at>start_at and ((st is null and resource is null) or x.staff_id=st or resource=any(x.resource_ids))) then raise exception 'Há atendimentos no intervalo. Reagende-os antes de bloquear.';end if;
  insert into food_beauty_private.blocks(store_id,staff_id,resource_id,starts_at,ends_at,reason) values(s,st,resource,start_at,finish_at,coalesce(p->>'reason','')) returning id into obj;
 elsif action='block.remove' then delete from food_beauty_private.blocks where store_id=s and id=obj;if not found then raise exception 'Bloqueio não encontrado.';end if;
 elsif action='booking.status' or action='booking.notes' or action='booking.reschedule' or action='receipt.add' or action='receipt.late' then
  select * into a from food_beauty_private.appointments where store_id=s and id=obj for update;
  if not found then raise exception 'Atendimento não encontrado.';end if;
  select coalesce(sum(amount_cents),0) into net from food_beauty_private.receipts where store_id=s and appointment_id=obj;
  if action='booking.status' then
   next_state:=p->>'status';
   if not ((a.status='awaiting_deposit' and next_state in ('confirmed','cancelled') and (next_state<>'confirmed' or net>=a.deposit_cents)) or
    (a.status='confirmed' and next_state in ('arrived','cancelled','no_show')) or (a.status='arrived' and next_state in ('in_service','cancelled')) or (a.status='in_service' and next_state='completed')) then raise exception 'Mudança de situação não permitida.';end if;
   update food_beauty_private.appointments set status=next_state,updated_at=now() where id=obj and store_id=s;
  elsif action='booking.notes' then update food_beauty_private.appointments set notes=coalesce(p->>'notes',''),updated_at=now() where id=obj and store_id=s;
  elsif action='booking.reschedule' then
   if a.status not in ('confirmed','awaiting_deposit') then raise exception 'Atendimento não pode ser remarcado.';end if;
   start_at:=(p->>'starts_at')::timestamptz;finish_at:=start_at+(a.ends_at-a.starts_at);
   if start_at<now() or start_at>now()+interval '90 days' or not food_beauty_private.free(s,a.staff_id,start_at,finish_at,a.resource_ids,obj) then raise exception 'Horário indisponível.';end if;
   day:=(start_at at time zone 'America/Sao_Paulo')::date;
   if day<>(a.starts_at at time zone 'America/Sao_Paulo')::date and coalesce((p->>'policy_accepted')::boolean,false)=false then raise exception 'Confirme com o cliente que o sinal e a política originais serão mantidos.';end if;
   update food_beauty_private.appointments set starts_at=start_at,ends_at=finish_at,hold_until=case when a.status='awaiting_deposit' then least(a.hold_until,start_at) else null end,updated_at=now() where id=obj and store_id=s;
  else
   req:=(p->>'request_id')::uuid;amount:=(p->>'amount_cents')::int;
   select id into existing from food_beauty_private.receipts where store_id=s and request_id=req;
   if existing is not null then if not exists(select 1 from food_beauty_private.receipts where store_id=s and id=existing and appointment_id=obj and amount_cents=amount and method=p->>'method' and reference=trim(p->>'reference')) then raise exception 'Tentativa repetida com dados diferentes.';end if;return jsonb_build_object('id',existing,'existing',true);end if;
   if amount is null or amount=0 or net+amount<0 or net+amount>a.total_cents or (amount>0 and a.status in ('cancelled','expired','no_show') and action<>'receipt.late') or (action='receipt.late' and (amount<0 or a.status not in ('cancelled','expired','no_show'))) or length(trim(coalesce(p->>'reference','')))<3 then raise exception 'Confira o valor e a referência do recebimento/estorno.';end if;
   if amount<0 and net+amount<a.deposit_cents and a.status in ('confirmed','arrived','in_service') then raise exception 'Cancele ou ajuste o atendimento antes de devolver o sinal.';end if;
   insert into food_beauty_private.receipts(store_id,appointment_id,amount_cents,method,reference,request_id,actor_id) values(s,obj,amount,p->>'method',trim(p->>'reference'),req,auth.uid());
   if a.status='awaiting_deposit' and net+amount>=a.deposit_cents then update food_beauty_private.appointments set status='confirmed',hold_until=null,updated_at=now() where store_id=s and id=obj;end if;
  end if;
 elsif action='commission.add' then
  select * into a from food_beauty_private.appointments where store_id=s and id=obj for update;
  if not found or a.status<>'completed' then raise exception 'Conclua o atendimento antes de registrar um repasse.';end if;
  req:=(p->>'request_id')::uuid;amount:=(p->>'amount_cents')::int;
  select id into existing from food_beauty_private.payouts where store_id=s and request_id=req;
  if existing is not null then if not exists(select 1 from food_beauty_private.payouts where store_id=s and id=existing and appointment_id=obj and amount_cents=amount and reference=trim(p->>'reference')) then raise exception 'Tentativa repetida com dados diferentes.';end if;return jsonb_build_object('id',existing,'existing',true);end if;
  select coalesce(sum(amount_cents),0) into net from food_beauty_private.receipts where store_id=s and appointment_id=obj;
  select coalesce(sum(amount_cents),0) into payout_net from food_beauty_private.payouts where store_id=s and appointment_id=obj;
  payout_due:=case when a.total_cents>0 then round(a.commission_cents*net::numeric/a.total_cents)::bigint else 0 end;
  if amount is null or amount=0 or payout_net+amount<0 or (amount>0 and payout_net+amount>payout_due) then raise exception 'Repasse excede a comissão recebida ou devolução inválida.';end if;
  insert into food_beauty_private.payouts(store_id,appointment_id,amount_cents,reference,request_id,actor_id) values(s,obj,amount,trim(p->>'reference'),req,auth.uid());
 elsif action='supply.save' then
  if obj is not null and not exists(select 1 from food_beauty_private.supplies where store_id=s and id=obj) then raise exception 'Insumo inválido.';end if;
  obj:=coalesce(obj,gen_random_uuid());
  insert into food_beauty_private.supplies(id,store_id,name,unit,minimum,unit_cost_cents,active)
  values(obj,s,trim(p->>'name'),p->>'unit',(p->>'minimum')::numeric,(p->>'unit_cost_cents')::numeric,coalesce((p->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,minimum=excluded.minimum,unit_cost_cents=excluded.unit_cost_cents,active=excluded.active;
 elsif action='supply.move' then
  req:=(p->>'request_id')::uuid;qty:=(p->>'quantity')::numeric;
  select id into existing from food_beauty_private.supply_moves where store_id=s and request_id=req;
  if existing is not null then if not exists(select 1 from food_beauty_private.supply_moves where store_id=s and id=existing and supply_id=obj and quantity=qty and appointment_id is not distinct from nullif(p->>'appointment_id','')::uuid and reason=trim(p->>'reason')) then raise exception 'Tentativa repetida com dados diferentes.';end if;return jsonb_build_object('id',existing,'existing',true);end if;
  select unit_cost_cents into cost from food_beauty_private.supplies where store_id=s and id=obj and active for update;
  if not found or qty is null or qty=0 then raise exception 'Insumo ou quantidade inválidos.';end if;
  if nullif(p->>'appointment_id','') is not null then
   if not exists(select 1 from food_beauty_private.appointments where store_id=s and id=(p->>'appointment_id')::uuid) then raise exception 'Atendimento inválido.';end if;
   if qty>0 and qty>(select coalesce(-sum(quantity),0) from food_beauty_private.supply_moves where store_id=s and supply_id=obj and appointment_id=(p->>'appointment_id')::uuid) then raise exception 'Devolução excede o consumo registrado.';end if;
   if qty<0 and not exists(select 1 from food_beauty_private.appointments where store_id=s and id=(p->>'appointment_id')::uuid and status in ('confirmed','arrived','in_service','completed')) then raise exception 'Atendimento não está apto para consumo.';end if;
  end if;
  update food_beauty_private.supplies set quantity=quantity+qty where store_id=s and id=obj and quantity+qty>=0;
  if not found then raise exception 'Estoque insuficiente.';end if;
  insert into food_beauty_private.supply_moves(store_id,supply_id,appointment_id,quantity,unit_cost_cents,reason,request_id,actor_id) values(s,obj,nullif(p->>'appointment_id','')::uuid,qty,cost,trim(p->>'reason'),req,auth.uid());
 elsif action='client.save' then
  if obj is not null and not exists(select 1 from public.food_business_clients where store_id=s and id=obj) then raise exception 'Cliente inválido.';end if;
  obj:=coalesce(obj,gen_random_uuid());insert into public.food_business_clients(id,store_id,name,phone,email) values(obj,s,trim(p->>'name'),regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g'),coalesce(p->>'email',''))
  on conflict(id) do update set name=excluded.name,phone=excluded.phone,email=excluded.email,updated_at=now();
 elsif action='lead.create' then
  insert into food_beauty_private.leads(store_id,name,phone,type,description) values(s,trim(p->>'name'),regexp_replace(p->>'phone','[^0-9]','','g'),p->>'type',trim(p->>'description')) returning id into obj;
 elsif action='lead.status' then update food_beauty_private.leads set status=p->>'status' where store_id=s and id=obj;if not found then raise exception 'Solicitação não encontrada.';end if;
 else raise exception 'Operação inválida.' using errcode='22023';
 end if;
 insert into food_beauty_private.audit(store_id,actor_id,action,entity_id) values(s,auth.uid(),action,obj);
 return jsonb_build_object('id',obj,'ok',true);
end $$;
create function food_beauty_private.public_lead(s uuid,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare lead_id uuid; req uuid; phone_digits text; fp text; attempts int;
begin
 if not food_beauty_private.public_enabled(s) then raise exception 'Agenda indisponível.';end if;
 if coalesce((p->>'contact_allowed')::boolean,false)=false then raise exception 'Autorize o contato sobre esta solicitação.';end if;
 req:=(p->>'request_id')::uuid;phone_digits:=regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g');fp:=p->>'fingerprint';
 if req is null or fp is null or fp !~ '^[a-f0-9]{64}$' or phone_digits !~ '^[0-9]{10,13}$' then raise exception 'Solicitação inválida.';end if;
 perform food_beauty_private.lock_store(s);
 select id into lead_id from food_beauty_private.leads where store_id=s and request_id=req and phone=phone_digits;
 if found then return jsonb_build_object('id',lead_id,'status','received');end if;
 delete from food_beauty_private.public_attempts where store_id=s and window_start<now()-interval '1 day';
 insert into food_beauty_private.public_attempts(store_id,fingerprint,window_start,count) values(s,fp,now(),1)
 on conflict(store_id,fingerprint) do update set count=case when food_beauty_private.public_attempts.window_start<now()-interval '15 minutes' then 1 else food_beauty_private.public_attempts.count+1 end,window_start=case when food_beauty_private.public_attempts.window_start<now()-interval '15 minutes' then now() else food_beauty_private.public_attempts.window_start end returning count into attempts;
 if attempts>5 or (select count(*) from food_beauty_private.leads where store_id=s and phone=phone_digits and created_at>now()-interval '1 hour')>=3 then raise exception 'Aguarde antes de enviar novas solicitações.';end if;
 insert into food_beauty_private.leads(store_id,name,phone,type,description,request_id) values(s,trim(p->>'name'),phone_digits,p->>'type',trim(p->>'description'),req) returning id into lead_id;
 insert into food_beauty_private.audit(store_id,action,entity_id) values(s,'lead.public',lead_id);
 return jsonb_build_object('id',lead_id,'status','received');
end $$;
create function food_beauty_private.request(s uuid,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'Acesso restrito.' using errcode='42501';end if;
 if p->>'kind'='lead' then return food_beauty_private.public_lead(s,p);end if;
 return food_beauty_private.create_booking(s,p,true);
end $$;
create function public.food_beauty_catalog_v1(p_store uuid) returns jsonb language sql security invoker set search_path='' as $$select food_beauty_private.catalog(p_store)$$;
create function public.food_beauty_slots_v1(p_store uuid,p_variants uuid[],p_staff uuid,p_day date) returns jsonb language sql security invoker set search_path='' as $$select food_beauty_private.slots(p_store,p_variants,p_staff,p_day,false)$$;
create function public.food_beauty_admin_v1(p_store uuid,p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select food_beauty_private.admin(p_store,p_action,p_data)$$;
create function public.food_beauty_request_v1(p_store uuid,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select food_beauty_private.request(p_store,p_data)$$;
revoke all on all functions in schema food_beauty_private from public,anon,authenticated,service_role;
revoke all on function public.food_beauty_catalog_v1(uuid),public.food_beauty_slots_v1(uuid,uuid[],uuid,date),public.food_beauty_admin_v1(uuid,text,jsonb),public.food_beauty_request_v1(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function food_beauty_private.catalog(uuid),public.food_beauty_catalog_v1(uuid) to anon,authenticated;
-- Do not grant admin_mode=true to anonymous callers; the private function itself checks manager.
grant execute on function food_beauty_private.slots(uuid,uuid[],uuid,date,boolean),public.food_beauty_slots_v1(uuid,uuid[],uuid,date) to anon,authenticated;
grant execute on function food_beauty_private.admin(uuid,text,jsonb),public.food_beauty_admin_v1(uuid,text,jsonb) to authenticated;
grant execute on function food_beauty_private.request(uuid,jsonb),public.food_beauty_request_v1(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;

begin;
-- Public commercial catalogue; no tenant data. Only Master may edit.
create table public.food_segment_plan_prices (
 segment text primary key check(segment in ('creator','personal','services','confectionery','printing3d','rentals','retail','florist','nutrition','food','fitness')),
 essential_cents integer not null check(essential_cents between 1 and 10000000),
 starter_cents integer not null check(starter_cents between essential_cents and 10000000),
 professional_cents integer not null check(professional_cents between starter_cents and 10000000)
);
insert into public.food_segment_plan_prices values
('creator',1990,2990,4990),
('personal',1990,3490,4990),
('services',2490,3990,6990),
('confectionery',2990,4990,7990),
('printing3d',2990,4490,7990),
('rentals',2990,4990,8990),
('retail',3990,5990,9990),
('florist',3990,5990,9990),
('nutrition',3990,5990,9990),
('food',4990,7990,11990),
('fitness',5990,9990,14990);
alter table public.food_segment_plan_prices enable row level security;
revoke all on public.food_segment_plan_prices from public,anon,authenticated;
grant select on public.food_segment_plan_prices to anon,authenticated;
grant update(essential_cents,starter_cents,professional_cents) on public.food_segment_plan_prices to authenticated;
create policy food_segment_prices_read on public.food_segment_plan_prices for select to anon,authenticated using(true);
create policy food_segment_prices_master_update on public.food_segment_plan_prices for update to authenticated using ((select public.food_is_platform_admin())) with check ((select public.food_is_platform_admin()));

create function food_segment_billing_private.tier_cents(p_segments text[], p_code text)
returns integer language plpgsql stable set search_path='' as $$
declare amount integer; matched integer;
begin
 select max(case p_code when 'ESSENTIAL' then essential_cents when 'STARTER' then starter_cents when 'PROFESSIONAL' then professional_cents end),count(p.segment)
 into amount,matched from unnest(p_segments) s(segment) left join public.food_segment_plan_prices p on p.segment=s.segment;
 if amount is null or coalesce(cardinality(p_segments),0) not between 1 and 11 or matched<>cardinality(p_segments)
 or matched<>(select count(distinct x) from unnest(p_segments) x)
 then raise exception 'Ramo ou plano inválido.' using errcode='22023'; end if;
 return amount;
end $$;
revoke all on function food_segment_billing_private.tier_cents(text[],text) from public,anon,authenticated;

-- Explicitly enrolled stores keep the existing multi-segment renewal contract.
create or replace function food_segment_billing_private.price_payment()
returns trigger language plpgsql security definer set search_path='' as $$
declare selection food_segment_billing_private.store_selection%rowtype;
 subscription public.food_store_subscriptions%rowtype; code text; segment text;
begin
 select * into subscription from public.food_store_subscriptions where id=new.subscription_id and store_id=new.store_id for update;
 if subscription.id is null or new.provider<>'manual' or new.status<>'pending' then
   new.billed_segments:=null; return new;
 end if;
 select p.code into code from public.food_plans p where p.id=new.plan_id;
 if subscription.billing_mode='complimentary' and subscription.billing_amount=0 then
   raise exception 'Assinatura isenta.';
 end if;
 if subscription.billing_mode='introductory' and new.payment_intent='renewal' and current_date<subscription.intro_first_charge_on then
   raise exception 'Cortesia ativa.';
 end if;
 select * into selection from food_segment_billing_private.store_selection where store_id=new.store_id for update;
 if found and subscription.billing_mode='standard' then
   if new.payment_intent not in ('renewal','plan_change') then raise exception 'Operação de cobrança inválida.'; end if;
   if selection.next_segments is not null and (current_timestamp at time zone 'America/Sao_Paulo')::date < new.due_date then raise exception 'A próxima seleção será cobrada na renovação.'; end if;
   new.billed_segments:=coalesce(selection.next_segments,selection.active_segments);
   if new.payment_intent='renewal' and selection.next_segments is null and subscription.billing_amount>0 then
     new.amount:=subscription.billing_amount;
   else
     new.amount:=food_segment_billing_private.tier_cents(new.billed_segments,code)::numeric/100;
   end if;
   return new;
 end if;
 new.billed_segments:=null;
 if new.payment_intent='renewal' and subscription.billing_amount>0 then
   new.amount:=subscription.billing_amount;
 elsif new.payment_intent='plan_change' and code in ('ESSENTIAL','STARTER','PROFESSIONAL') then
   select primary_segment into segment from public.food_business_profiles where store_id=new.store_id;
   if segment is not null then new.amount:=food_segment_billing_private.tier_cents(array[segment],code)::numeric/100; end if;
 end if;
 return new;
end $$;

-- Apply published prices only to newly approved paid signups; no existing
-- subscriptions or invoices are backfilled. Keep explicit negotiated agreements.
create function food_segment_billing_private.price_new_approval()
returns trigger language plpgsql security definer set search_path='' as $$
declare segment text; plan_code text; sub_id uuid;
begin
 if old.status='pending' and new.status='approved' then
   select primary_segment into segment from public.food_business_profiles where store_id=new.store_id;
   select s.id,p.code into sub_id,plan_code from public.food_store_subscriptions s join public.food_plans p on p.id=s.plan_id
   where s.store_id=new.store_id order by s.started_at desc limit 1;
   if not exists(select 1 from public.food_store_subscriptions where id=sub_id and billing_mode='standard' and billing_amount>0) then return new; end if;
   if segment is not null and plan_code in ('ESSENTIAL','STARTER','PROFESSIONAL') then
     update public.food_store_subscriptions set billing_amount=food_segment_billing_private.tier_cents(array[segment],plan_code)::numeric/100 where id=sub_id;
   end if;
 end if;
 return new;
end $$;
revoke all on function food_segment_billing_private.price_new_approval() from public,anon,authenticated;
create trigger food_segment_price_new_approval after update of status on public.food_self_service_signup_requests
for each row execute function food_segment_billing_private.price_new_approval();

-- Preserve the previous API, but report the selected tier's quote.
create or replace function public.food_segment_renewal_status_v1(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare selection food_segment_billing_private.store_selection%rowtype; code text; amount numeric;
begin
 if auth.uid() is null or not coalesce(public.food_is_store_admin(p_store_id),false) then raise exception 'Sem permissão.' using errcode='42501'; end if;
 select * into selection from food_segment_billing_private.store_selection where store_id=p_store_id;
 if not found then return null; end if;
 select p.code,s.billing_amount into code,amount from public.food_store_subscriptions s join public.food_plans p on p.id=s.plan_id where s.store_id=p_store_id order by s.started_at desc limit 1;
 return jsonb_build_object('activeSegments',selection.active_segments,'nextSegments',selection.next_segments,'monthlyCents',
 case when selection.next_segments is null and amount>0 then (amount*100)::integer else food_segment_billing_private.tier_cents(coalesce(selection.next_segments,selection.active_segments),code) end);
end $$;
create or replace function public.food_schedule_segment_renewal_v1(p_store_id uuid,p_segments text[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare selection food_segment_billing_private.store_selection%rowtype; cents integer; code text;
begin
 if auth.uid() is null or not coalesce(public.food_is_store_admin(p_store_id),false) then raise exception 'Sem permissão.' using errcode='42501'; end if;
 select p.code into code from public.food_store_subscriptions s join public.food_plans p on p.id=s.plan_id where s.store_id=p_store_id and s.billing_mode='standard' order by s.started_at desc limit 1;
 select * into selection from food_segment_billing_private.store_selection where store_id=p_store_id for update;
 if not found then raise exception 'A cobrança por ramo ainda não foi habilitada para esta loja.'; end if;
 cents:=food_segment_billing_private.tier_cents(p_segments,code);
 if exists(select 1 from public.food_subscription_payments where store_id=p_store_id and status in ('pending','proof_sent')) then raise exception 'Resolva a cobrança em aberto antes de alterar os ramos.'; end if;
 update food_segment_billing_private.store_selection set next_segments=p_segments where store_id=p_store_id;
 return jsonb_build_object('activeSegments',selection.active_segments,'nextSegments',p_segments,'monthlyCents',cents);
end $$;
commit;

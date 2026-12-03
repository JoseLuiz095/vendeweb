begin;

-- Explicit enrolment only. Allow production rollout after the selected modules
-- and navigation are available together in the target store.
create schema if not exists food_segment_billing_private;
revoke all on schema food_segment_billing_private from public, anon, authenticated;

create table food_segment_billing_private.store_selection (
  store_id uuid primary key references public.food_stores(id),
  active_segments text[] not null check (cardinality(active_segments) between 1 and 11),
  next_segments text[] check (cardinality(next_segments) between 1 and 11)
);
alter table food_segment_billing_private.store_selection enable row level security;

alter table public.food_subscription_payments add column billed_segments text[];
create unique index food_segment_billing_open_payment
  on public.food_subscription_payments(store_id)
  where billed_segments is not null and status in ('pending','proof_sent');

create function food_segment_billing_private.monthly_cents(p_segments text[])
returns integer language plpgsql immutable set search_path='' as $$
declare v_amount integer; v_found integer;
begin
  select max(price.cents),count(price.segment) into v_amount,v_found
  from unnest(p_segments) as selected(segment)
  left join (values ('creator',3990),('personal',4990),('services',4990),
    ('retail',5990),('nutrition',5990),('florist',6990),('confectionery',5990),
    ('printing3d',5990),('food',7990),('rentals',7990),('fitness',8990)
  ) as price(segment,cents) using (segment);
  if coalesce(cardinality(p_segments),0) not between 1 and 11
    or v_found <> cardinality(p_segments)
    or v_found <> (select count(distinct segment) from unnest(p_segments) as selected(segment))
  then raise exception 'Selecione ramos válidos e sem repetição.' using errcode='22023';
  end if;
  return v_amount;
end $$;

create function public.food_schedule_segment_renewal_v1(p_store_id uuid,p_segments text[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare selection food_segment_billing_private.store_selection%rowtype; v_cents integer;
begin
  if auth.uid() is null or not coalesce(public.food_is_store_admin(p_store_id),false) then
    raise exception 'Sem permissão para alterar esta assinatura.' using errcode='42501';
  end if;
  select * into selection from food_segment_billing_private.store_selection
    where store_id=p_store_id for update;
  if not found then raise exception 'A cobrança por ramo ainda não está habilitada para esta loja.'; end if;
  v_cents := food_segment_billing_private.monthly_cents(p_segments);
  if exists(select 1 from public.food_subscription_payments
    where store_id=p_store_id and status in ('pending','proof_sent')) then
    raise exception 'Resolva a cobrança em aberto antes de alterar os ramos.';
  end if;
  update food_segment_billing_private.store_selection set next_segments=p_segments
    where store_id=p_store_id;
  return jsonb_build_object('activeSegments',selection.active_segments,'nextSegments',p_segments,'monthlyCents',v_cents);
end $$;
revoke all on function public.food_schedule_segment_renewal_v1(uuid,text[]) from public,anon;
grant execute on function public.food_schedule_segment_renewal_v1(uuid,text[]) to authenticated;

create function food_segment_billing_private.price_payment()
returns trigger language plpgsql security definer set search_path='' as $$
declare selection food_segment_billing_private.store_selection%rowtype;
  subscription public.food_store_subscriptions%rowtype;
begin
  select * into selection from food_segment_billing_private.store_selection
    where store_id=new.store_id for update;
  if not found then new.billed_segments := null; return new; end if;
  select * into subscription from public.food_store_subscriptions
    where id=new.subscription_id and store_id=new.store_id;
  if new.payment_intent <> 'renewal' or new.provider <> 'manual' or new.status <> 'pending'
    or subscription.id is null or subscription.plan_id is distinct from new.plan_id
    or subscription.billing_mode is distinct from 'standard' then
    raise exception 'Esta loja deve renovar no fluxo de mensalidade por ramo.';
  end if;
  if selection.next_segments is not null
    and (current_timestamp at time zone 'America/Sao_Paulo')::date < new.due_date then
    raise exception 'A próxima seleção de ramos será cobrada na data de renovação.';
  end if;
  new.billed_segments := coalesce(selection.next_segments,selection.active_segments);
  new.amount := food_segment_billing_private.monthly_cents(new.billed_segments)::numeric / 100;
  return new;
end $$;
create trigger food_segment_billing_price_payment before insert on public.food_subscription_payments
  for each row execute function food_segment_billing_private.price_payment();

create function food_segment_billing_private.activate_paid_selection()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.billed_segments is distinct from old.billed_segments
    or (old.billed_segments is not null and new.amount is distinct from old.amount) then
    raise exception 'O preço e os ramos de uma cobrança emitida são fixos.';
  end if;
  if old.status is distinct from 'paid' and new.status='paid' and new.billed_segments is not null then
    update food_segment_billing_private.store_selection
      set active_segments=new.billed_segments,next_segments=null where store_id=new.store_id;
  end if;
  return new;
end $$;
create trigger food_segment_billing_activate_selection after update on public.food_subscription_payments
  for each row execute function food_segment_billing_private.activate_paid_selection();

commit;

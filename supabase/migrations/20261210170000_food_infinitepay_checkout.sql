create table public.food_infinitepay_connections (
  store_id uuid primary key references public.food_stores(id) on delete cascade,
  handle text not null check (handle ~ '^[a-zA-Z0-9_.-]{1,80}$'),
  sealed_key text not null,
  enabled boolean not null default false,
  pix boolean not null default true,
  seller_installments integer not null default 12 check (seller_installments between 0 and 12),
  pix_discount integer not null default 0 check (pix_discount between 0 and 99),
  ask_delivery_address boolean not null default false,
  expiry_minutes integer not null default 60 check (expiry_minutes between 10 and 1440)
);

create table public.food_infinitepay_order_modes (
  order_id uuid primary key,
  store_id uuid not null,
  online boolean not null,
  foreign key (order_id, store_id) references public.food_orders(id, store_id) on delete cascade
);

create table public.food_infinitepay_attempts (
  order_id uuid primary key,
  store_id uuid not null references public.food_stores(id) on delete restrict,
  reference uuid not null unique default gen_random_uuid(),
  base_cents integer not null check (base_cents >= 100),
  pix_discount integer not null check (pix_discount between 0 and 99),
  handle text not null,
  sealed_key text not null,
  expires_at timestamptz not null,
  checkout_url text,
  provider_slug text,
  transaction_id text unique,
  gross_cents integer,
  outcome text check (outcome in ('paid', 'review')),
  foreign key (order_id, store_id) references public.food_orders(id, store_id) on delete restrict
);

alter table public.food_infinitepay_connections enable row level security;
alter table public.food_infinitepay_attempts enable row level security;
alter table public.food_infinitepay_order_modes enable row level security;
revoke all on public.food_infinitepay_connections, public.food_infinitepay_attempts, public.food_infinitepay_order_modes from public, anon, authenticated;
grant select, insert, update, delete on public.food_infinitepay_connections, public.food_infinitepay_attempts, public.food_infinitepay_order_modes to service_role;

create function public.food_infinitepay_apply_v1(
  p_reference uuid, p_slug text, p_transaction text, p_amount integer, p_paid integer, p_method text
) returns text language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  attempt public.food_infinitepay_attempts%rowtype;
  target public.food_orders%rowtype;
begin
  select * into attempt from public.food_infinitepay_attempts where reference = p_reference for update;
  if not found or attempt.provider_slug is distinct from p_slug then return 'unknown'; end if;
  if attempt.outcome is not null then return attempt.outcome; end if;
  select * into target from public.food_orders
    where id = attempt.order_id and store_id = attempt.store_id for update;
  if not found then return 'unknown'; end if;
  if target.status = 'cancelled' or target.payment_status <> 'pending'
    or target.payment_method <> 'pix' or target.total * 100 <> attempt.base_cents
    or attempt.base_cents <> p_amount or p_paid <= 0 or p_method not in ('pix', 'card')
    or (p_method = 'pix' and abs(p_paid::numeric - round(attempt.base_cents::numeric * (100 - attempt.pix_discount) / 100)) > 1)
    or (p_method = 'card' and p_paid < attempt.base_cents) then
    update public.food_infinitepay_attempts set outcome = 'review', transaction_id = p_transaction,
      gross_cents = p_paid where reference = p_reference;
    return 'review';
  end if;

  update public.food_infinitepay_attempts set outcome = 'paid', transaction_id = p_transaction,
    gross_cents = p_paid where reference = p_reference;
  update public.food_orders set payment_status = 'paid', payment_method = p_method,
    payment_received_at = now() where id = target.id and store_id = attempt.store_id;
  return 'paid';
end;
$$;
revoke all on function public.food_infinitepay_apply_v1(uuid,text,text,integer,integer,text) from public, anon, authenticated;
grant execute on function public.food_infinitepay_apply_v1(uuid,text,text,integer,integer,text) to service_role;

-- Preserve the normal order income entry and exclude any card fee the buyer paid.
create function public.food_infinitepay_adjust_order_income_v1()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  attempt public.food_infinitepay_attempts%rowtype;
begin
  select * into attempt from public.food_infinitepay_attempts
    where order_id = new.order_id and store_id = new.store_id and outcome = 'paid';
  if found then
    new.amount := least(attempt.base_cents, attempt.gross_cents)::numeric / 100;
    new.notes := 'Recebimento confirmado pela InfinitePay.';
  end if;
  return new;
end;
$$;
revoke all on function public.food_infinitepay_adjust_order_income_v1() from public, anon, authenticated;
create trigger food_infinitepay_adjust_order_income
before insert or update on public.food_financial_entries for each row
when (new.source = 'order' and new.status = 'paid' and new.order_id is not null)
execute function public.food_infinitepay_adjust_order_income_v1();

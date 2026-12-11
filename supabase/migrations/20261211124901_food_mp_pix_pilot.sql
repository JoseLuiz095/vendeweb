-- One isolated production probe. No commercial order, stock or ledger writes.
create table public.food_mp_pix_pilot (
 store_id uuid primary key references public.food_stores(id)
   check (store_id='3659d8c9-0e68-4c86-9e0d-779c36ff28a9'),
 revision uuid not null default gen_random_uuid(),
 actor uuid not null,
 state_hash text,
 verifier_box text,
 valid_until timestamptz,
 seller text,
 token_box text,
 token_until timestamptz,
 reference uuid unique,
 cents integer check (cents between 1 and 1000),
 payment_id text unique,
 confirmed_at timestamptz,
 check ((seller is null) = (token_box is null)),
 check ((reference is null) = (cents is null)),
 check (reference is null or token_box is not null),
 check (payment_id is null or reference is not null),
 check (confirmed_at is null or payment_id is not null)
);
alter table public.food_mp_pix_pilot enable row level security;
revoke all on public.food_mp_pix_pilot from public, anon, authenticated, service_role;
grant select, insert, update on public.food_mp_pix_pilot to service_role;

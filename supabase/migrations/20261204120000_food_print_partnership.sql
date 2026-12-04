-- shared_future / printing3d: módulo opcional de Sociedade.
-- Sócios com impressora própria, filamentos por sócio e divisão de lucro por percentual fixo
-- com reserva para a empresa. Aditivo; revisar e testar antes de aplicar no ambiente remoto.
-- Itens de estoque sem dono em food_print_partner_materials são tratados como insumos
-- compartilhados (ex.: sacola, argola de chaveiro).

create table if not exists public.food_print_partnership (
  store_id uuid primary key references public.food_stores(id) on delete cascade,
  enabled boolean not null default false,
  company_reserve_bps integer not null default 0 check (company_reserve_bps between 0 and 10000),
  updated_at timestamptz not null default now()
);

create table if not exists public.food_print_partners (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.food_stores(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  share_bps integer not null default 0 check (share_bps between 0 and 10000),
  printer_label text not null default '' check (length(printer_label) <= 80),
  printer_watts integer not null default 0 check (printer_watts between 0 and 10000),
  machine_cents_hour integer not null default 0 check (machine_cents_hour between 0 and 1000000),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, store_id)
);
create index if not exists food_print_partners_store_idx on public.food_print_partners(store_id);

create table if not exists public.food_print_partner_materials (
  inventory_item_id uuid primary key,
  store_id uuid not null,
  partner_id uuid not null,
  created_at timestamptz not null default now(),
  constraint food_print_partner_materials_item_fk foreign key (inventory_item_id, store_id)
    references public.food_inventory_items(id, store_id) on delete cascade,
  constraint food_print_partner_materials_partner_fk foreign key (partner_id, store_id)
    references public.food_print_partners(id, store_id) on delete cascade
);
create index if not exists food_print_partner_materials_store_idx on public.food_print_partner_materials(store_id);
create index if not exists food_print_partner_materials_partner_idx on public.food_print_partner_materials(partner_id);

-- Soma dos percentuais ativos + reserva da empresa não pode ultrapassar 100%.
create or replace function public.food_print_partnership_shares_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare s uuid := coalesce(new.store_id, old.store_id); total integer;
begin
  select coalesce((select company_reserve_bps from public.food_print_partnership where store_id = s), 0)
       + coalesce((select sum(share_bps) from public.food_print_partners where store_id = s and active), 0)
    into total;
  if total > 10000 then
    raise exception 'A soma dos percentuais dos sócios com a reserva da empresa não pode passar de 100%%.';
  end if;
  return null;
end $$;
revoke all on function public.food_print_partnership_shares_guard() from public, anon, authenticated;

create constraint trigger food_print_partners_shares_guard
  after insert or update on public.food_print_partners
  deferrable initially deferred for each row execute function public.food_print_partnership_shares_guard();
create constraint trigger food_print_partnership_shares_guard
  after insert or update on public.food_print_partnership
  deferrable initially deferred for each row execute function public.food_print_partnership_shares_guard();

alter table public.food_print_partnership enable row level security;
alter table public.food_print_partners enable row level security;
alter table public.food_print_partner_materials enable row level security;

create policy food_print_partnership_admin on public.food_print_partnership for all to authenticated
  using (public.food_is_store_admin(store_id)) with check (public.food_is_store_admin(store_id));
create policy food_print_partners_admin on public.food_print_partners for all to authenticated
  using (public.food_is_store_admin(store_id)) with check (public.food_is_store_admin(store_id));
create policy food_print_partner_materials_admin on public.food_print_partner_materials for all to authenticated
  using (public.food_is_store_admin(store_id)) with check (public.food_is_store_admin(store_id));

revoke all on public.food_print_partnership, public.food_print_partners, public.food_print_partner_materials from anon;
grant select, insert, update, delete on public.food_print_partnership, public.food_print_partners, public.food_print_partner_materials to authenticated;

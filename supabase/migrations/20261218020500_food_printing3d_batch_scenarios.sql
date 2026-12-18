begin;

create table public.food_print_product_batch_scenarios (
  store_id uuid not null,
  product_id uuid not null,
  revision integer not null check (revision > 0),
  scenarios jsonb not null,
  primary key (store_id, product_id),
  foreign key (product_id, store_id) references public.food_products(id, store_id) on delete cascade
);

alter table public.food_print_product_batch_scenarios enable row level security;
revoke all on public.food_print_product_batch_scenarios from public, anon, authenticated;
grant select on public.food_print_product_batch_scenarios to authenticated;
create policy food_print_product_batch_scenarios_read on public.food_print_product_batch_scenarios
  for select to authenticated using (food_modules_private.print_catalog_access(store_id, product_id));

create function public.food_save_print_batch_scenarios_v1(
  p_store uuid, p_product uuid, p_expected integer, p_scenarios jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  current_row public.food_print_product_batch_scenarios%rowtype;
  entry jsonb;
  quantity integer;
  quantities integer[] := '{}';
  totals jsonb;
begin
  if not food_modules_private.print_catalog_access(p_store, p_product) then
    raise exception 'Projeto indisponível nesta loja.' using errcode = '42501';
  end if;
  if p_expected is null or p_expected < 0 or jsonb_typeof(p_scenarios) is distinct from 'array' then
    raise exception 'Comparação de mesas inválida.';
  end if;
  if jsonb_array_length(p_scenarios) > 16 or octet_length(p_scenarios::text) > 32768 then
    raise exception 'Compare até 16 mesas por produto.';
  end if;
  for entry in select value from jsonb_array_elements(p_scenarios) loop
    totals := entry->'totals';
    if jsonb_typeof(entry) is distinct from 'object' or (entry - 'quantity' - 'totals') <> '{}'::jsonb
      or jsonb_typeof(entry->'quantity') is distinct from 'number'
      or (entry->>'quantity') !~ '^[0-9]{1,4}$'
      or jsonb_typeof(totals) is distinct from 'object'
      or not (totals ?& array['grams','cents_per_gram','hours','watts','energy_cents_kwh','machine_cents_hour','labor_cents','finishing_cents','margin_bps'])
      or totals ?| array['base_cents','suggested_cents','urgency_bps'] then
      raise exception 'Dados da mesa inválidos.';
    end if;
    quantity := (entry->>'quantity')::integer;
    if quantity not between 1 and 1000 or quantity = any(quantities)
      or exists(select 1 from jsonb_each(totals) where jsonb_typeof(value) <> 'number')
      or (totals->>'grams')::numeric <= 0 or (totals->>'hours')::numeric <= 0 then
      raise exception 'Informe quantidade distinta, peso e tempo válidos por mesa.';
    end if;
    perform food_modules_private.print_cost(totals);
    quantities := array_append(quantities, quantity);
  end loop;

  -- The parent row serializes the first insert as well as later updates.
  perform 1 from public.food_products where id = p_product and store_id = p_store for update;
  select * into current_row from public.food_print_product_batch_scenarios
    where store_id = p_store and product_id = p_product;
  if current_row.scenarios = p_scenarios then return current_row.revision; end if;
  if coalesce(current_row.revision, 0) <> p_expected then
    raise exception 'A comparação foi alterada em outra tela. Reabra o produto antes de salvar.';
  end if;
  insert into public.food_print_product_batch_scenarios(store_id, product_id, revision, scenarios)
    values (p_store, p_product, p_expected + 1, p_scenarios)
    on conflict (store_id, product_id) do update set revision = excluded.revision, scenarios = excluded.scenarios;
  return p_expected + 1;
end $$;

revoke all on function public.food_save_print_batch_scenarios_v1(uuid,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.food_save_print_batch_scenarios_v1(uuid,uuid,integer,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;

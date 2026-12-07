-- Padroniza as regras de negócio de Impressão 3D (Estoque vs. Sob encomenda vs. Híbrido),
-- garante capacidade/revisão de modelos externos de forma idempotente, corrige o fallback
-- de disponibilidade no modo híbrido (track_stock = true + made_to_order = true) e integra
-- reposição opcional de peças prontas ao concluir uma impressão de catálogo.

begin;

-- 1. Reconciliação idempotente de colunas e tabelas de capacidade/revisão 3D
alter table public.food_print_external_models
  add column if not exists next_review_on date;

alter table public.food_print_records
  add column if not exists restocked_pieces integer not null default 0
  check (restocked_pieces >= 0);

create table if not exists public.food_print_capacity_days (
  store_id uuid not null references public.food_stores(id) on delete cascade,
  day date not null,
  hours numeric(8,2) not null check (hours >= 0 and hours <= 2400),
  primary key (store_id, day)
);

create table if not exists public.food_print_capacity_slots (
  job_id uuid primary key references public.food_print_jobs(id) on delete cascade,
  store_id uuid not null references public.food_stores(id) on delete cascade,
  day date not null,
  booked_hours numeric(8,2) not null check (booked_hours > 0),
  foreign key (store_id, day) references public.food_print_capacity_days(store_id, day)
);

create index if not exists food_print_capacity_day
  on public.food_print_capacity_slots(store_id, day);

alter table public.food_print_capacity_days enable row level security;
alter table public.food_print_capacity_slots enable row level security;

revoke all on public.food_print_capacity_days, public.food_print_capacity_slots from public, anon, authenticated;
grant select on public.food_print_capacity_days, public.food_print_capacity_slots to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'food_print_capacity_days' and policyname = 'print_capacity_days_read'
  ) then
    create policy print_capacity_days_read on public.food_print_capacity_days
      for select to authenticated
      using (public.food_is_store_admin(store_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'food_print_capacity_slots' and policyname = 'print_capacity_slots_read'
  ) then
    create policy print_capacity_slots_read on public.food_print_capacity_slots
      for select to authenticated
      using (public.food_is_store_admin(store_id));
  end if;
end $$;

create or replace function public.food_print_capacity_v1(
  p_store uuid,
  p_action text,
  p_day date,
  p_hours numeric default null,
  p_job uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  capacity numeric;
  used numeric;
  needed numeric;
  j public.food_print_jobs%rowtype;
begin
  if (select auth.uid()) is null
     or not public.food_is_store_admin(p_store)
     or not food_modules_private.food_modules_enabled(p_store, 'custom')
     or not exists (select 1 from public.food_business_profiles where store_id = p_store and primary_segment = 'printing3d') then
    raise exception 'Gestão da oficina 3D obrigatória.' using errcode = '42501';
  end if;
  if p_day is null then
    raise exception 'Informe o dia da produção.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_store::text || p_day::text, 182));

  if p_action = 'set_capacity' then
    select coalesce(sum(booked_hours), 0) into used
      from public.food_print_capacity_slots
     where store_id = p_store and day = p_day;
    if p_hours is null or p_hours < used or p_hours < 0 or p_hours > 2400 then
      raise exception 'As horas precisam cobrir os lotes já previstos e estar entre 0 e 2400.';
    end if;
    insert into public.food_print_capacity_days values (p_store, p_day, p_hours)
      on conflict (store_id, day) do update set hours = excluded.hours;
  elsif p_action in ('schedule', 'unschedule') then
    select * into strict j
      from public.food_print_jobs
     where id = p_job and store_id = p_store
     for update;
    if j.status not in ('waiting', 'printing') then
      raise exception 'O planejamento de um lote finalizado é preservado.';
    end if;
    if exists (select 1 from public.food_print_capacity_slots where job_id = p_job and day <> p_day) then
      raise exception 'Retire o lote do dia anterior antes de reagendar.';
    end if;
    if p_action = 'unschedule' then
      delete from public.food_print_capacity_slots
       where job_id = p_job and store_id = p_store and day = p_day;
    else
      select hours into capacity
        from public.food_print_capacity_days
       where store_id = p_store and day = p_day
       for update;
      if not found then
        raise exception 'Defina as horas disponíveis da oficina neste dia.';
      end if;
      needed := coalesce((j.plan->>'hours')::numeric, 0) * case when j.plan->>'time_basis' = 'piece' then j.quantity else 1 end;
      select coalesce(sum(booked_hours), 0) into used
        from public.food_print_capacity_slots
       where store_id = p_store and day = p_day and job_id <> p_job;
      if needed <= 0 then
        raise exception 'Revise o tempo previsto no arquivo antes de reservar capacidade.';
      end if;
      if used + needed > capacity then
        raise exception 'O lote não cabe nas horas disponíveis. Escolha outro dia ou revise a previsão.';
      end if;
      insert into public.food_print_capacity_slots values (p_job, p_store, p_day, needed)
        on conflict (job_id) do update set booked_hours = excluded.booked_hours;
    end if;
  elsif p_action <> 'get' then
    raise exception 'Ação de planejamento inválida.';
  end if;

  return jsonb_build_object(
    'day', p_day,
    'hours', (select hours from public.food_print_capacity_days where store_id = p_store and day = p_day),
    'used_hours', (select coalesce(sum(booked_hours), 0) from public.food_print_capacity_slots where store_id = p_store and day = p_day),
    'slots', coalesce((select jsonb_agg(to_jsonb(s)) from public.food_print_capacity_slots s where s.store_id = p_store and s.day = p_day), '[]'::jsonb)
  );
end $$;

revoke all on function public.food_print_capacity_v1(uuid, text, date, numeric, uuid) from public, anon;
grant execute on function public.food_print_capacity_v1(uuid, text, date, numeric, uuid) to authenticated;

create or replace function food_modules_private.print_capacity_plan_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  slot public.food_print_capacity_slots%rowtype;
  needed numeric;
  used numeric;
  capacity numeric;
begin
  if row(new.plan, new.quantity) is not distinct from row(old.plan, old.quantity) then
    return new;
  end if;
  select * into slot from public.food_print_capacity_slots where job_id = new.id;
  if not found then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.store_id::text || slot.day::text, 182));
  needed := coalesce((new.plan->>'hours')::numeric, 0) * case when new.plan->>'time_basis' = 'piece' then new.quantity else 1 end;
  select hours into capacity from public.food_print_capacity_days where store_id = new.store_id and day = slot.day;
  select coalesce(sum(booked_hours), 0) into used
    from public.food_print_capacity_slots
   where store_id = new.store_id and day = slot.day and job_id <> new.id;
  if needed <= 0 or used + needed > capacity then
    raise exception 'A alteração não cabe no dia planejado. Retire ou reagende o lote antes de alterar o tempo.';
  end if;
  update public.food_print_capacity_slots set booked_hours = needed where job_id = new.id;
  return new;
end $$;

revoke all on function food_modules_private.print_capacity_plan_guard() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.food_print_jobs'::regclass
      and tgname = 'food_print_capacity_plan_guard'
      and not tgisinternal
  ) then
    create trigger food_print_capacity_plan_guard
      before update on public.food_print_jobs
      for each row
      execute function food_modules_private.print_capacity_plan_guard();
  end if;
end $$;

-- 2. Padronização do modo híbrido (Estoque + encomenda: track_stock = true e made_to_order = true)
-- Quando o saldo pronta entrega zera (available <= 0), produtos que aceitam encomenda continuam
-- com availability_status = 'available' (salvo bloqueio manual 'unavailable') para permitir
-- agendamento sob encomenda na vitrine e no checkout.
create or replace function public.food_adjust_product_stock_v1(
  p_store_id uuid,
  p_product_id uuid,
  p_mode text,
  p_quantity numeric,
  p_reason text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.food_products%rowtype;
  v_before integer;
  v_after bigint;
  v_reserved integer;
  v_available integer;
  v_existing public.food_product_stock_movements%rowtype;
begin
  if (select auth.uid()) is null or not public.food_is_store_admin(p_store_id) then
    raise exception 'Sem permissão para ajustar o estoque desta loja.' using errcode = '42501';
  end if;
  if p_mode not in ('set', 'add', 'remove') or p_mode is null then
    raise exception 'Tipo de ajuste inválido.' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity < 0 or p_quantity <> trunc(p_quantity) or p_quantity > 2147483647 then
    raise exception 'Informe uma quantidade inteira e não negativa.' using errcode = '22023';
  end if;
  if p_mode in ('add', 'remove') and p_quantity = 0 then
    raise exception 'O ajuste precisa movimentar ao menos uma unidade.' using errcode = '22023';
  end if;
  if nullif(trim(p_reason), '') is null or length(trim(p_reason)) > 160 then
    raise exception 'Informe o motivo do ajuste (até 160 caracteres).' using errcode = '22023';
  end if;
  if p_idempotency_key is null then
    raise exception 'Identificador da operação ausente.' using errcode = '22023';
  end if;

  select * into v_product
    from public.food_products
   where id = p_product_id and store_id = p_store_id
   for update;
  if not found or not v_product.track_stock then
    raise exception 'Produto não encontrado ou sem controle de estoque.' using errcode = '22023';
  end if;

  select * into v_existing
    from public.food_product_stock_movements
   where store_id = p_store_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.product_id <> p_product_id or v_existing.movement_type <> p_mode then
      raise exception 'Identificador já utilizado em outra operação.' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'stock_quantity', coalesce(v_product.stock_quantity, 0),
      'stock_reserved_quantity', v_product.stock_reserved_quantity,
      'stock_status', v_product.stock_status,
      'availability_status', v_product.availability_status
    );
  end if;

  v_before := coalesce(v_product.stock_quantity, 0);
  v_reserved := coalesce(v_product.stock_reserved_quantity, 0);
  v_after := case p_mode
    when 'set' then p_quantity::integer
    when 'add' then v_before::bigint + p_quantity::bigint
    else v_before::bigint - p_quantity::bigint
  end;
  if v_after < 0 or v_after > 2147483647 then
    raise exception 'O estoque físico precisa estar entre 0 e 2.147.483.647.' using errcode = '22023';
  end if;
  if v_after < v_reserved then
    raise exception 'A quantidade física não pode ficar abaixo das % unidade(s) reservadas.', v_reserved using errcode = '22023';
  end if;
  v_available := (v_after - v_reserved)::integer;

  update public.food_products
     set stock_quantity = v_after::integer,
         stock_status = case
           when stock_status = 'unavailable' then 'unavailable'
           when v_available <= 3 then 'low_stock'
           else 'available'
         end,
         availability_status = case
           when availability_status = 'unavailable' then 'unavailable'
           when v_available <= 0 and not coalesce(made_to_order, false) then 'sold_out'
           else 'available'
         end
   where id = p_product_id and store_id = p_store_id
   returning * into v_product;

  select * into v_product
    from public.food_products
   where id = p_product_id and store_id = p_store_id;
  v_after := coalesce(v_product.stock_quantity, 0);

  insert into public.food_product_stock_movements(
    store_id, product_id, product_name, movement_type, quantity_before, quantity_after,
    quantity_delta, reason, idempotency_key, created_by
  ) values (
    p_store_id, p_product_id, v_product.name, p_mode, v_before, v_after::integer,
    (v_after - v_before)::integer, trim(p_reason), p_idempotency_key, (select auth.uid())
  );

  return jsonb_build_object(
    'stock_quantity', v_product.stock_quantity,
    'stock_reserved_quantity', v_product.stock_reserved_quantity,
    'stock_status', v_product.stock_status,
    'availability_status', v_product.availability_status
  );
end;
$$;

revoke all on function public.food_adjust_product_stock_v1(uuid, uuid, text, numeric, text, uuid) from public, anon;
grant execute on function public.food_adjust_product_stock_v1(uuid, uuid, text, numeric, text, uuid) to authenticated;

create or replace function public.food_adjust_location_stock_v1(
  p_store_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_quantity integer,
  p_reason text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.food_products%rowtype;
  v_before integer;
  v_reserved integer;
  v_total integer;
  v_existing public.food_stock_location_movements%rowtype;
  v_previous_sync text := coalesce(current_setting('food.stock_location_sync', true), '');
begin
  if (select auth.uid()) is null or not public.food_is_store_admin(p_store_id) then
    raise exception 'Sem permissão para ajustar estoque desta loja.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 0 or p_reason is null or length(trim(p_reason)) not between 1 and 160 or p_idempotency_key is null then
    raise exception 'Informe quantidade, motivo e identificador válidos.' using errcode = '22023';
  end if;
  select * into v_product from public.food_products where id = p_product_id and store_id = p_store_id and track_stock for update;
  if not found then
    raise exception 'Produto sem controle de estoque nesta loja.' using errcode = '22023';
  end if;
  perform 1 from public.food_stock_locations where id = p_location_id and store_id = p_store_id and active;
  if not found then
    raise exception 'Local de estoque inexistente ou inativo.' using errcode = '22023';
  end if;
  select * into v_existing from public.food_stock_location_movements where store_id = p_store_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.product_id <> p_product_id or v_existing.movement_type <> 'adjust'
       or v_existing.to_location_id <> p_location_id
       or v_existing.request_payload <> jsonb_build_object('quantity', p_quantity, 'reason', trim(p_reason)) then
      raise exception 'Identificador já usado por outra operação.' using errcode = '22023';
    end if;
    return jsonb_build_object('replayed', true);
  end if;
  select stock_quantity, stock_reserved_quantity into v_before, v_reserved
    from public.food_product_location_stock
   where product_id = p_product_id and location_id = p_location_id
   for update;
  if not found then
    raise exception 'Local de estoque não encontrado.' using errcode = '22023';
  end if;
  if p_quantity < v_reserved then
    raise exception 'O saldo não pode ficar abaixo das unidades reservadas.' using errcode = '22023';
  end if;
  update public.food_product_location_stock
     set stock_quantity = p_quantity, updated_at = now()
   where product_id = p_product_id and location_id = p_location_id;
  select sum(stock_quantity)::integer into v_total
    from public.food_product_location_stock
   where product_id = p_product_id;
  perform set_config('food.stock_location_sync', 'on', true);
  update public.food_products
     set stock_quantity = v_total,
         stock_status = case
           when stock_status = 'unavailable' then 'unavailable'
           when v_total - coalesce(stock_reserved_quantity, 0) <= 3 then 'low_stock'
           else 'available'
         end,
         availability_status = case
           when availability_status = 'unavailable' then 'unavailable'
           when v_total - coalesce(stock_reserved_quantity, 0) <= 0 and not coalesce(made_to_order, false) then 'sold_out'
           else 'available'
         end
   where id = p_product_id and store_id = p_store_id;
  perform set_config('food.stock_location_sync', v_previous_sync, true);
  insert into public.food_stock_location_movements(
    store_id, product_id, to_location_id, movement_type, quantity, request_payload, reason, idempotency_key, created_by
  ) values (
    p_store_id, p_product_id, p_location_id, 'adjust', abs(p_quantity - v_before),
    jsonb_build_object('quantity', p_quantity, 'reason', trim(p_reason)),
    trim(p_reason), p_idempotency_key, (select auth.uid())
  );
  return jsonb_build_object('stock_quantity', v_total, 'location_stock', p_quantity);
exception when others then
  perform set_config('food.stock_location_sync', v_previous_sync, true);
  raise;
end;
$$;

revoke all on function public.food_adjust_location_stock_v1(uuid, uuid, uuid, integer, text, uuid) from public, anon;
grant execute on function public.food_adjust_location_stock_v1(uuid, uuid, uuid, integer, text, uuid) to authenticated;

create or replace function public.food_reserve_product_inventory(
  p_product_id uuid,
  p_quantity integer,
  p_allow_future boolean default false
)
returns table(reserved_quantity integer, awaiting_restock boolean)
language plpgsql
security definer
set search_path = 'public', 'pg_temp'
as $$
declare
  v_product public.food_products%rowtype;
  v_available integer;
  v_reserved integer;
  v_location_id uuid;
  v_local_available integer;
begin
  if p_quantity is null or p_quantity < 1 then
    raise exception 'Quantidade de estoque inválida.';
  end if;

  select * into v_product
    from public.food_products
   where id = p_product_id
   for update;
  if not found then
    raise exception 'Produto não encontrado.';
  end if;

  if not v_product.track_stock then
    return query select 0, false;
    return;
  end if;

  begin
    v_location_id := nullif(current_setting('food.order_stock_location', true), '')::uuid;
  exception when others then
    raise exception 'Local de estoque inválido.';
  end;
  if v_location_id is null then
    select id into v_location_id
      from public.food_stock_locations
     where store_id = v_product.store_id and is_default;
  end if;
  select greatest(stock_quantity - stock_reserved_quantity, 0) into v_local_available
    from public.food_product_location_stock
   where product_id = p_product_id and location_id = v_location_id and store_id = v_product.store_id
   for update;
  if not found then
    raise exception 'Produto sem saldo no local selecionado.';
  end if;
  v_available := v_local_available;

  if v_available >= p_quantity then
    v_reserved := p_quantity;
    update public.food_products
       set stock_reserved_quantity = coalesce(stock_reserved_quantity, 0) + v_reserved,
           stock_status = case
             when stock_status = 'unavailable' then 'unavailable'
             when coalesce(stock_quantity, 0) - coalesce(stock_reserved_quantity, 0) - v_reserved <= 3 then 'low_stock'
             else 'available'
           end,
           availability_status = case
             when availability_status = 'unavailable' then 'unavailable'
             when coalesce(stock_quantity, 0) - coalesce(stock_reserved_quantity, 0) - v_reserved <= 0
                  and not coalesce(made_to_order, false) then 'sold_out'
             else 'available'
           end,
           updated_at = now()
     where id = p_product_id;
    return query select v_reserved, false;
    return;
  end if;

  if not p_allow_future then
    raise exception 'Estoque insuficiente para %.', v_product.name;
  end if;

  -- Encomenda futura compromete a quantidade inteira, mesmo sem físico.
  v_reserved := p_quantity;
  update public.food_products
     set stock_reserved_quantity = coalesce(stock_reserved_quantity, 0) + v_reserved,
         stock_status = case
           when stock_status = 'unavailable' then 'unavailable'
           when coalesce(stock_quantity, 0) - coalesce(stock_reserved_quantity, 0) - v_reserved <= 3 then 'low_stock'
           else 'available'
         end,
         availability_status = case
           when availability_status = 'unavailable' then 'unavailable'
           when coalesce(stock_quantity, 0) - coalesce(stock_reserved_quantity, 0) - v_reserved <= 0
                and not coalesce(made_to_order, false) then 'sold_out'
           else 'available'
         end,
         updated_at = now()
   where id = p_product_id;
  return query select v_reserved, true;
end;
$$;

create or replace function public.food_release_order_inventory(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = 'public', 'pg_temp'
as $$
declare
  v_order public.food_orders%rowtype;
  v_item record;
  v_location_id uuid;
  v_previous_location text;
begin
  select * into v_order from public.food_orders where id = p_order_id for update;
  if not found then return; end if;
  if v_order.inventory_status in ('committed', 'released', 'not_tracked') then return; end if;

  for v_item in
    select oi.id, oi.product_id, oi.inventory_reserved_quantity
      from public.food_order_items oi
     where oi.order_id = p_order_id
       and oi.inventory_reserved_quantity > 0
     for update
  loop
    select id into v_location_id
      from public.food_stock_locations
     where store_id = v_order.store_id
       and id = coalesce(
         v_order.stock_location_id,
         (select id from public.food_stock_locations where store_id = v_order.store_id and is_default)
       )
       and active;
    if v_location_id is null then
      raise exception 'Local de estoque indisponível.';
    end if;
    v_previous_location := current_setting('food.order_stock_location', true);
    perform set_config('food.order_stock_location', v_location_id::text, true);
    update public.food_products
       set stock_reserved_quantity = greatest(coalesce(stock_reserved_quantity, 0) - v_item.inventory_reserved_quantity, 0),
           stock_status = case
             when stock_status = 'unavailable' then 'unavailable'
             when not track_stock then 'available'
             when coalesce(stock_quantity, 0) - greatest(coalesce(stock_reserved_quantity, 0) - v_item.inventory_reserved_quantity, 0) <= 3 then 'low_stock'
             else 'available'
           end,
           availability_status = case
             when availability_status = 'unavailable' then 'unavailable'
             when track_stock
                  and coalesce(stock_quantity, 0) - greatest(coalesce(stock_reserved_quantity, 0) - v_item.inventory_reserved_quantity, 0) <= 0
                  and not coalesce(made_to_order, false) then 'sold_out'
             else 'available'
           end,
           updated_at = now()
     where id = v_item.product_id;
    perform set_config('food.order_stock_location', coalesce(v_previous_location, ''), true);
    update public.food_order_items
       set inventory_reserved_quantity = 0
     where id = v_item.id;
  end loop;

  update public.food_orders
     set inventory_status = 'released',
         updated_at = now()
   where id = p_order_id;
end;
$$;

-- 3. Transição transacional de regra de atendimento do produto:
--    'made_to_order' (Sob encomenda), 'in_stock' (Pronta entrega), 'hybrid' (Estoque + encomenda)
--    Trata com segurança saldos por local, reservas ativas, vendas presenciais abertas e saldo inicial/ajuste.
create or replace function public.food_set_product_fulfillment_mode_v1(
  p_store_id uuid,
  p_product_id uuid,
  p_mode text,
  p_production_days integer default 2,
  p_stock_quantity integer default null,
  p_idempotency_key uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.food_products%rowtype;
  v_made_to_order boolean;
  v_track_stock boolean;
  v_days integer;
  v_reserved integer;
  v_secondary_stock boolean;
  v_available integer;
  v_previous_sync text := coalesce(current_setting('food.stock_location_sync', true), '');
begin
  if (select auth.uid()) is null or not public.food_is_store_admin(p_store_id) then
    raise exception 'Sem permissão para alterar a regra de estoque/encomenda desta loja.' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('made_to_order', 'in_stock', 'hybrid') then
    raise exception 'Modo de atendimento inválido. Escolha sob encomenda, pronta entrega ou híbrido.' using errcode = '22023';
  end if;
  if p_stock_quantity is not null and (p_stock_quantity < 0 or p_stock_quantity > 2147483647) then
    raise exception 'Informe uma quantidade de estoque inteira e não negativa.' using errcode = '22023';
  end if;

  v_made_to_order := p_mode in ('made_to_order', 'hybrid');
  v_track_stock := p_mode in ('in_stock', 'hybrid');
  v_days := case
    when v_made_to_order then least(365, greatest(1, coalesce(p_production_days, 2)))
    else 0
  end;

  select * into v_product
    from public.food_products
   where id = p_product_id and store_id = p_store_id
   for update;
  if not found then
    raise exception 'Produto não encontrado nesta loja.' using errcode = '22023';
  end if;

  v_reserved := coalesce(v_product.stock_reserved_quantity, 0);

  if v_product.track_stock and not v_track_stock then
    if v_reserved > 0
       or exists (
         select 1 from public.food_product_location_stock
          where store_id = p_store_id and product_id = p_product_id and stock_reserved_quantity > 0
       )
       or exists (
         select 1 from public.food_order_items oi
         join public.food_orders o on o.id = oi.order_id
          where o.store_id = p_store_id and oi.product_id = p_product_id
            and o.status not in ('cancelled', 'delivered', 'picked_up')
            and coalesce(oi.inventory_reserved_quantity, 0) > 0
       ) then
      raise exception 'Este produto possui unidades reservadas em pedidos abertos. Conclua ou cancele os pedidos antes de desativar o controle de estoque.' using errcode = '23514';
    end if;

    select exists (
      select 1
        from public.food_product_location_stock b
        join public.food_stock_locations l on l.id = b.location_id and l.store_id = b.store_id
       where b.store_id = p_store_id
         and b.product_id = p_product_id
         and not l.is_default
         and b.stock_quantity <> 0
    ) into v_secondary_stock;

    if v_secondary_stock then
      raise exception 'Zere ou transfira os saldos dos locais secundários deste produto antes de mudar para somente sob encomenda.' using errcode = '23514';
    end if;

    if coalesce(v_product.stock_quantity, 0) > 0 then
      perform public.food_adjust_product_stock_v1(
        p_store_id,
        p_product_id,
        'set',
        0,
        'Mudança para produção sob encomenda',
        md5(coalesce(p_idempotency_key, gen_random_uuid())::text || ':zero')::uuid
      );
    end if;

    delete from public.food_product_location_stock
     where store_id = p_store_id and product_id = p_product_id;

    perform set_config('food.stock_location_sync', 'on', true);
    update public.food_products
       set made_to_order = v_made_to_order,
           track_stock = false,
           production_days = v_days,
           stock_quantity = null,
           stock_reserved_quantity = 0,
           stock_status = case when stock_status = 'unavailable' then 'unavailable' else 'available' end,
           availability_status = case when availability_status = 'unavailable' then 'unavailable' else 'available' end,
           updated_at = now()
     where id = p_product_id and store_id = p_store_id
     returning * into v_product;
    perform set_config('food.stock_location_sync', v_previous_sync, true);
  else
    -- Transição para controle de estoque (in_stock ou hybrid) ou ajuste entre eles
    update public.food_products
       set made_to_order = v_made_to_order,
           track_stock = true,
           production_days = v_days,
           stock_quantity = coalesce(stock_quantity, 0),
           updated_at = now()
     where id = p_product_id and store_id = p_store_id
     returning * into v_product;

    if p_stock_quantity is not null and p_stock_quantity <> coalesce(v_product.stock_quantity, 0) then
      perform public.food_adjust_product_stock_v1(
        p_store_id,
        p_product_id,
        'set',
        p_stock_quantity,
        case when v_made_to_order then 'Saldo inicial (estoque + encomenda)' else 'Saldo inicial de pronta entrega' end,
        coalesce(p_idempotency_key, gen_random_uuid())
      );
      select * into v_product
        from public.food_products
       where id = p_product_id and store_id = p_store_id;
    end if;

    v_available := coalesce(v_product.stock_quantity, 0) - coalesce(v_product.stock_reserved_quantity, 0);
    update public.food_products
       set stock_status = case
             when stock_status = 'unavailable' then 'unavailable'
             when v_available <= 3 then 'low_stock'
             else 'available'
           end,
           availability_status = case
             when availability_status = 'unavailable' then 'unavailable'
             when v_available <= 0 and not v_made_to_order then 'sold_out'
             else 'available'
           end,
           updated_at = now()
     where id = p_product_id and store_id = p_store_id
     returning * into v_product;
  end if;

  return jsonb_build_object(
    'id', v_product.id,
    'mode', p_mode,
    'made_to_order', v_product.made_to_order,
    'track_stock', v_product.track_stock,
    'production_days', v_product.production_days,
    'stock_quantity', v_product.stock_quantity,
    'stock_reserved_quantity', v_product.stock_reserved_quantity,
    'stock_status', v_product.stock_status,
    'availability_status', v_product.availability_status
  );
exception when others then
  perform set_config('food.stock_location_sync', v_previous_sync, true);
  raise;
end;
$$;

revoke all on function public.food_set_product_fulfillment_mode_v1(uuid, uuid, text, integer, integer, uuid) from public, anon;
grant execute on function public.food_set_product_fulfillment_mode_v1(uuid, uuid, text, integer, integer, uuid) to authenticated;

-- 4. Modelos externos MakerWorld: suporta regra de negócio (estoque vs. encomenda) no rascunho
--    e persiste next_review_on, metadata e costs em criações e revisões.
create or replace function food_modules_private.print_external_model(
  p_store uuid,
  p_product uuid,
  p_model jsonb,
  p_draft jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  oldrow public.food_print_external_models%rowtype;
  permission_value text;
  source text;
  draft_price numeric;
  draft_made_to_order boolean;
  draft_track_stock boolean;
  draft_days integer;
  draft_stock integer;
  review_date date;
begin
  if (select auth.uid()) is null
     or not coalesce(public.food_is_store_admin(p_store), false)
     or not coalesce(food_modules_private.food_modules_enabled(p_store, 'custom'), false)
     or not exists (select 1 from public.food_business_profiles where store_id = p_store and primary_segment = 'printing3d') then
    raise exception 'Importação indisponível nesta loja.' using errcode = '42501';
  end if;
  if p_product is null or p_model is null or jsonb_typeof(p_model) <> 'object' or octet_length(p_model::text) > 30000 then
    raise exception 'Revise os dados do modelo.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_product::text, 0));
  source := p_model->>'source_url';
  permission_value := coalesce(p_model->>'permission', 'unknown');
  if source is null or source !~ '^https://makerworld[.]com/([a-z]{2}/)?models/[0-9]+([-/]|$)' or source ~ '[?#@]' then
    raise exception 'Informe o link HTTPS do modelo no MakerWorld.';
  end if;

  select * into oldrow from public.food_print_external_models where product_id = p_product for update;
  if found then
    if oldrow.store_id <> p_store then
      raise exception 'Projeto de outra loja.' using errcode = '42501';
    end if;
    if p_draft is not null then
      if source <> oldrow.source_url or oldrow.import_hash <> md5(p_model::text || p_draft::text) then
        raise exception 'O identificador já pertence a um rascunho. Revise a ficha existente.';
      end if;
      return jsonb_build_object('id', p_product, 'duplicate', true);
    end if;
    if source <> oldrow.source_url then
      raise exception 'A origem do modelo deve ser preservada.';
    end if;
  else
    if p_draft is null or jsonb_typeof(p_draft) <> 'object' then
      raise exception 'Cadastre primeiro o rascunho importado.';
    end if;
    if length(trim(coalesce(p_draft->>'name', ''))) not between 2 and 200 or length(coalesce(p_draft->>'description', '')) > 4000 then
      raise exception 'Informe um nome próprio para o produto.';
    end if;
    if not exists (select 1 from public.food_categories where id = (p_draft->>'category')::uuid and store_id = p_store) then
      raise exception 'Categoria de outra loja ou inexistente.';
    end if;
    draft_price := (p_draft->>'price_cents')::numeric;
    if draft_price is null or draft_price::text in ('NaN', 'Infinity', '-Infinity') or draft_price < 0 or draft_price > 100000000 or trunc(draft_price) <> draft_price then
      raise exception 'Preço inicial inválido.';
    end if;

    draft_made_to_order := coalesce((p_draft->>'made_to_order')::boolean, true);
    draft_track_stock := coalesce((p_draft->>'track_stock')::boolean, false);
    if not draft_made_to_order and not draft_track_stock then
      draft_made_to_order := true;
    end if;
    draft_days := case
      when draft_made_to_order then least(365, greatest(1, coalesce((p_draft->>'production_days')::integer, 2)))
      else 0
    end;
    draft_stock := case
      when draft_track_stock then least(2147483647, greatest(0, coalesce((p_draft->>'stock_quantity')::integer, 0)))
      else null
    end;

    insert into public.food_products(
      id, store_id, category_id, name, slug, description, price, active,
      made_to_order, track_stock, production_days, stock_quantity,
      stock_status, availability_status
    ) values (
      p_product, p_store, (p_draft->>'category')::uuid, trim(p_draft->>'name'),
      'projeto-' || p_product::text, coalesce(p_draft->>'description', ''),
      draft_price / 100, false,
      draft_made_to_order, draft_track_stock, draft_days, draft_stock,
      case when draft_track_stock and coalesce(draft_stock, 0) <= 3 then 'low_stock' else 'available' end,
      case when draft_track_stock and coalesce(draft_stock, 0) <= 0 and not draft_made_to_order then 'sold_out' else 'available' end
    );
  end if;

  if permission_value <> 'confirmed'
     or not coalesce((p_model->>'own_images')::boolean, false)
     or not coalesce((p_model->>'price_reviewed')::boolean, false) then
    update public.food_products set active = false where id = p_product and store_id = p_store;
  end if;

  review_date := nullif(p_model->>'next_review_on', '')::date;

  insert into public.food_print_external_models(
    product_id, store_id, source_url, author, license_name, permission, evidence_url,
    attribution, own_images, price_reviewed, import_hash, reviewed_at, reviewed_by,
    next_review_on, metadata, costs
  ) values (
    p_product, p_store, source,
    coalesce(p_model->>'author', ''),
    coalesce(p_model->>'license_name', ''),
    permission_value,
    coalesce(p_model->>'evidence_url', ''),
    coalesce(p_model->>'attribution', ''),
    coalesce((p_model->>'own_images')::boolean, false),
    coalesce((p_model->>'price_reviewed')::boolean, false),
    coalesce(oldrow.import_hash, md5(p_model::text || coalesce(p_draft::text, ''))),
    case when permission_value = 'confirmed' then now() end,
    (select auth.uid()),
    review_date,
    nullif(p_model->'metadata', 'null'::jsonb),
    nullif(p_model->'costs', 'null'::jsonb)
  )
  on conflict (product_id) do update set
    author = excluded.author,
    license_name = excluded.license_name,
    permission = excluded.permission,
    evidence_url = excluded.evidence_url,
    attribution = excluded.attribution,
    own_images = excluded.own_images,
    price_reviewed = excluded.price_reviewed,
    reviewed_at = excluded.reviewed_at,
    reviewed_by = excluded.reviewed_by,
    next_review_on = excluded.next_review_on,
    metadata = coalesce(excluded.metadata, food_print_external_models.metadata),
    costs = coalesce(excluded.costs, food_print_external_models.costs),
    updated_at = now();

  return jsonb_build_object('id', p_product);
end $$;

revoke all on function food_modules_private.print_external_model(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function food_modules_private.print_external_model(uuid, uuid, jsonb, jsonb) to authenticated;

create or replace function food_modules_private.print_external_review(
  p_store uuid,
  p_product uuid,
  p_model jsonb,
  p_draft jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return food_modules_private.print_external_model(p_store, p_product, p_model, p_draft);
end $$;

revoke all on function food_modules_private.print_external_review(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function food_modules_private.print_external_review(uuid, uuid, jsonb, jsonb) to authenticated;

create or replace function public.food_print_external_model_v1(
  p_store uuid,
  p_product uuid,
  p_model jsonb,
  p_draft jsonb default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select food_modules_private.print_external_review(p_store, p_product, p_model, p_draft);
$$;

revoke all on function public.food_print_external_model_v1(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.food_print_external_model_v1(uuid, uuid, jsonb, jsonb) to authenticated;

-- 5. Produção 3D: integra entrada opcional de peças prontas no estoque do produto
--    ao concluir (p_action = 'finish') uma impressão classificada como 'catalog'
--    quando o lojista marca restock_catalog = true e o produto controla estoque.
create or replace function food_modules_private.print_command(
  p_store uuid,
  p_action text,
  p_data jsonb,
  p_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid;
  j public.food_print_jobs%rowtype;
  op food_modules_private.print_operations%rowtype;
  prod public.food_products%rowtype;
  result jsonb;
  obj uuid;
  kind text;
  product uuid;
  fingerprint text;
  metadata jsonb;
  costs jsonb;
  urgency integer;
  amount bigint;
  had_job boolean;
  restock_qty integer := 0;
begin
  select organization_id into org from public.food_module_stores where store_id = p_store;
  if (select auth.uid()) is null
     or org is null
     or not food_modules_private.food_modules_access(org, p_store, true)
     or not public.food_is_store_admin(p_store)
     or not food_modules_private.food_modules_enabled(p_store, 'custom')
     or not exists (select 1 from public.food_business_profiles where store_id = p_store and primary_segment = 'printing3d') then
    raise exception 'Sem acesso à produção 3D desta loja.' using errcode = '42501';
  end if;
  if p_key is null or jsonb_typeof(p_data) is distinct from 'object' then
    raise exception 'Dados inválidos.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('printing3d:' || p_store::text, 0));

  select * into op from food_modules_private.print_operations where store_id = p_store and key = p_key;
  if found then
    if op.action is distinct from p_action or op.payload_hash is distinct from md5(p_data::text) then
      raise exception 'Identificador já utilizado para outra operação.' using errcode = '23505';
    end if;
    return op.result || jsonb_build_object('duplicate', true);
  end if;

  if p_action = 'cost_defaults' then
    costs := food_modules_private.print_cost(p_data->'costs', 0);
    update public.food_module_settings
       set print_cost_defaults = costs - 'base_cents' - 'suggested_cents' - 'urgency_bps'
     where store_id = p_store;
    perform food_modules_private.food_modules_audit(p_store, 'printing3d.cost_defaults', p_store);
    result := jsonb_build_object('id', p_store);
    insert into food_modules_private.print_operations values (p_store, p_key, p_action, md5(p_data::text), result);
    return result;
  end if;

  if p_action = 'quote_save' then
    had_job := exists (
      select 1 from public.food_print_jobs
       where request_id = nullif(p_data->>'id', '')::uuid and store_id = p_store and retry_of is null
    );
  end if;

  if p_action = 'repeat' then
    select * into j from public.food_print_jobs where id = (p_data->>'id')::uuid and store_id = p_store for update;
    if not found or j.status <> 'completed' or j.revision is distinct from (p_data->>'revision')::integer then
      raise exception 'Atualize a impressão concluída antes de reimprimir.';
    end if;
    if exists (select 1 from public.food_print_jobs where retry_of = j.id and status in ('waiting', 'printing')) then
      raise exception 'Já existe uma reimpressão deste trabalho aguardando ou em andamento.';
    end if;
    perform food_modules_private.print_check_order(p_store, j.order_id);
    insert into public.food_print_jobs(
      store_id, organization_id, request_id, order_id, retry_of, description, quantity,
      plan, quote_snapshot, agreed_total_cents, classification, product_id, imported_metadata, created_by
    ) values (
      p_store, org, j.request_id, j.order_id, j.id, j.description, j.quantity,
      j.plan, j.quote_snapshot, j.agreed_total_cents, j.classification, j.product_id, j.imported_metadata, (select auth.uid())
    ) returning id into obj;
    result := jsonb_build_object('id', obj);
    insert into food_modules_private.print_operations values (p_store, p_key, p_action, md5(p_data::text), result);
    perform food_modules_private.food_modules_audit(p_store, 'printing3d.repeat', obj, jsonb_build_object('original_job', j.id));
    return result;
  end if;

  if p_action in ('job_save', 'job_classify') then
    obj := nullif(p_data->>'id', '')::uuid;
    if obj is not null then
      select * into j from public.food_print_jobs where id = obj and store_id = p_store for update;
      if not found or j.revision is distinct from (p_data->>'revision')::integer then
        raise exception 'Impressão alterada. Atualize a lista.';
      end if;
    end if;
    kind := coalesce(p_data->>'classification', j.classification, 'unclassified');
    product := case when kind = 'catalog' then nullif(p_data->>'product_id', '')::uuid else null end;
    if kind not in ('unclassified', 'catalog', 'custom', 'private') or (kind = 'catalog' and product is null) then
      raise exception 'Revise finalidade e produto.';
    end if;
    if product is not null and not exists (select 1 from public.food_products where id = product and store_id = p_store) then
      raise exception 'Produto de outra loja ou indisponível.';
    end if;
    if product is not null and exists (select 1 from public.food_product_recipes where product_id = product and store_id = p_store and active) then
      raise exception 'Este produto usa baixa por ficha técnica. Revise essa automação antes de associar uma produção com consumo próprio, para evitar débito duplicado.';
    end if;
    if kind = 'private' and (j.request_id is not null or nullif(p_data->>'order_id', '') is not null or (p_action = 'job_classify' and j.order_id is not null)) then
      raise exception 'Impressão vinculada a venda/orçamento não pode ser privada.';
    end if;
    if p_action = 'job_classify' then
      if obj is null or length(trim(coalesce(p_data->>'reason', ''))) < 3 then
        raise exception 'Informe impressão e motivo da alteração.';
      end if;
      update public.food_print_jobs
         set classification = kind,
             product_id = product,
             agreed_total_cents = case when kind = 'private' then null else agreed_total_cents end,
             revision = revision + 1
       where id = obj;
      perform food_modules_private.food_modules_audit(
        p_store,
        'printing3d.classify',
        obj,
        jsonb_build_object(
          'before', jsonb_build_object('classification', j.classification, 'product_id', j.product_id),
          'after', jsonb_build_object('classification', kind, 'product_id', product),
          'reason', left(trim(p_data->>'reason'), 500)
        )
      );
      result := jsonb_build_object('id', obj);
      insert into food_modules_private.print_operations values (p_store, p_key, p_action, md5(p_data::text), result);
      return result;
    end if;
    fingerprint := coalesce(nullif(p_data->>'source_fingerprint', ''), j.source_fingerprint);
    metadata := coalesce(nullif(p_data->'imported_metadata', 'null'), j.imported_metadata);
    if metadata is not null and (
      jsonb_typeof(metadata) is distinct from 'object'
      or octet_length(metadata::text) > 16000
      or coalesce(metadata->>'sha256', '') !~ '^[a-f0-9]{64}$'
      or coalesce(metadata->>'plate', '') !~ '^[A-Za-z0-9_-]{1,50}$'
    ) then
      raise exception 'Metadados de importação inválidos.';
    end if;
    if fingerprint is not null then
      if fingerprint !~ '^[a-f0-9]{64}:[A-Za-z0-9_-]{1,50}$'
         or jsonb_typeof(metadata) is distinct from 'object'
         or octet_length(metadata::text) > 16000
         or fingerprint is distinct from (metadata->>'sha256') || ':' || (metadata->>'plate') then
        raise exception 'Referência de importação inválida.';
      end if;
      if exists (select 1 from public.food_print_jobs where store_id = p_store and source_fingerprint = fingerprint and id is distinct from obj) then
        raise exception 'Este arquivo e mesa já foram importados. Abra o trabalho existente; para repetir a produção, crie uma nova tentativa ou impressão avulsa.' using errcode = '23505';
      end if;
    end if;
  end if;

  if p_action = 'finish' and coalesce((p_data->>'restock_catalog')::boolean, false) then
    select * into j from public.food_print_jobs where id = (p_data->>'id')::uuid and store_id = p_store for update;
    if not found then
      raise exception 'Impressão não encontrada.';
    end if;
    if j.classification is distinct from 'catalog' or j.product_id is null then
      raise exception 'A entrada automática em estoque só se aplica a impressões vinculadas a um produto do catálogo.';
    end if;
    select * into prod from public.food_products where id = j.product_id and store_id = p_store for update;
    if not found or not prod.track_stock then
      raise exception 'Ative o controle de estoque na peça antes de somar a produção no saldo de pronta entrega.';
    end if;
  end if;

  result := food_modules_private.print_command_base_20261127(p_store, p_action, p_data, p_key);
  obj := (result->>'id')::uuid;

  if p_action = 'job_save' then
    if jsonb_typeof(p_data->'quote') = 'object' then
      costs := food_modules_private.print_cost(p_data->'quote', 0);
    end if;
    amount := nullif(p_data->>'agreed_total_cents', '')::bigint;
    if amount < 0 or amount > 9007199254740991 then
      raise exception 'Preço inválido.';
    end if;
    update public.food_print_jobs
       set classification = kind,
           product_id = product,
           source_fingerprint = fingerprint,
           imported_metadata = metadata,
           quote_snapshot = coalesce(costs, quote_snapshot),
           agreed_total_cents = case
             when kind = 'private' then null
             when p_data ? 'agreed_total_cents' then amount
             else agreed_total_cents
           end
     where id = obj;
  elsif p_action = 'retry' then
    update public.food_print_jobs n
       set classification = o.classification,
           product_id = o.product_id,
           imported_metadata = o.imported_metadata
      from public.food_print_jobs o
     where n.id = obj and o.id = n.retry_of;
  elsif p_action = 'quote_save' then
    if jsonb_typeof(p_data->'quote') = 'object' then
      select case when coalesce((p_data->>'urgent')::boolean, false) then urgency_bps else 0 end
        into urgency
        from public.food_module_settings
       where store_id = p_store;
      costs := food_modules_private.print_cost(p_data->'quote', urgency);
      update public.food_custom_requests set quote = costs where id = obj and store_id = p_store;
    end if;
    if not had_job then
      update public.food_print_jobs
         set quote_snapshot = coalesce(costs, quote_snapshot),
             classification = 'custom'
       where request_id = obj and retry_of is null;
    end if;
  elsif p_action in ('finish', 'correct') then
    if p_action = 'finish'
       and coalesce((p_data->>'restock_catalog')::boolean, false)
       and (p_data->>'outcome') = 'completed'
       and coalesce((p_data->>'pieces')::integer, 0) > 0 then
      select * into j from public.food_print_jobs where id = obj and store_id = p_store;
      restock_qty := (p_data->>'pieces')::integer;
      perform public.food_adjust_product_stock_v1(
        p_store,
        j.product_id,
        'add',
        restock_qty,
        left('Produção 3D concluída · ' || coalesce(j.description, 'Lote'), 160),
        md5(p_key::text || ':restock')::uuid
      );
      result := result || jsonb_build_object('restocked_pieces', restock_qty);
      update food_modules_private.print_operations
         set result = result
       where store_id = p_store and key = p_key;
    end if;

    update public.food_print_records r
       set material_cost_cents = (
             select round(-coalesce(sum(m.total_cost), 0) * 100)
               from public.food_inventory_movements m
              where m.store_id = p_store
                and m.source_type = 'printing3d'
                and m.source_reference = obj::text
           ),
           restocked_pieces = case
             when p_action = 'finish' then restock_qty
             else r.restocked_pieces
           end
     where r.job_id = obj
       and r.revision = (select revision from public.food_print_jobs where id = obj);
  end if;

  return result;
end $$;

revoke all on function food_modules_private.print_command(uuid, text, jsonb, uuid) from public, anon;
grant execute on function food_modules_private.print_command(uuid, text, jsonb, uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

-- printing3d / sociedade: divisão automática por pedido (faturamento)
-- Modelo padrão: 25% Sócio 1, 25% Sócio 2, 30% Empresa e 20% ajuda de custo de filamento para quem imprimiu.
-- Suporta 1 ou mais sócios imprimindo o mesmo pedido (ex.: os 2 sócios dividem a ajuda de filamento).
-- Preserva compatibilidade com lojas existentes no modo monthly_profit.

alter table public.food_print_partnership
  add column if not exists split_mode text not null default 'monthly_profit',
  add column if not exists filament_allowance_bps integer not null default 2000;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'food_print_partnership_split_mode_check'
      and conrelid = 'public.food_print_partnership'::regclass
  ) then
    alter table public.food_print_partnership
      add constraint food_print_partnership_split_mode_check
      check (split_mode in ('monthly_profit', 'order_revenue'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'food_print_partnership_filament_allowance_bps_check'
      and conrelid = 'public.food_print_partnership'::regclass
  ) then
    alter table public.food_print_partnership
      add constraint food_print_partnership_filament_allowance_bps_check
      check (filament_allowance_bps between 0 and 10000);
  end if;
end $$;

-- Atualiza o guard para considerar ajuda de custo de filamento quando split_mode = 'order_revenue'.
create or replace function public.food_print_partnership_shares_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s uuid := coalesce(new.store_id, old.store_id);
  v_split_mode text := 'monthly_profit';
  v_reserve integer := 0;
  v_filament integer := 0;
  v_partners integer := 0;
  v_total integer := 0;
begin
  select coalesce(split_mode, 'monthly_profit'),
         coalesce(company_reserve_bps, 0),
         coalesce(filament_allowance_bps, 0)
    into v_split_mode, v_reserve, v_filament
    from public.food_print_partnership
   where store_id = s;

  select coalesce(sum(share_bps), 0)
    into v_partners
    from public.food_print_partners
   where store_id = s and active;

  v_total := v_reserve + v_partners + case when v_split_mode = 'order_revenue' then v_filament else 0 end;
  if v_total > 10000 then
    raise exception 'A soma dos percentuais dos sócios, empresa e ajuda de filamento não pode passar de 100%%.';
  end if;
  return null;
end $$;
revoke all on function public.food_print_partnership_shares_guard() from public, anon, authenticated;

alter table public.food_orders
  add column if not exists printed_by_partner_id uuid,
  add column if not exists printed_by_partner_ids uuid[] not null default '{}',
  add column if not exists printed_by_partner_name text,
  add column if not exists printed_at timestamptz,
  add column if not exists partner_split_snapshot jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'food_orders_printed_partner_store_fk'
      and conrelid = 'public.food_orders'::regclass
  ) then
    alter table public.food_orders
      add constraint food_orders_printed_partner_store_fk
      foreign key (printed_by_partner_id, store_id)
      references public.food_print_partners(id, store_id)
      on delete set null (printed_by_partner_id);
  end if;
end $$;

create index if not exists food_orders_store_printed_partner_idx
  on public.food_orders(store_id, printed_by_partner_id)
  where printed_by_partner_id is not null;

-- Calcula o snapshot determinístico em centavos da divisão de faturamento de um pedido.
-- Quando mais de um sócio imprime o pedido, a ajuda de custo de filamento é dividida igualmente entre eles.
create or replace function public.food_build_order_partner_split_v1(
  p_store_id uuid,
  p_total numeric,
  p_printed_partner_ids uuid[]
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_settings public.food_print_partnership%rowtype;
  v_total_cents bigint := greatest(0, round(coalesce(p_total, 0) * 100)::bigint);
  v_reserve_bps integer := 0;
  v_filament_bps integer := 0;
  v_split_mode text := 'order_revenue';
  v_sum_bps integer := 0;
  v_company_cents bigint := 0;
  v_filament_cents bigint := 0;
  v_partners_json jsonb := '[]'::jsonb;
  v_printer_ids uuid[];
  v_printer_names text;
  v_printers_count integer := 0;
begin
  select * into v_settings
    from public.food_print_partnership
   where store_id = p_store_id;

  if not found or not coalesce(v_settings.enabled, false) then
    raise exception 'Ative o modo sociedade nesta loja antes de atribuir a impressão a um sócio.';
  end if;

  select array_agg(p.id order by p.sort_order asc, p.name asc, p.id asc),
         string_agg(p.name, ' + ' order by p.sort_order asc, p.name asc, p.id asc)
    into v_printer_ids, v_printer_names
    from public.food_print_partners p
   where p.store_id = p_store_id
     and p.active
     and p.id = any(coalesce(p_printed_partner_ids, '{}'));

  v_printers_count := coalesce(array_length(v_printer_ids, 1), 0);
  if v_printers_count = 0 then
    raise exception 'Sócio de impressão não encontrado ou inativo nesta loja.';
  end if;

  v_split_mode := coalesce(v_settings.split_mode, 'order_revenue');
  v_reserve_bps := coalesce(v_settings.company_reserve_bps, 0);
  v_filament_bps := case
    when v_split_mode = 'order_revenue' then coalesce(v_settings.filament_allowance_bps, 0)
    else 0
  end;

  select v_reserve_bps + v_filament_bps + coalesce(sum(share_bps), 0)
    into v_sum_bps
    from public.food_print_partners
   where store_id = p_store_id and active;

  with raw_buckets as (
    select 'company'::text as bucket_type,
           'company'::text as bucket_id,
           'Empresa'::text as label,
           v_reserve_bps as bps,
           1 as priority,
           -1 as sort_order
    union all
    select 'filament'::text as bucket_type,
           'filament'::text as bucket_id,
           v_printer_names as label,
           v_filament_bps as bps,
           2 as priority,
           -1 as sort_order
    union all
    select 'partner'::text as bucket_type,
           p.id::text as bucket_id,
           p.name as label,
           p.share_bps as bps,
           3 as priority,
           p.sort_order as sort_order
      from public.food_print_partners p
     where p.store_id = p_store_id
       and p.active
  ),
  calc as (
    select bucket_type,
           bucket_id,
           label,
           bps,
           priority,
           sort_order,
           case
             when v_sum_bps = 10000 then (v_total_cents * bps) / 10000
             else round(((v_total_cents * bps)::numeric) / 10000)::bigint
           end as base_cents,
           (v_total_cents * bps) % 10000 as rem
      from raw_buckets
  ),
  diff_cte as (
    select case
             when v_sum_bps = 10000 then greatest(0::bigint, v_total_cents - coalesce(sum(base_cents), 0))
             else 0::bigint
           end as extra_cents
      from calc
  ),
  ranked as (
    select c.*,
           row_number() over (order by c.rem desc, c.priority asc, c.sort_order asc, c.bucket_id asc) as rn,
           d.extra_cents
      from calc c
      cross join diff_cte d
  ),
  allocated as (
    select bucket_type,
           bucket_id,
           label,
           bps,
           sort_order,
           base_cents + case when rn <= extra_cents then 1 else 0 end as final_cents
      from ranked
  ),
  filament_total as (
    select coalesce((select final_cents from allocated where bucket_type = 'filament'), 0) as cents
  ),
  printer_ranks as (
    select a.bucket_id,
           row_number() over (order by a.sort_order asc, a.label asc, a.bucket_id asc) as printer_rn
      from allocated a
     where a.bucket_type = 'partner'
       and a.bucket_id = any(select id::text from unnest(v_printer_ids) as id)
  ),
  partner_alloc as (
    select a.bucket_id,
           a.label,
           a.bps,
           a.sort_order,
           a.final_cents as base_cents,
           (pr.printer_rn is not null) as is_printed,
           case
             when pr.printer_rn is null then 0::bigint
             else (ft.cents / v_printers_count)
                + case when pr.printer_rn <= (ft.cents % v_printers_count) then 1 else 0 end
           end as filament_cents
      from allocated a
      cross join filament_total ft
      left join printer_ranks pr on pr.bucket_id = a.bucket_id
     where a.bucket_type = 'partner'
  )
  select coalesce((select final_cents from allocated where bucket_type = 'company'), 0),
         (select cents from filament_total),
         coalesce(
           (
             select jsonb_agg(
               jsonb_build_object(
                 'partner_id', pa.bucket_id,
                 'name', pa.label,
                 'share_bps', pa.bps,
                 'base_cents', pa.base_cents,
                 'filament_cents', pa.filament_cents,
                 'total_cents', pa.base_cents + pa.filament_cents,
                 'printed', pa.is_printed
               )
               order by pa.sort_order asc, pa.label asc, pa.bucket_id asc
             )
             from partner_alloc pa
           ),
           '[]'::jsonb
         )
    into v_company_cents, v_filament_cents, v_partners_json;

  return jsonb_build_object(
    'mode', v_split_mode,
    'total_cents', v_total_cents,
    'printed_by_partner_id', v_printer_ids[1],
    'printed_by_partner_ids', to_jsonb(v_printer_ids),
    'printed_by_partner_name', v_printer_names,
    'company_reserve_bps', v_reserve_bps,
    'company_cents', v_company_cents,
    'filament_allowance_bps', v_filament_bps,
    'filament_allowance_cents', v_filament_cents,
    'partners', v_partners_json
  );
end $$;
revoke all on function public.food_build_order_partner_split_v1(uuid, numeric, uuid[]) from public, anon;
grant execute on function public.food_build_order_partner_split_v1(uuid, numeric, uuid[]) to authenticated;

-- Sobrecarga de compatibilidade para chamadas com um único uuid.
create or replace function public.food_build_order_partner_split_v1(
  p_store_id uuid,
  p_total numeric,
  p_printed_partner_id uuid
) returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select public.food_build_order_partner_split_v1(
    p_store_id,
    p_total,
    case when p_printed_partner_id is null then '{}'::uuid[] else array[p_printed_partner_id] end
  );
$$;
revoke all on function public.food_build_order_partner_split_v1(uuid, numeric, uuid) from public, anon;
grant execute on function public.food_build_order_partner_split_v1(uuid, numeric, uuid) to authenticated;

-- Finaliza a impressão de um pedido para entrega/retirada atribuindo 1 ou mais sócios responsáveis e gravando o split.
drop function if exists public.food_complete_printing_order_v1(uuid, uuid, uuid, text);
create or replace function public.food_complete_printing_order_v1(
  p_store_id uuid,
  p_order_id uuid,
  p_partner_id uuid,
  p_next_status text default 'ready',
  p_partner_ids uuid[] default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.food_orders%rowtype;
  v_requested_ids uuid[];
  v_valid_ids uuid[];
  v_valid_names text;
  v_snapshot jsonb;
  v_target_status text;
begin
  if auth.uid() is null
     or not coalesce(public.food_is_store_admin(p_store_id), false)
     or exists (
       select 1
         from public.food_store_users
        where user_id = auth.uid()
          and store_id = p_store_id
          and must_change_password
     )
  then
    raise exception 'Sem permissão para atualizar pedidos desta loja.' using errcode = '42501';
  end if;

  if p_next_status is not null and p_next_status not in ('ready', 'out_for_delivery', 'picked_up', 'delivered') then
    raise exception 'Status inválido para finalizar impressão.';
  end if;

  select * into v_order
    from public.food_orders
   where id = p_order_id
     and store_id = p_store_id
   for update;

  if not found then
    raise exception 'Pedido não encontrado nesta loja.';
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'Pedidos cancelados não podem receber divisão de impressão.';
  end if;

  v_requested_ids := coalesce(
    nullif(p_partner_ids, '{}'),
    case when p_partner_id is not null then array[p_partner_id] else '{}'::uuid[] end
  );

  if coalesce(array_length(v_requested_ids, 1), 0) = 0 then
    raise exception 'Selecione ao menos um sócio que imprimiu o pedido.';
  end if;

  select array_agg(p.id order by p.sort_order asc, p.name asc, p.id asc),
         string_agg(p.name, ' + ' order by p.sort_order asc, p.name asc, p.id asc)
    into v_valid_ids, v_valid_names
    from public.food_print_partners p
   where p.store_id = p_store_id
     and p.active
     and p.id = any(v_requested_ids);

  if coalesce(array_length(v_valid_ids, 1), 0) = 0
     or exists (
       select 1
         from unnest(v_requested_ids) as req(id)
        where not (req.id = any(coalesce(v_valid_ids, '{}')))
     )
  then
    raise exception 'Sócio de impressão não encontrado ou inativo nesta loja.';
  end if;

  v_snapshot := public.food_build_order_partner_split_v1(p_store_id, v_order.total, v_valid_ids);
  v_target_status := coalesce(p_next_status, v_order.status);

  update public.food_orders
     set status = v_target_status,
         printed_by_partner_id = v_valid_ids[1],
         printed_by_partner_ids = v_valid_ids,
         printed_by_partner_name = v_valid_names,
         printed_at = coalesce(printed_at, now()),
         partner_split_snapshot = v_snapshot,
         updated_at = now()
   where id = v_order.id
     and store_id = p_store_id
   returning * into v_order;

  return jsonb_build_object(
    'order_id', v_order.id,
    'status', v_order.status,
    'printed_by_partner_id', v_order.printed_by_partner_id,
    'printed_by_partner_ids', to_jsonb(v_order.printed_by_partner_ids),
    'printed_by_partner_name', v_order.printed_by_partner_name,
    'printed_at', v_order.printed_at,
    'partner_split_snapshot', v_order.partner_split_snapshot
  );
end $$;
revoke all on function public.food_complete_printing_order_v1(uuid, uuid, uuid, text, uuid[]) from public, anon;
grant execute on function public.food_complete_printing_order_v1(uuid, uuid, uuid, text, uuid[]) to authenticated;

-- Mantém o snapshot atualizado se o total do pedido já atribuído for alterado antes da entrega.
create or replace function public.food_refresh_order_partner_split_on_total() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  v_ids := coalesce(
    nullif(new.printed_by_partner_ids, '{}'),
    case when new.printed_by_partner_id is not null then array[new.printed_by_partner_id] else '{}'::uuid[] end
  );

  if coalesce(array_length(v_ids, 1), 0) > 0
     and new.status <> 'cancelled'
     and new.total is distinct from old.total
  then
    if exists (
      select 1 from public.food_print_partnership
       where store_id = new.store_id and enabled
    ) and exists (
      select 1 from public.food_print_partners
       where id = any(v_ids) and store_id = new.store_id and active
    ) then
      new.partner_split_snapshot := public.food_build_order_partner_split_v1(
        new.store_id,
        new.total,
        v_ids
      );
    end if;
  end if;
  return new;
end $$;
revoke all on function public.food_refresh_order_partner_split_on_total() from public, anon;

drop trigger if exists food_orders_refresh_partner_split_trg on public.food_orders;
create trigger food_orders_refresh_partner_split_trg
  before update of total on public.food_orders
  for each row execute function public.food_refresh_order_partner_split_on_total();

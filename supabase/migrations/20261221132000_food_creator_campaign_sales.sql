-- shared_future: anonymous campaign attribution through the existing order and payment flow.
begin;

create table food_marketing_private.order_campaigns (
  order_id uuid primary key references public.food_orders(id) on delete cascade,
  store_id uuid not null references public.food_stores(id) on delete cascade,
  campaign_id uuid,
  confirmed_once boolean not null default false,
  foreign key (campaign_id, store_id) references public.food_creator_campaigns(id, store_id) on delete set null (campaign_id)
);
create index food_campaign_orders_store_idx on food_marketing_private.order_campaigns(store_id, campaign_id);
alter table food_marketing_private.order_campaigns enable row level security;
revoke all on food_marketing_private.order_campaigns from public, anon, authenticated;

create function public.food_create_public_order_with_campaign_v1(payload jsonb)
returns table(order_id uuid, order_number bigint, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  store_id_arg uuid := (payload->>'store_id')::uuid;
  request_id_arg uuid := (payload->>'public_request_id')::uuid;
  campaign_id_arg uuid;
  existing boolean;
  created record;
begin
  -- Keep attribution in the same transaction as checkout, including retries.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('campaign-checkout:' || store_id_arg::text || ':' || request_id_arg::text, 0));
  select exists (
    select 1 from public.food_orders o where o.store_id = store_id_arg and o.public_request_id = request_id_arg
  ) into existing;

  for created in select * from public.food_create_public_order_with_receipt_v1(payload - 'campaign_id') loop
    if not existing and food_business_private.module_enabled(store_id_arg, 'creator') then
      select c.id into campaign_id_arg from public.food_creator_campaigns c
      where c.store_id = store_id_arg and c.id::text = lower(payload->>'campaign_id')
        and c.status = 'active'
        and (c.starts_at is null or c.starts_at <= now())
        and (c.ends_at is null or c.ends_at >= now())
      for key share;

      insert into food_marketing_private.order_campaigns (order_id, store_id, campaign_id, confirmed_once)
      select o.id, o.store_id, campaign_id_arg, o.payment_status = 'paid'
      from public.food_orders o where o.id = created.order_id and o.store_id = store_id_arg
      on conflict on constraint order_campaigns_pkey do nothing;
    end if;
    return query select created.order_id, created.order_number, created.order_total;
  end loop;
end;
$$;
revoke all on function public.food_create_public_order_with_campaign_v1(jsonb) from public, anon, authenticated;
grant execute on function public.food_create_public_order_with_campaign_v1(jsonb) to service_role;

create function food_marketing_private.remember_confirmed_order()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update food_marketing_private.order_campaigns set confirmed_once = true
  where order_id = new.id and store_id = new.store_id and not confirmed_once;
  return new;
end;
$$;
create trigger food_campaign_remember_confirmed_order
after update of payment_status on public.food_orders
for each row when (new.payment_status = 'paid' and old.payment_status is distinct from new.payment_status)
execute function food_marketing_private.remember_confirmed_order();

create function public.food_campaign_sales_v1(p_store uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare visits jsonb;
begin
  visits := food_marketing_private.report(p_store, p_from, p_to);
  return visits || (
    with totals as (
      select a.campaign_id,
        count(*) filter (where o.payment_status = 'paid' and o.status <> 'cancelled') as paid,
        count(*) filter (where a.confirmed_once and (o.payment_status <> 'paid' or o.status = 'cancelled')) as reversed,
        coalesce(sum(o.total) filter (where o.payment_status = 'paid' and o.status <> 'cancelled'), 0) as revenue,
        count(*) as orders
      from public.food_orders o
      left join food_marketing_private.order_campaigns a on a.order_id = o.id and a.store_id = o.store_id
      where o.store_id = p_store and o.created_at >= p_from and o.created_at < p_to
      group by a.campaign_id
    )
    select jsonb_build_object(
      'scope', 'checkout_campaign', 'attributed_orders', coalesce((select sum(orders) from totals where campaign_id is not null), 0),
      'unattributed_orders', coalesce((select orders from totals where campaign_id is null), 0),
      'unattributed_paid', coalesce((select paid from totals where campaign_id is null), 0),
      'items', coalesce((
        select jsonb_agg(item || jsonb_build_object(
          'paid', coalesce(t.paid, 0), 'reversed', coalesce(t.reversed, 0), 'revenue', coalesce(t.revenue, 0)
        ) order by position)
        from jsonb_array_elements(visits->'items') with ordinality as s(item, position)
        left join totals t on t.campaign_id = (item->>'id')::uuid
      ), '[]'::jsonb)
    )
  );
end;
$$;
revoke all on function public.food_campaign_sales_v1(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.food_campaign_sales_v1(uuid, timestamptz, timestamptz) to authenticated;

notify pgrst, 'reload schema';
commit;

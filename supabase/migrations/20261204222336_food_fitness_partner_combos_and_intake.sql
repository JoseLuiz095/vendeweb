-- food vertical (Fitness + Nutrição): parceria entre lojas, combos com divisão,
-- vitrine express e ficha de cadastro por botões.
-- Aditivo: não altera tabelas do FloriWeb e não muda preços de assinaturas SaaS.
begin;

create table if not exists public.food_fitness_partner_links (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.food_stores(id) on delete cascade,
  partner_store_id uuid references public.food_stores(id) on delete set null,
  partner_user_id uuid references auth.users(id) on delete set null,
  partner_role text not null default 'nutrition' check (partner_role in ('nutrition', 'training')),
  partner_name text not null check (length(trim(partner_name)) between 2 and 120),
  council text not null default 'CRN' check (council in ('CRN', 'CREF', 'OUTRO')),
  registration text not null default '' check (length(registration) <= 50),
  whatsapp text not null default '' check (length(whatsapp) <= 30),
  pix_key text not null default '' check (length(pix_key) <= 140),
  default_split_bps integer not null default 5000 check (default_split_bps between 0 and 10000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, store_id)
);

create index if not exists food_fitness_partner_links_store_idx
  on public.food_fitness_partner_links(store_id, active);
create index if not exists food_fitness_partner_links_partner_store_idx
  on public.food_fitness_partner_links(partner_store_id);
create index if not exists food_fitness_partner_links_partner_user_idx
  on public.food_fitness_partner_links(partner_user_id);

create table if not exists public.food_fitness_combo_orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.food_stores(id) on delete cascade,
  partner_link_id uuid,
  partner_store_id uuid references public.food_stores(id) on delete set null,
  client_id uuid,
  offer_id uuid,
  package_kind text not null check (package_kind in ('combo', 'training', 'nutrition')),
  package_title text not null check (length(trim(package_title)) between 2 and 140),
  student_name text not null check (length(trim(student_name)) between 2 and 120),
  student_phone text not null default '' check (length(student_phone) <= 30),
  goal_tag text not null default '' check (length(goal_tag) <= 60),
  total_cents integer not null check (total_cents >= 0 and total_cents <= 100000000),
  store_share_cents integer not null check (store_share_cents >= 0),
  partner_share_cents integer not null check (partner_share_cents >= 0),
  origin text not null default 'quick_sale' check (origin in ('quick_sale', 'express_storefront')),
  payment_method text not null default 'pix' check (payment_method in ('pix', 'cash', 'card')),
  payment_state text not null default 'pending' check (payment_state in ('pending', 'paid', 'cancelled')),
  payout_state text not null default 'not_applicable' check (payout_state in ('not_applicable', 'pending', 'transferred')),
  training_state text not null default 'pending' check (training_state in ('not_included', 'pending', 'delivered')),
  nutrition_state text not null default 'pending' check (nutrition_state in ('not_included', 'pending', 'delivered')),
  request_key text not null check (length(trim(request_key)) between 8 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint food_fitness_combo_orders_split_sum check (store_share_cents + partner_share_cents = total_cents),
  unique (store_id, request_key),
  foreign key (partner_link_id, store_id) references public.food_fitness_partner_links(id, store_id),
  foreign key (client_id, store_id) references public.food_business_clients(id, store_id),
  foreign key (offer_id, store_id) references public.food_fitness_offers(id, store_id)
);

create index if not exists food_fitness_combo_orders_store_idx
  on public.food_fitness_combo_orders(store_id, created_at desc);
create index if not exists food_fitness_combo_orders_partner_store_idx
  on public.food_fitness_combo_orders(partner_store_id, created_at desc);
create index if not exists food_fitness_combo_orders_partner_link_idx
  on public.food_fitness_combo_orders(partner_link_id, store_id);
create index if not exists food_fitness_combo_orders_client_idx
  on public.food_fitness_combo_orders(client_id, store_id);
create index if not exists food_fitness_combo_orders_offer_idx
  on public.food_fitness_combo_orders(offer_id, store_id);
create index if not exists food_fitness_combo_orders_created_by_idx
  on public.food_fitness_combo_orders(created_by);

create table if not exists public.food_fitness_student_intake (
  store_id uuid not null references public.food_stores(id) on delete cascade,
  client_id uuid not null,
  student_user_id uuid references auth.users(id) on delete set null,
  primary_goal text not null default '' check (length(primary_goal) <= 80),
  experience_level text not null default '' check (length(experience_level) <= 80),
  weekly_days integer check (weekly_days is null or weekly_days between 1 and 7),
  joint_cares text[] not null default '{}',
  dietary_tags text[] not null default '{}',
  routine_meals text[] not null default '{}',
  water_cups_goal integer not null default 8 check (water_cups_goal between 1 and 30),
  short_note text not null default '' check (length(short_note) <= 500),
  updated_by_role text not null default 'professional' check (updated_by_role in ('professional', 'student')),
  updated_at timestamptz not null default now(),
  primary key (store_id, client_id),
  foreign key (client_id, store_id) references public.food_business_clients(id, store_id)
);

create index if not exists food_fitness_student_intake_user_idx
  on public.food_fitness_student_intake(student_user_id);
create index if not exists food_fitness_student_intake_client_idx
  on public.food_fitness_student_intake(client_id, store_id);

alter table public.food_fitness_partner_links enable row level security;
alter table public.food_fitness_combo_orders enable row level security;
alter table public.food_fitness_student_intake enable row level security;

revoke all on public.food_fitness_partner_links, public.food_fitness_combo_orders, public.food_fitness_student_intake from public, anon;
grant select, insert, update, delete on public.food_fitness_partner_links, public.food_fitness_combo_orders, public.food_fitness_student_intake to authenticated;

create policy food_fitness_partner_links_select
  on public.food_fitness_partner_links
  for select
  to authenticated
  using (
    public.food_is_store_admin(store_id)
    or (partner_store_id is not null and public.food_is_store_admin(partner_store_id))
    or partner_user_id = (select auth.uid())
  );

create policy food_fitness_partner_links_insert
  on public.food_fitness_partner_links
  for insert
  to authenticated
  with check (public.food_is_store_admin(store_id));

create policy food_fitness_partner_links_update
  on public.food_fitness_partner_links
  for update
  to authenticated
  using (public.food_is_store_admin(store_id))
  with check (public.food_is_store_admin(store_id));

create policy food_fitness_partner_links_delete
  on public.food_fitness_partner_links
  for delete
  to authenticated
  using (public.food_is_store_admin(store_id));

create policy food_fitness_combo_orders_select
  on public.food_fitness_combo_orders
  for select
  to authenticated
  using (
    public.food_is_store_admin(store_id)
    or (partner_store_id is not null and public.food_is_store_admin(partner_store_id))
    or (
      partner_link_id is not null
      and exists (
        select 1 from public.food_fitness_partner_links pl
        where pl.id = partner_link_id
          and pl.store_id = food_fitness_combo_orders.store_id
          and pl.active
          and pl.partner_user_id = (select auth.uid())
      )
    )
  );

create policy food_fitness_combo_orders_insert
  on public.food_fitness_combo_orders
  for insert
  to authenticated
  with check (public.food_is_store_admin(store_id));

create policy food_fitness_combo_orders_update
  on public.food_fitness_combo_orders
  for update
  to authenticated
  using (public.food_is_store_admin(store_id))
  with check (public.food_is_store_admin(store_id));

create policy food_fitness_combo_orders_delete
  on public.food_fitness_combo_orders
  for delete
  to authenticated
  using (public.food_is_store_admin(store_id));

create policy food_fitness_student_intake_select
  on public.food_fitness_student_intake
  for select
  to authenticated
  using (
    public.food_is_store_admin(store_id)
    or exists (
      select 1 from public.food_fitness_students st
      where st.store_id = food_fitness_student_intake.store_id
        and st.client_id = food_fitness_student_intake.client_id
        and st.user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.food_fitness_combo_orders co
      where co.store_id = food_fitness_student_intake.store_id
        and co.client_id = food_fitness_student_intake.client_id
        and co.payment_state <> 'cancelled'
        and (
          (co.partner_store_id is not null and public.food_is_store_admin(co.partner_store_id))
          or (
            co.partner_link_id is not null
            and exists (
              select 1 from public.food_fitness_partner_links pl
              where pl.id = co.partner_link_id
                and pl.store_id = co.store_id
                and pl.active
                and pl.partner_user_id = (select auth.uid())
            )
          )
        )
    )
  );

create policy food_fitness_student_intake_insert
  on public.food_fitness_student_intake
  for insert
  to authenticated
  with check (
    public.food_is_store_admin(store_id)
    or exists (
      select 1 from public.food_fitness_students st
      where st.store_id = food_fitness_student_intake.store_id
        and st.client_id = food_fitness_student_intake.client_id
        and st.user_id = (select auth.uid())
    )
  );

create policy food_fitness_student_intake_update
  on public.food_fitness_student_intake
  for update
  to authenticated
  using (
    public.food_is_store_admin(store_id)
    or exists (
      select 1 from public.food_fitness_students st
      where st.store_id = food_fitness_student_intake.store_id
        and st.client_id = food_fitness_student_intake.client_id
        and st.user_id = (select auth.uid())
    )
  )
  with check (
    public.food_is_store_admin(store_id)
    or exists (
      select 1 from public.food_fitness_students st
      where st.store_id = food_fitness_student_intake.store_id
        and st.client_id = food_fitness_student_intake.client_id
        and st.user_id = (select auth.uid())
    )
  );

create policy food_fitness_student_intake_delete
  on public.food_fitness_student_intake
  for delete
  to authenticated
  using (public.food_is_store_admin(store_id));

create or replace function public.food_fitness_express_lead_order_v1(
  p_store uuid,
  p_offer_id uuid,
  p_student_name text,
  p_student_phone text,
  p_goal_tag text default '',
  p_request_key text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_offer public.food_fitness_offers%rowtype;
  v_existing public.food_fitness_combo_orders%rowtype;
  v_partner public.food_fitness_partner_links%rowtype;
  v_kind text;
  v_total integer;
  v_partner_cents integer := 0;
  v_store_cents integer;
  v_training_state text;
  v_nutrition_state text;
  v_payout_state text;
  v_clean_name text := trim(coalesce(p_student_name, ''));
  v_clean_phone text := trim(coalesce(p_student_phone, ''));
  v_clean_key text := trim(coalesce(p_request_key, ''));
  v_digits text := regexp_replace(coalesce(p_student_phone, ''), '\D', '', 'g');
  v_order_id uuid;
begin
  if p_store is null or p_offer_id is null then
    raise exception 'Loja e oferta são obrigatórias.' using errcode = '22023';
  end if;
  if length(v_clean_name) < 2 or length(v_clean_name) > 120 then
    raise exception 'Informe seu nome para registrar o pedido.' using errcode = '22023';
  end if;
  if length(v_digits) < 8 or length(v_clean_phone) > 30 then
    raise exception 'Informe um WhatsApp válido para contato.' using errcode = '22023';
  end if;
  if length(v_clean_key) < 8 or length(v_clean_key) > 100 then
    raise exception 'Chave de pedido inválida.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('food-fitness-express:' || p_store::text || ':' || v_clean_key, 0));

  select * into v_existing
  from public.food_fitness_combo_orders
  where store_id = p_store and request_key = v_clean_key;

  if v_existing.id is not null then
    if v_existing.offer_id is distinct from p_offer_id then
      raise exception 'Chave de pedido já utilizada para outra oferta.' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'order_id', v_existing.id,
      'offer_name', v_existing.package_title,
      'total_cents', v_existing.total_cents,
      'store_share_cents', v_existing.store_share_cents,
      'partner_share_cents', v_existing.partner_share_cents,
      'pix', coalesce(public.food_fitness_pix_v1(p_store), '{}'::jsonb)
    );
  end if;

  select * into v_offer
  from public.food_fitness_offers
  where id = p_offer_id and store_id = p_store
  for share;

  if v_offer.id is null or not food_fitness_private.offer_ready(v_offer) then
    raise exception 'Oferta indisponível nesta loja.' using errcode = '22023';
  end if;

  v_kind := case
    when v_offer.kind = 'combo' or nullif(to_jsonb(v_offer)->>'nutrition_professional_user_id', '') is not null then 'combo'
    when v_offer.kind in ('nutrition_consult', 'nutrition_plan') then 'nutrition'
    else 'training'
  end;

  v_total := v_offer.price_cents;

  if v_kind = 'combo' then
    select * into v_partner
    from public.food_fitness_partner_links
    where store_id = p_store and active
    order by created_at asc, id asc
    limit 1;

    if v_partner.id is not null then
      v_partner_cents := round((v_total::numeric * v_partner.default_split_bps::numeric) / 10000.0)::integer;
    end if;
  end if;

  v_store_cents := v_total - v_partner_cents;
  v_training_state := case when v_kind in ('combo', 'training') then 'pending' else 'not_included' end;
  v_nutrition_state := case when v_kind in ('combo', 'nutrition') then 'pending' else 'not_included' end;
  v_payout_state := case when v_partner_cents > 0 then 'pending' else 'not_applicable' end;

  insert into public.food_fitness_combo_orders(
    store_id,
    partner_link_id,
    partner_store_id,
    offer_id,
    package_kind,
    package_title,
    student_name,
    student_phone,
    goal_tag,
    total_cents,
    store_share_cents,
    partner_share_cents,
    origin,
    payment_method,
    payment_state,
    payout_state,
    training_state,
    nutrition_state,
    request_key,
    created_by
  ) values (
    p_store,
    v_partner.id,
    v_partner.partner_store_id,
    v_offer.id,
    v_kind,
    v_offer.name,
    v_clean_name,
    v_clean_phone,
    left(trim(coalesce(p_goal_tag, '')), 60),
    v_total,
    v_store_cents,
    v_partner_cents,
    'express_storefront',
    'pix',
    'pending',
    v_payout_state,
    v_training_state,
    v_nutrition_state,
    v_clean_key,
    (select auth.uid())
  ) returning id into v_order_id;

  return jsonb_build_object(
    'order_id', v_order_id,
    'offer_name', v_offer.name,
    'total_cents', v_total,
    'store_share_cents', v_store_cents,
    'partner_share_cents', v_partner_cents,
    'pix', coalesce(public.food_fitness_pix_v1(p_store), '{}'::jsonb)
  );
end;
$$;

create or replace function public.food_fitness_combo_partner_deliver_v1(
  p_combo_order_id uuid,
  p_purpose text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.food_fitness_combo_orders%rowtype;
  v_allowed boolean := false;
begin
  if p_combo_order_id is null or p_purpose is null or p_purpose not in ('training', 'nutrition') then
    raise exception 'Pedido e finalidade obrigatórios.' using errcode = '22023';
  end if;

  select * into v_order
  from public.food_fitness_combo_orders
  where id = p_combo_order_id
  for update;

  if v_order.id is null then
    raise exception 'Combo não encontrado.' using errcode = '42501';
  end if;

  v_allowed := public.food_is_store_admin(v_order.store_id)
    or (v_order.partner_store_id is not null and public.food_is_store_admin(v_order.partner_store_id))
    or (
      v_order.partner_link_id is not null
      and exists (
        select 1 from public.food_fitness_partner_links pl
        where pl.id = v_order.partner_link_id
          and pl.store_id = v_order.store_id
          and pl.active
          and pl.partner_user_id = (select auth.uid())
      )
    );

  if not v_allowed then
    raise exception 'Sem permissão para atualizar esta entrega conjunta.' using errcode = '42501';
  end if;

  if p_purpose = 'training' then
    if v_order.training_state = 'not_included' then
      raise exception 'Este pedido não inclui etapa de treinamento.' using errcode = '22023';
    end if;
    update public.food_fitness_combo_orders
    set training_state = 'delivered', updated_at = now()
    where id = v_order.id
    returning * into v_order;
  else
    if v_order.nutrition_state = 'not_included' then
      raise exception 'Este pedido não inclui etapa de nutrição.' using errcode = '22023';
    end if;
    update public.food_fitness_combo_orders
    set nutrition_state = 'delivered', updated_at = now()
    where id = v_order.id
    returning * into v_order;
  end if;

  return to_jsonb(v_order);
end;
$$;

revoke all on function public.food_fitness_express_lead_order_v1(uuid, uuid, text, text, text, text) from public;
grant execute on function public.food_fitness_express_lead_order_v1(uuid, uuid, text, text, text, text) to anon, authenticated;

revoke all on function public.food_fitness_combo_partner_deliver_v1(uuid, text) from public, anon;
grant execute on function public.food_fitness_combo_partner_deliver_v1(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;

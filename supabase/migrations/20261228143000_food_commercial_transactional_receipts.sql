-- Transactional receipt for Commercial Suite (Service Orders & Credit Installments)
-- Updates suite payload + revision + audit + food_financial_entries atomically with idempotency.
begin;

create table if not exists food_commercial_private.receipt_idempotency (
  store_id uuid not null references public.food_stores(id) on delete cascade,
  origin_kind text not null check (origin_kind in ('service_order', 'credit_installment')),
  origin_id text not null,
  installment_number integer not null default 0 check (installment_number >= 0),
  financial_entry_id uuid not null references public.food_financial_entries(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('pix', 'cash', 'card')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (store_id, origin_kind, origin_id, installment_number)
);

alter table food_commercial_private.receipt_idempotency enable row level security;
revoke all on food_commercial_private.receipt_idempotency from public, anon, authenticated;

create or replace function public.food_commercial_receive_v1(
  p_store uuid,
  p_origin_kind text,
  p_origin_id text,
  p_installment_number integer,
  p_amount numeric,
  p_method text,
  p_day date,
  p_expected_revision bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inst_num integer := coalesce(p_installment_number, 0);
  v_existing food_commercial_private.receipt_idempotency%rowtype;
  v_suite food_commercial_private.store_suite%rowtype;
  v_current_rev bigint;
  v_payload jsonb;
  v_new_rev bigint;
  v_updated_at timestamptz;
  v_entry_id uuid;
  v_found boolean := false;
  v_new_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_new_insts jsonb;
  v_inst jsonb;
  v_inst_found boolean := false;
  v_desc text;
  v_counterparty text;
  v_doc_number text;
  v_now timestamptz := now();
begin
  if p_store is null
     or not food_commercial_private.can_access(p_store, true)
     or not coalesce(public.food_can_manage_finance(p_store), false)
     or exists (
       select 1
       from public.food_store_users u
       where u.store_id = p_store
         and u.user_id = auth.uid()
         and coalesce(u.must_change_password, false) = true
     ) then
    raise exception 'Sem permissão para registrar recebimento comercial nesta loja.' using errcode = '42501';
  end if;

  if p_origin_kind is null or p_origin_kind not in ('service_order', 'credit_installment') then
    raise exception 'Tipo de origem comercial inválido.' using errcode = '22023';
  end if;

  if p_origin_id is null or btrim(p_origin_id) = '' then
    raise exception 'Identificador de origem inválido.' using errcode = '22023';
  end if;

  if p_origin_kind = 'credit_installment' and v_inst_num < 1 then
    raise exception 'Número da parcela inválido.' using errcode = '22023';
  end if;

  if p_origin_kind = 'service_order' then
    v_inst_num := 0;
  end if;

  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Valor de recebimento inválido.' using errcode = '22023';
  end if;

  if p_method is null or p_method not in ('pix', 'cash', 'card') then
    raise exception 'Forma de pagamento inválida.' using errcode = '22023';
  end if;

  if p_day is null then
    raise exception 'Data do recebimento obrigatória.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-commercial:' || p_store::text, 0));

  select * into v_suite
  from food_commercial_private.store_suite s
  where s.store_id = p_store;

  v_current_rev := coalesce(v_suite.revision, 0);
  v_payload := coalesce(v_suite.payload, '{}'::jsonb);

  select * into v_existing
  from food_commercial_private.receipt_idempotency r
  where r.store_id = p_store
    and r.origin_kind = p_origin_kind
    and r.origin_id = p_origin_id
    and r.installment_number = v_inst_num;

  if found then
    return jsonb_build_object(
      'idempotent', true,
      'financial_entry_id', v_existing.financial_entry_id,
      'revision', v_current_rev,
      'updated_at', v_suite.updated_at
    );
  end if;

  if p_expected_revision is not null and v_current_rev <> p_expected_revision then
    raise exception 'Conflito de revisão na central comercial (esperada %, atual %).', p_expected_revision, v_current_rev
      using errcode = '40001';
  end if;

  if p_origin_kind = 'service_order' then
    for v_item in
      select value from jsonb_array_elements(coalesce(v_payload->'serviceOrders', '[]'::jsonb))
    loop
      if v_item->>'id' = p_origin_id then
        if coalesce(v_item->>'status', '') = 'cancelled' then
          raise exception 'Não é possível receber uma O.S. cancelada.' using errcode = '22023';
        end if;
        if coalesce((v_item->>'paid')::boolean, false) = true then
          raise exception 'Esta O.S. já foi marcada como paga.' using errcode = '22023';
        end if;
        v_found := true;
        v_doc_number := coalesce(nullif(v_item->>'number', ''), p_origin_id);
        v_counterparty := nullif(btrim(coalesce(v_item->>'customerName', '')), '');
        v_desc := 'Recebimento O.S. ' || v_doc_number;
        v_item := v_item || jsonb_build_object(
          'paid', true,
          'paidAt', v_now,
          'paymentMethod', p_method,
          'updatedAt', v_now
        );
      end if;
      v_new_items := v_new_items || jsonb_build_array(v_item);
    end loop;

    if not v_found then
      raise exception 'Ordem de Serviço não encontrada para recebimento.' using errcode = 'P0002';
    end if;

    v_payload := jsonb_set(v_payload, '{serviceOrders}', v_new_items, true);
  else
    for v_item in
      select value from jsonb_array_elements(coalesce(v_payload->'creditAccounts', '[]'::jsonb))
    loop
      if v_item->>'id' = p_origin_id then
        v_found := true;
        v_new_insts := '[]'::jsonb;
        for v_inst in
          select value from jsonb_array_elements(coalesce(v_item->'installments', '[]'::jsonb))
        loop
          if coalesce((v_inst->>'number')::integer, -1) = v_inst_num then
            if coalesce(v_inst->>'status', '') = 'paid' then
              raise exception 'Esta parcela já foi paga.' using errcode = '22023';
            end if;
            v_inst_found := true;
            v_inst := v_inst || jsonb_build_object(
              'status', 'paid',
              'paidAt', v_now,
              'paymentMethod', p_method
            );
          end if;
          v_new_insts := v_new_insts || jsonb_build_array(v_inst);
        end loop;

        if not v_inst_found then
          raise exception 'Parcela não encontrada no contrato de crediário.' using errcode = 'P0002';
        end if;

        v_doc_number := coalesce(nullif(v_item->>'contractNumber', ''), p_origin_id) || '-P' || v_inst_num::text;
        v_counterparty := nullif(btrim(coalesce(v_item->>'customerName', '')), '');
        v_desc := 'Crediário ' || coalesce(nullif(v_item->>'contractNumber', ''), p_origin_id) || ' · Parcela ' || v_inst_num::text;
        v_item := jsonb_set(v_item, '{installments}', v_new_insts, true);
      end if;
      v_new_items := v_new_items || jsonb_build_array(v_item);
    end loop;

    if not v_found then
      raise exception 'Contrato de crediário não encontrado.' using errcode = 'P0002';
    end if;

    v_payload := jsonb_set(v_payload, '{creditAccounts}', v_new_items, true);
  end if;

  if pg_column_size(v_payload) > 2097152 then
    raise exception 'Payload comercial excede o limite permitido.' using errcode = '22023';
  end if;

  insert into public.food_financial_entries (
    store_id,
    direction,
    source,
    description,
    amount,
    occurred_on,
    paid_at,
    status,
    payment_method,
    counterparty,
    document_type,
    document_number,
    created_by
  )
  values (
    p_store,
    'income',
    'manual',
    v_desc,
    p_amount,
    p_day,
    v_now,
    'paid',
    p_method,
    v_counterparty,
    'receipt',
    v_doc_number,
    auth.uid()
  )
  returning id into v_entry_id;

  insert into food_commercial_private.store_suite (store_id, payload, revision, updated_by, updated_at)
  values (p_store, v_payload, v_current_rev + 1, auth.uid(), v_now)
  on conflict (store_id) do update
  set payload = excluded.payload,
      revision = food_commercial_private.store_suite.revision + 1,
      updated_by = excluded.updated_by,
      updated_at = v_now
  returning revision, updated_at into v_new_rev, v_updated_at;

  insert into food_commercial_private.audit (store_id, actor_id, revision)
  values (p_store, auth.uid(), v_new_rev);

  insert into food_commercial_private.receipt_idempotency (
    store_id,
    origin_kind,
    origin_id,
    installment_number,
    financial_entry_id,
    amount,
    payment_method,
    created_by
  )
  values (
    p_store,
    p_origin_kind,
    p_origin_id,
    v_inst_num,
    v_entry_id,
    p_amount,
    p_method,
    auth.uid()
  );

  return jsonb_build_object(
    'idempotent', false,
    'financial_entry_id', v_entry_id,
    'revision', v_new_rev,
    'updated_at', v_updated_at
  );
end;
$$;

revoke all on function public.food_commercial_receive_v1(uuid, text, text, integer, numeric, text, date, bigint) from public, anon;
grant execute on function public.food_commercial_receive_v1(uuid, text, text, integer, numeric, text, date, bigint) to authenticated, service_role;

commit;

-- shared_future: versioned acceptance for the Services commercial workflow.
begin;

create table food_commercial_private.service_quote_acceptances (
  store_id uuid not null references public.food_stores(id) on delete cascade,
  quote_id text not null,
  accepted_quote jsonb not null,
  accepted_by uuid references auth.users(id) on delete set null,
  primary key (store_id, quote_id)
);

alter table food_commercial_private.service_quote_acceptances enable row level security;
revoke all on food_commercial_private.service_quote_acceptances from public, anon, authenticated;

create function food_commercial_private.preserve_service_acceptance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from jsonb_array_elements(coalesce(new.payload->'quotes', '[]')) incoming
    where incoming ? 'serviceAcceptedAt'
      and not exists (
        select 1 from food_commercial_private.service_quote_acceptances recorded
        where recorded.store_id = new.store_id and recorded.quote_id = incoming->>'id'
          and recorded.accepted_quote = incoming
      )
  ) or exists (
    select 1 from jsonb_array_elements(coalesce(new.payload->'serviceOrders', '[]')) incoming
    where incoming ? 'acceptedQuoteId'
      and not exists (
        select 1 from food_commercial_private.service_quote_acceptances recorded
        where recorded.store_id = new.store_id and recorded.quote_id = incoming->>'acceptedQuoteId'
          and recorded.accepted_quote->>'convertedServiceOrderNumber' = incoming->>'number'
          and recorded.accepted_quote->'total' = incoming->'total'
          and recorded.accepted_quote->'discount' = incoming->'discount'
          and recorded.accepted_quote->'items' = incoming->'items'
          and recorded.accepted_quote->'serviceDueDate' = incoming->'serviceDueDate'
      )
  ) or exists (
    select 1 from jsonb_array_elements(coalesce(old.payload->'quotes', '[]')) accepted
    where accepted ? 'serviceAcceptedAt'
      and not exists (
        select 1 from jsonb_array_elements(coalesce(new.payload->'quotes', '[]')) incoming
        where incoming = accepted
      )
  ) or exists (
    select 1 from jsonb_array_elements(coalesce(old.payload->'serviceOrders', '[]')) previous
    where previous ? 'acceptedQuoteId'
      and not exists (
        select 1 from jsonb_array_elements(coalesce(new.payload->'serviceOrders', '[]')) incoming
        join lateral (
          select q from jsonb_array_elements(coalesce(new.payload->'quotes', '[]')) q
          where q->>'id' = incoming->>'acceptedQuoteId'
            and q->>'convertedServiceOrderNumber' = previous->>'number'
            and q ? 'serviceAcceptedAt'
        ) accepted on true
        where incoming->>'id' = previous->>'id'
          and incoming->>'number' = previous->>'number'
          and (incoming->>'acceptedQuoteId' = previous->>'acceptedQuoteId'
            or accepted.q->>'revisesQuoteId' = previous->>'acceptedQuoteId')
          and incoming->'total' = accepted.q->'total'
          and incoming->'discount' = accepted.q->'discount'
          and incoming->'items' = accepted.q->'items'
          and incoming->'serviceDueDate' = accepted.q->'serviceDueDate'
      )
  ) then
    raise exception 'O orçamento aceito ou a execução está desatualizado. Atualize a Central Comercial.'
      using errcode = '40001';
  end if;
  return new;
end;
$$;

create trigger food_service_preserve_acceptance
before insert or update of payload on food_commercial_private.store_suite
for each row execute function food_commercial_private.preserve_service_acceptance();

create function public.food_service_accept_quote_v1(
  p_store uuid, p_quote jsonb, p_responsible text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  suite food_commercial_private.store_suite%rowtype;
  quote jsonb;
  work_order jsonb;
  quote_id text := p_quote->>'id';
  revision_of text := p_quote->>'revisesQuoteId';
  number text;
  payload jsonb;
  saved jsonb;
begin
  if not food_commercial_private.can_access(p_store, true) or not exists (
    select 1 from public.food_stores
    where id = p_store and visual_theme->>'businessSegment' = 'services'
  ) then
    raise exception 'Acesso negado ao aceite desta loja.' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-commercial:' || p_store::text, 0));

  select * into suite from food_commercial_private.store_suite where store_id = p_store;
  select q into quote from jsonb_array_elements(suite.payload->'quotes') q where q->>'id' = quote_id;

  if quote ? 'serviceAcceptedAt' and
     (quote - array['serviceAcceptedAt', 'convertedServiceOrderNumber', 'status']) = (p_quote - 'status')
  then
    return jsonb_build_object('number', quote->>'convertedServiceOrderNumber',
      'payload', suite.payload, 'revision', suite.revision);
  end if;

  if quote is distinct from p_quote or quote->>'status' is distinct from 'open' then
    raise exception 'Este orçamento mudou ou já foi convertido. Confira a versão atual.' using errcode = '22023';
  end if;

  if coalesce(length(btrim(p_responsible)), 0) not between 1 and 120
     or (quote->>'serviceDueDate') is null
     or coalesce(jsonb_array_length(quote->'items'), 0) = 0 then
    raise exception 'Informe responsável, prazo de execução e escopo.' using errcode = '22023';
  end if;

  perform (quote->>'serviceDueDate')::date;

  if revision_of is not null then
    select os into work_order
    from jsonb_array_elements(suite.payload->'serviceOrders') os
    where os->>'acceptedQuoteId' = revision_of and os->>'status' <> 'delivered';
    if work_order is null or exists (
      select 1 from jsonb_array_elements(suite.payload->'quotes') q
      where q->>'revisesQuoteId' = revision_of and q->>'status' = 'open'
        and (q->>'createdAt', q->>'id') > (quote->>'createdAt', quote_id)
    ) then
      raise exception 'Esta revisão foi substituída ou a execução já foi encerrada.' using errcode = '22023';
    end if;
    number := work_order->>'number';
  else
    number := 'OS-' || upper(left(quote_id, 8));
    if exists (select 1 from jsonb_array_elements(suite.payload->'serviceOrders') os where os->>'number' = number) then
      number := 'OS-' || quote_id;
    end if;
    work_order := jsonb_build_object(
      'id', quote_id, 'number', number, 'equipment', 'Orçamento ' || (quote->>'number'),
      'status', 'received', 'createdAt', now(), 'laborCost', 0, 'warrantyDays', 0,
      'checklist', jsonb_build_object('scope', false, 'execution', false, 'delivery', false)
    );
  end if;

  work_order := work_order || jsonb_build_object(
    'acceptedQuoteId', quote_id, 'responsible', btrim(p_responsible), 'updatedAt', now(),
    'customerName', quote->'customerName', 'customerPhone', quote->'customerPhone',
    'defect', coalesce(quote->>'notes', ''), 'items', quote->'items',
    'discount', quote->'discount', 'total', quote->'total', 'serviceDueDate', quote->'serviceDueDate'
  );
  quote := quote || jsonb_build_object('status', 'converted', 'serviceAcceptedAt', now(),
    'convertedServiceOrderNumber', number);

  payload := suite.payload || jsonb_build_object(
    'quotes', (
      select jsonb_agg(case when q->>'id' = quote_id then quote else q end order by position)
      from jsonb_array_elements(suite.payload->'quotes') with ordinality as source(q, position)
    ),
    'serviceOrders', jsonb_build_array(work_order) || coalesce((
      select jsonb_agg(os order by position)
      from jsonb_array_elements(coalesce(suite.payload->'serviceOrders', '[]')) with ordinality as source(os, position)
      where os->>'id' <> work_order->>'id'
    ), '[]'::jsonb)
  );

  insert into food_commercial_private.service_quote_acceptances (store_id, quote_id, accepted_quote, accepted_by)
  values (p_store, quote_id, quote, auth.uid());
  saved := public.food_commercial_suite_save_v2(p_store, payload, suite.revision);
  return saved || jsonb_build_object('number', number, 'payload', payload);
end;
$$;

revoke all on function public.food_service_accept_quote_v1(uuid, jsonb, text) from public, anon;
grant execute on function public.food_service_accept_quote_v1(uuid, jsonb, text) to authenticated;
commit;

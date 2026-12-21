-- shared_future: dispatch attempts on existing Florist orders.
begin;

alter table public.food_orders add column florist_delivery_attempts jsonb not null default '[]'::jsonb;

create function public.food_florist_delivery_attempt_v1(
  p_store uuid, p_order uuid, p_attempt uuid, p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_order public.food_orders%rowtype;
begin
  if not food_commercial_private.can_access(p_store, true) or not exists (
    select 1 from public.food_stores where id = p_store and visual_theme->>'businessSegment' = 'florist'
  ) then
    raise exception 'Acesso negado à operação de entregas.' using errcode = '42501';
  end if;
  if p_attempt is null or coalesce(length(btrim(p_reason)), 0) not between 1 and 300 then
    raise exception 'Informe o motivo da tentativa (até 300 caracteres).' using errcode = '22023';
  end if;

  select * into current_order from public.food_orders
  where id = p_order and store_id = p_store and delivery_type = 'delivery' for update;
  if not found then
    raise exception 'Entrega não encontrada.' using errcode = '22023';
  end if;
  if current_order.florist_delivery_attempts @> jsonb_build_array(jsonb_build_object('id', p_attempt)) then
    return;
  end if;
  if current_order.status in ('delivered', 'picked_up', 'cancelled') then
    raise exception 'Esta entrega já foi encerrada.' using errcode = '22023';
  end if;

  update public.food_orders
  set florist_delivery_attempts = florist_delivery_attempts ||
    jsonb_build_array(jsonb_build_object('id', p_attempt, 'at', clock_timestamp(), 'reason', btrim(p_reason)))
  where id = p_order and store_id = p_store;
end;
$$;

revoke all on function public.food_florist_delivery_attempt_v1(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.food_florist_delivery_attempt_v1(uuid, uuid, uuid, text) to authenticated;

commit;

-- shared_future: venda presencial opcional, com custódia e conferência manual.
-- Depende do estoque por local e de food_adjust_location_stock_v1. Sem deploy automático.
begin;

create table public.food_counter_sale_preferences (
  store_id uuid primary key references public.food_stores(id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
create table public.food_counter_sales (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.food_stores(id),
  location_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 80),
  status text not null default 'open' check (status in ('open','closed','cancelled')),
  revision integer not null default 0,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_by uuid references auth.users(id),
  closed_by uuid references auth.users(id),
  expected_amount numeric(14,2),
  pix_received numeric(14,2) check (pix_received >= 0),
  cash_received numeric(14,2) check (cash_received >= 0),
  difference numeric(14,2),
  closing_note text,
  pix_checked boolean not null default false,
  cash_checked boolean not null default false,
  unique(id,store_id),
  foreign key(location_id,store_id) references public.food_stock_locations(id,store_id)
);
create table public.food_counter_sale_items (
  session_id uuid not null,
  store_id uuid not null,
  product_id uuid not null,
  product_name text not null,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  allocated integer not null check (allocated > 0),
  withdrawn integer not null default 0 check (withdrawn >= 0 and withdrawn <= allocated),
  remaining integer check (remaining >= 0),
  losses integer not null default 0 check (losses >= 0),
  gifts integer not null default 0 check (gifts >= 0),
  sold integer check (sold >= 0),
  primary key(session_id,product_id),
  foreign key(session_id,store_id) references public.food_counter_sales(id,store_id),
  foreign key(product_id,store_id) references public.food_products(id,store_id)
);
create table public.food_counter_sale_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.food_stores(id),
  session_id uuid,
  request_id uuid not null,
  action text not null,
  payload jsonb not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique(store_id,request_id),
  foreign key(session_id,store_id) references public.food_counter_sales(id,store_id)
);
create index food_counter_sales_store_date_idx on public.food_counter_sales(store_id,opened_at desc);
create index food_counter_sale_items_store_idx on public.food_counter_sale_items(store_id,session_id);
create index food_counter_sale_events_session_idx on public.food_counter_sale_events(store_id,session_id,created_at);

alter table public.food_counter_sale_preferences enable row level security;
alter table public.food_counter_sales enable row level security;
alter table public.food_counter_sale_items enable row level security;
alter table public.food_counter_sale_events enable row level security;
revoke all on public.food_counter_sale_preferences, public.food_counter_sales,
  public.food_counter_sale_items, public.food_counter_sale_events from public,anon,authenticated;
grant select on public.food_counter_sales, public.food_counter_sale_items, public.food_counter_sale_events to authenticated;
create policy food_counter_sales_read on public.food_counter_sales for select to authenticated using(public.food_is_store_admin(store_id));
create policy food_counter_sale_items_read on public.food_counter_sale_items for select to authenticated using(public.food_is_store_admin(store_id));
create policy food_counter_sale_events_read on public.food_counter_sale_events for select to authenticated using(public.food_is_store_admin(store_id));

create function public.food_counter_sale_mode_v1(p_store_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.food_is_store_admin(p_store_id) then
    raise exception 'Sem permissão para esta loja.' using errcode='42501';
  end if;
  return jsonb_build_object('enabled',coalesce((select enabled from public.food_counter_sale_preferences where store_id=p_store_id),false));
end $$;

create function public.food_counter_sale_command_v1(p_store_id uuid,p_action text,p_data jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_session public.food_counter_sales%rowtype;
  v_item public.food_counter_sale_items%rowtype;
  v_product public.food_products%rowtype;
  v_event public.food_counter_sale_events%rowtype;
  v_id uuid;
  v_row jsonb;
  v_quantity integer;
  v_balance integer;
  v_reserved integer;
  v_remaining integer;
  v_losses integer;
  v_gifts integer;
  v_sold integer;
  v_expected numeric:=0;
  v_pix numeric;
  v_cash numeric;
  v_difference numeric;
  v_note text;
  v_result jsonb;
begin
  if auth.uid() is null or not public.food_is_store_admin(p_store_id) then
    raise exception 'Sem permissão para esta loja.' using errcode='42501';
  end if;
  if p_request_id is null or p_data is null or jsonb_typeof(p_data)<>'object' or p_action is null then
    raise exception 'Operação inválida.' using errcode='22023';
  end if;
  -- Serializa comandos da loja, inclusive retries concorrentes e configuração.
  perform 1 from public.food_stores where id=p_store_id for update;
  select * into v_event from public.food_counter_sale_events where store_id=p_store_id and request_id=p_request_id;
  if found then
    if v_event.action is distinct from p_action or v_event.payload is distinct from p_data then
      raise exception 'Identificador já usado em outra operação.' using errcode='22023';
    end if;
    return v_event.result || jsonb_build_object('replayed',true);
  end if;

  if p_action='configure' then
    if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'Informe se deseja ativar.'; end if;
    if not (p_data->>'enabled')::boolean and exists(select 1 from public.food_counter_sales where store_id=p_store_id and status='open') then
      raise exception 'Encerre os períodos abertos antes de desativar a venda presencial.';
    end if;
    insert into public.food_counter_sale_preferences(store_id,enabled,updated_by) values(p_store_id,(p_data->>'enabled')::boolean,auth.uid())
    on conflict(store_id) do update set enabled=excluded.enabled,updated_at=now(),updated_by=excluded.updated_by;
    v_result:=jsonb_build_object('enabled',(p_data->>'enabled')::boolean);
  elsif p_action='open' then
    if not coalesce((select enabled from public.food_counter_sale_preferences where store_id=p_store_id),false) then
      raise exception 'Ative a venda presencial nas configurações da loja.';
    end if;
    if length(trim(coalesce(p_data->>'name',''))) not between 1 and 80 then raise exception 'Informe o nome do ponto ou evento.'; end if;
    if not exists(select 1 from public.food_stock_locations where id=(p_data->>'location_id')::uuid and store_id=p_store_id and active) then
      raise exception 'Escolha um local ativo desta loja.';
    end if;
    if jsonb_typeof(p_data->'items') is distinct from 'array' then raise exception 'Escolha os produtos.'; end if;
    if jsonb_array_length(p_data->'items') not between 1 and 100 then raise exception 'Escolha de 1 a 100 produtos.'; end if;
    if (select count(distinct value->>'product_id') from jsonb_array_elements(p_data->'items'))<>jsonb_array_length(p_data->'items') then
      raise exception 'Não repita produtos na separação.';
    end if;
    insert into public.food_counter_sales(store_id,location_id,name,created_by)
    values(p_store_id,(p_data->>'location_id')::uuid,trim(p_data->>'name'),auth.uid()) returning * into v_session;
    v_id:=v_session.id;
    for v_row in select value from jsonb_array_elements(p_data->'items') order by value->>'product_id' loop
      if coalesce(v_row->>'quantity','') !~ '^[0-9]{1,7}$' then raise exception 'Informe quantidades inteiras válidas.'; end if;
      v_quantity:=(v_row->>'quantity')::integer;
      if v_quantity<1 then raise exception 'A quantidade deve ser maior que zero.'; end if;
      select * into v_product from public.food_products where id=(v_row->>'product_id')::uuid and store_id=p_store_id and active and track_stock for update;
      if not found then raise exception 'Escolha produtos ativos com controle de estoque.'; end if;
      select stock_quantity,stock_reserved_quantity into v_balance,v_reserved from public.food_product_location_stock
        where store_id=p_store_id and product_id=v_product.id and location_id=v_session.location_id for update;
      if v_balance is null then raise exception 'Produto sem saldo neste local.'; end if;
      if v_quantity>greatest(v_balance-v_reserved,0) then
        raise exception 'Saldo disponível insuficiente neste local. Preserve as unidades reservadas para pedidos.';
      end if;
      perform public.food_adjust_location_stock_v1(p_store_id,v_product.id,v_session.location_id,v_balance-v_quantity,'Separação para venda presencial',gen_random_uuid());
      insert into public.food_counter_sale_items(session_id,store_id,product_id,product_name,unit_price,allocated)
      values(v_id,p_store_id,v_product.id,v_product.name,coalesce(v_product.promotional_price,v_product.price),v_quantity);
    end loop;
    v_result:=jsonb_build_object('id',v_id,'revision',0);
  elsif p_action in ('move','close','cancel') then
    select * into v_session from public.food_counter_sales where id=(p_data->>'id')::uuid and store_id=p_store_id for update;
    if not found then raise exception 'Período não encontrado nesta loja.' using errcode='42501'; end if;
    v_id:=v_session.id;
    if v_session.status<>'open' then raise exception 'Este período já foi encerrado.'; end if;
    if (p_data->>'revision')::integer is distinct from v_session.revision then raise exception 'O período mudou. Atualize a tela e confira os valores novamente.' using errcode='40001'; end if;
    if p_action='move' then
      if coalesce(p_data->>'kind','') not in ('restock','withdraw') or coalesce(p_data->>'quantity','') !~ '^[0-9]{1,7}$'
        or length(trim(coalesce(p_data->>'reason',''))) not between 1 and 160 then raise exception 'Informe tipo, quantidade e motivo da movimentação.'; end if;
      v_quantity:=(p_data->>'quantity')::integer;
      if v_quantity<1 then raise exception 'A quantidade deve ser maior que zero.'; end if;
      select * into v_item from public.food_counter_sale_items where session_id=v_id and product_id=(p_data->>'product_id')::uuid;
      if not found then raise exception 'Produto não separado neste período.'; end if;
      perform 1 from public.food_products where id=v_item.product_id and store_id=p_store_id and track_stock for update;
      if not found then raise exception 'Mantenha o controle de estoque do produto até encerrar.'; end if;
      select stock_quantity,stock_reserved_quantity into v_balance,v_reserved from public.food_product_location_stock
        where store_id=p_store_id and product_id=v_item.product_id and location_id=v_session.location_id for update;
      if v_balance is null then raise exception 'Saldo de origem indisponível.'; end if;
      if p_data->>'kind'='restock' then
        if v_quantity>greatest(v_balance-v_reserved,0) then
          raise exception 'Saldo disponível insuficiente neste local. Preserve as unidades reservadas para pedidos.';
        end if;
        perform 1 from public.food_products where id=v_item.product_id and active;
        if not found then raise exception 'Reative o produto antes de repor.'; end if;
        perform public.food_adjust_location_stock_v1(p_store_id,v_item.product_id,v_session.location_id,v_balance-v_quantity,'Reposição de venda presencial',gen_random_uuid());
        update public.food_counter_sale_items set allocated=allocated+v_quantity where session_id=v_id and product_id=v_item.product_id;
      else
        if v_quantity>v_item.allocated-v_item.withdrawn then raise exception 'Retirada maior que o separado neste período.'; end if;
        perform public.food_adjust_location_stock_v1(p_store_id,v_item.product_id,v_session.location_id,v_balance+v_quantity,'Retorno de venda presencial',gen_random_uuid());
        update public.food_counter_sale_items set withdrawn=withdrawn+v_quantity where session_id=v_id and product_id=v_item.product_id;
      end if;
    else
      v_note:=trim(coalesce(p_data->>'note',''));
      if length(v_note)>1000 then raise exception 'Use até 1000 caracteres na observação.'; end if;
      if p_action='close' then
        if jsonb_typeof(p_data->'items') is distinct from 'array' then raise exception 'Conte as sobras de cada produto.'; end if;
        if jsonb_array_length(p_data->'items')<>(select count(*) from public.food_counter_sale_items where session_id=v_id)
          or (select count(distinct value->>'product_id') from jsonb_array_elements(p_data->'items'))<>jsonb_array_length(p_data->'items') then raise exception 'Confira todos os produtos uma única vez.'; end if;
        if p_data->'pix_checked' is distinct from 'true'::jsonb or p_data->'cash_checked' is distinct from 'true'::jsonb then
          raise exception 'Confira o extrato Pix e conte o dinheiro antes de encerrar.';
        end if;
        if coalesce(p_data->>'pix_received','') !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' or coalesce(p_data->>'cash_received','') !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' then
          raise exception 'Informe os valores efetivamente recebidos. Use zero se não houve recebimento.';
        end if;
        v_pix:=(p_data->>'pix_received')::numeric; v_cash:=(p_data->>'cash_received')::numeric;
      elsif length(v_note)<3 or p_data->'stock_returned' is distinct from 'true'::jsonb then
        raise exception 'Confirme que todos os produtos restantes voltaram ao local de origem e informe o motivo do cancelamento.';
      end if;
      for v_item in select * from public.food_counter_sale_items where session_id=v_id order by product_id loop
        if p_action='close' then
          select value into v_row from jsonb_array_elements(p_data->'items') where value->>'product_id'=v_item.product_id::text;
          if not found or coalesce(v_row->>'remaining','') !~ '^[0-9]{1,7}$' or coalesce(v_row->>'losses','') !~ '^[0-9]{1,7}$' or coalesce(v_row->>'gifts','') !~ '^[0-9]{1,7}$' then raise exception 'Informe sobras, perdas e cortesias inteiras para cada produto.'; end if;
          v_remaining:=(v_row->>'remaining')::integer; v_losses:=(v_row->>'losses')::integer; v_gifts:=(v_row->>'gifts')::integer;
        else v_remaining:=v_item.allocated-v_item.withdrawn; v_losses:=0; v_gifts:=0;
        end if;
        v_sold:=v_item.allocated-v_item.withdrawn-v_remaining-v_losses-v_gifts;
        if v_sold<0 then raise exception 'Sobras, perdas e cortesias ultrapassam a quantidade separada.'; end if;
        if (v_losses>0 or v_gifts>0) and length(v_note)<3 then raise exception 'Explique as perdas ou cortesias na observação.'; end if;
        v_expected:=v_expected+v_sold*v_item.unit_price;
        perform 1 from public.food_products where id=v_item.product_id and store_id=p_store_id and track_stock for update;
        if not found then raise exception 'Mantenha o controle de estoque do produto até encerrar.'; end if;
        select stock_quantity into v_balance from public.food_product_location_stock
          where store_id=p_store_id and product_id=v_item.product_id and location_id=v_session.location_id for update;
        if v_balance is null then raise exception 'Saldo de origem indisponível.'; end if;
        if v_remaining>0 then
          perform public.food_adjust_location_stock_v1(p_store_id,v_item.product_id,v_session.location_id,v_balance+v_remaining,'Sobras de venda presencial',gen_random_uuid());
        end if;
        update public.food_counter_sale_items set remaining=v_remaining,losses=v_losses,gifts=v_gifts,sold=v_sold where session_id=v_id and product_id=v_item.product_id;
      end loop;
      v_difference:=v_pix+v_cash-v_expected;
      if p_action='close' and v_difference<>0 and length(v_note)<3 then raise exception 'Existe diferença. Informe o que precisa ser acompanhado na observação.'; end if;
      update public.food_counter_sales set status=case when p_action='close' then 'closed' else 'cancelled' end,
        closed_at=now(),closed_by=auth.uid(),expected_amount=v_expected,pix_received=v_pix,cash_received=v_cash,difference=v_difference,
        closing_note=v_note,pix_checked=p_action='close',cash_checked=p_action='close' where id=v_id;
    end if;
    update public.food_counter_sales set revision=revision+1 where id=v_id returning revision into v_session.revision;
    v_result:=jsonb_build_object('id',v_id,'revision',v_session.revision);
  else raise exception 'Operação desconhecida.' using errcode='22023';
  end if;
  insert into public.food_counter_sale_events(store_id,session_id,request_id,action,payload,result,created_by)
  values(p_store_id,v_id,p_request_id,p_action,p_data,v_result,auth.uid());
  return v_result;
end $$;

revoke all on function public.food_counter_sale_mode_v1(uuid), public.food_counter_sale_command_v1(uuid,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.food_counter_sale_mode_v1(uuid), public.food_counter_sale_command_v1(uuid,text,jsonb,uuid) to authenticated;

-- A custódia precisa continuar recuperável até devolver ou conferir as unidades.
create function public.food_counter_sale_guard_stock_v1()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='food_products' then
    if old.track_stock and not new.track_stock and exists(
      select 1 from public.food_counter_sale_items i join public.food_counter_sales s on s.id=i.session_id and s.store_id=i.store_id
      where i.store_id=old.store_id and i.product_id=old.id and s.status='open'
    ) then raise exception 'Encerre a venda presencial deste produto antes de desativar o controle de estoque.'; end if;
  elsif old.active and not new.active and exists(
    select 1 from public.food_counter_sales where store_id=old.store_id and location_id=old.id and status='open'
  ) then raise exception 'Encerre os períodos de venda presencial antes de desativar este local.';
  end if;
  return new;
end $$;
revoke all on function public.food_counter_sale_guard_stock_v1() from public,anon,authenticated;
create trigger food_counter_sale_guard_product before update of track_stock on public.food_products
for each row execute function public.food_counter_sale_guard_stock_v1();
create trigger food_counter_sale_guard_location before update of active on public.food_stock_locations
for each row execute function public.food_counter_sale_guard_stock_v1();
notify pgrst,'reload schema';
commit;

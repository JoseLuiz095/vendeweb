-- Venda convencional e eventos: modalidade é a gramatura explícita no item, não a configuração do cadastro.
-- Sem alterações nos preços/estoques existentes.
begin;
set local lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.food_create_public_order(payload jsonb)
 RETURNS TABLE(order_id uuid, order_number bigint, order_total numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_store public.food_stores%rowtype;
  v_product public.food_products%rowtype;
  v_zone public.food_delivery_zones%rowtype;
  v_order_id uuid := gen_random_uuid();
  v_order_number bigint;
  v_request_id uuid;
  v_item jsonb; v_option jsonb; v_group record; v_option_record record;
  v_items_calculated jsonb := '[]'::jsonb; v_options_calculated jsonb;
  v_subtotal numeric(12,2):=0; v_delivery_fee numeric(12,2):=0; v_total numeric(12,2):=0;
  v_product_id uuid; v_group_id uuid; v_option_id uuid; v_quantity integer; v_option_quantity integer; v_choice_count integer;
  v_unit_price numeric(12,2); v_item_total numeric(12,2); v_payment_method text; v_review_confirmed boolean;
  v_needs_change boolean:=false; v_change_for numeric(12,2); v_change_amount numeric(12,2);
  v_scheduled_for timestamptz; v_preparation_extra integer:=0; v_order_item_id uuid;
  v_delivery_start time; v_timezone text; v_local timestamp; v_timing_confirmed boolean:=false;
  v_party_weight numeric(12,3); v_pickup_id uuid; v_location_id uuid;
begin
  if payload is null or jsonb_typeof(payload)<>'object' then raise exception 'Pedido inválido.'; end if;
  begin v_request_id := (payload->>'public_request_id')::uuid; exception when others then raise exception 'Identificador de tentativa inválido.'; end;
  begin select * into v_store from public.food_stores where id=(payload->>'store_id')::uuid; exception when others then raise exception 'Loja inválida.'; end;
  if v_store.id is null or not public.food_store_accessible(v_store.id) then raise exception 'Loja indisponível.'; end if;
  perform public.food_enforce_public_order_rate_limit(v_store.id);
  select o.id,o.order_number,o.total into order_id,order_number,order_total from public.food_orders o where o.store_id=v_store.id and o.public_request_id=v_request_id limit 1;
  if order_id is not null then return next; return; end if;

  if length(trim(coalesce(payload->>'customer_name',''))) < 2 then raise exception 'Informe seu nome.'; end if;
  if length(regexp_replace(coalesce(payload->>'customer_phone',''),'\D','','g')) < 10 then raise exception 'Informe um telefone válido.'; end if;
  if payload->>'delivery_type' not in ('delivery','pickup') then raise exception 'Forma de recebimento inválida.'; end if;
  begin v_pickup_id := nullif(payload->>'pickup_location_id','')::uuid; exception when others then raise exception 'Ponto de retirada inválido.'; end;
  if v_pickup_id is not null then
    if payload->>'delivery_type'<>'pickup' then raise exception 'Ponto de retirada somente para pedidos de retirada.'; end if;
    select pickup.stock_location_id into v_location_id from public.food_pickup_locations pickup
      join public.food_stock_locations location on location.id=pickup.stock_location_id and location.store_id=pickup.store_id and location.active
      where pickup.id=v_pickup_id and pickup.store_id=v_store.id and pickup.active and pickup.is_public;
    if not found or v_location_id is null then raise exception 'Ponto de retirada sem estoque autorizado.'; end if;
  end if;
  if payload->>'delivery_type'='delivery' and not v_store.delivery_enabled then raise exception 'Delivery indisponível.'; end if;
  if payload->>'delivery_type'='pickup' and not v_store.pickup_enabled then raise exception 'Retirada indisponível.'; end if;

  v_timezone := coalesce(nullif(v_store.opening_hours->>'timezone',''),'America/Sao_Paulo');
  begin v_delivery_start := nullif(v_store.opening_hours->>'delivery_start_time','')::time; exception when others then v_delivery_start := null; end;
  begin v_timing_confirmed := coalesce((payload->>'flexible_timing_confirmed')::boolean,false); exception when others then v_timing_confirmed := false; end;
  v_local := now() at time zone v_timezone;

  if not public.food_store_is_accepting_orders(v_store.id,now()) and not v_store.allow_scheduled_orders then
    raise exception 'A loja está fechada para novos pedidos.';
  end if;

  if nullif(payload->>'scheduled_for','') is not null then
    begin v_scheduled_for := (payload->>'scheduled_for')::timestamptz; exception when others then raise exception 'Agendamento inválido.'; end;
    if v_scheduled_for <= now() then raise exception 'O agendamento precisa ser futuro.'; end if;
    if payload->>'delivery_type'='delivery' then
      if v_delivery_start is not null then
        v_local := v_scheduled_for at time zone v_timezone;
        if v_local::time < v_delivery_start then raise exception 'As entregas começam às %. Selecione um horário a partir desse horário.', to_char(v_delivery_start,'HH24:MI'); end if;
      elsif not public.food_store_is_accepting_orders(v_store.id,v_scheduled_for) then
        raise exception 'O horário agendado está fora do funcionamento da loja.';
      end if;
    elsif not public.food_store_is_accepting_orders(v_store.id,v_scheduled_for) then
      raise exception 'O horário agendado está fora da janela de retirada da loja.';
    end if;
  elsif not public.food_store_is_accepting_orders(v_store.id,now())
     or (payload->>'delivery_type'='delivery' and v_delivery_start is not null and v_local::time < v_delivery_start) then
    if not v_store.allow_scheduled_orders then
      if payload->>'delivery_type'='delivery' and v_delivery_start is not null and v_local::time < v_delivery_start then
        raise exception 'As entregas começam às %. Se preferir, selecione retirada ou agende.', to_char(v_delivery_start,'HH24:MI');
      end if;
      raise exception 'A loja está fechada para novos pedidos.';
    end if;
    if not v_timing_confirmed then
      if payload->>'delivery_type'='delivery' then raise exception 'Confirme que aceita a entrega conforme a próxima janela disponível.'; end if;
      raise exception 'Confirme que aceita retirar o pedido conforme a próxima janela da loja.';
    end if;
  end if;

  v_payment_method := coalesce(nullif(payload->>'payment_method',''),'confirm');
  if v_payment_method not in ('confirm','pix','card','cash') then raise exception 'Forma de pagamento inválida.'; end if;
  if v_payment_method='pix' and not v_store.pix_enabled then raise exception 'PIX indisponível.'; end if;
  if v_payment_method='card' and (not v_store.card_payment_enabled or not coalesce(v_store.show_whatsapp,false) or nullif(trim(coalesce(v_store.whatsapp,'')),'') is null) then raise exception 'Pagamento por cartão exige WhatsApp disponível na loja.'; end if;
  if v_payment_method='cash' and not v_store.cash_payment_enabled then raise exception 'Dinheiro indisponível.'; end if;
  if v_payment_method='confirm' and not v_store.confirmation_payment_enabled then raise exception 'Pagamento a combinar indisponível.'; end if;

  if payload->>'delivery_type'='delivery' then
    begin select * into v_zone from public.food_delivery_zones where id=(payload->>'delivery_zone_id')::uuid and store_id=v_store.id and active; exception when others then raise exception 'Bairro de entrega inválido.'; end;
    if v_zone.id is null then raise exception 'Bairro de entrega indisponível.'; end if;
    v_delivery_fee := v_zone.fee;
  end if;
  if jsonb_typeof(payload->'items')<>'array' or jsonb_array_length(payload->'items')=0 then raise exception 'Carrinho vazio.'; end if;
  if jsonb_array_length(payload->'items')>50 then raise exception 'O pedido excede o limite de itens.'; end if;

  for v_item in select * from jsonb_array_elements(payload->'items') loop
    begin v_product_id := (v_item->>'product_id')::uuid; exception when others then raise exception 'Produto inválido.'; end;
    select * into v_product from public.food_products p
      where p.id=v_product_id and p.store_id=v_store.id and p.active and (p.availability_status='available' or (p.availability_status='sold_out' and p.party_order_enabled and nullif(v_item->>'party_package_weight_grams','') is not null))
        and p.stock_status<>'unavailable'
        and exists(select 1 from public.food_categories c where c.id=p.category_id and c.store_id=p.store_id and c.active);
    if v_product.id is null then raise exception 'Um dos produtos não está mais disponível.'; end if;
    begin v_quantity := (v_item->>'quantity')::integer; exception when others then raise exception 'Quantidade inválida.'; end;
    if v_quantity<1 or v_quantity>99 then raise exception 'Quantidade inválida.'; end if;

    v_party_weight := null;
    if nullif(v_item->>'party_package_weight_grams','') is not null then
      if not coalesce(v_product.party_order_enabled,false) then raise exception 'Este produto não aceita pedidos para eventos.'; end if;
      begin v_party_weight := nullif(v_item->>'party_package_weight_grams','')::numeric; exception when others then raise exception 'Gramatura inválida.'; end;
      if v_party_weight is null or v_party_weight < 1 or v_party_weight > 10000 or v_party_weight <> trunc(v_party_weight) then raise exception 'Gramatura inválida.'; end if;
      if v_quantity < coalesce(v_product.party_minimum_packages, 1) then raise exception 'A encomenda de % exige pelo menos % pacote(s).', v_product.name, coalesce(v_product.party_minimum_packages, 1); end if;
      if v_scheduled_for is null then raise exception 'A encomenda de % precisa de uma data agendada.', v_product.name; end if;
      if (v_scheduled_for at time zone v_timezone)::date < ((now() at time zone v_timezone)::date + coalesce(v_product.party_lead_time_days, 0)) then raise exception 'A encomenda de % precisa de pelo menos % dia(s) de antecedência.', v_product.name, coalesce(v_product.party_lead_time_days, 0); end if;
      v_unit_price := coalesce(nullif(v_product.party_price_per_gram,0) * v_party_weight, v_product.price);
    else
      v_unit_price := coalesce(v_product.promotional_price,v_product.price);
    end if;
    v_options_calculated := '[]'::jsonb;
    for v_group in select og.* from public.food_option_groups og join public.food_product_option_groups pog on pog.option_group_id=og.id and pog.store_id=og.store_id where pog.product_id=v_product.id and pog.store_id=v_store.id and og.active order by pog.sort_order,og.sort_order loop
      select count(distinct(entry->>'item_id'))::integer into v_choice_count from jsonb_array_elements(coalesce(v_item->'options','[]'::jsonb)) entry where entry->>'group_id'=v_group.id::text;
      if v_choice_count<v_group.min_choices then raise exception 'Faltam escolhas obrigatórias em %.',v_group.name; end if;
      if v_choice_count>v_group.max_choices then raise exception 'Quantidade de escolhas excedida em %.',v_group.name; end if;
    end loop;
    for v_option in select * from jsonb_array_elements(coalesce(v_item->'options','[]'::jsonb)) loop
      begin v_group_id:=(v_option->>'group_id')::uuid; v_option_id:=(v_option->>'item_id')::uuid; v_option_quantity:=coalesce((v_option->>'quantity')::integer,1); exception when others then raise exception 'Opção inválida.'; end;
      if v_option_quantity<1 or v_option_quantity>20 then raise exception 'Quantidade da opção inválida.'; end if;
      select og.id group_id,og.name group_name,og.kind,oi.id item_id,oi.name item_name,oi.price_delta into v_option_record from public.food_option_groups og join public.food_product_option_groups pog on pog.option_group_id=og.id and pog.store_id=og.store_id join public.food_option_items oi on oi.group_id=og.id and oi.store_id=og.store_id where pog.product_id=v_product.id and pog.store_id=v_store.id and og.id=v_group_id and oi.id=v_option_id and og.active and oi.active;
      if not found then raise exception 'Uma das opções não está disponível.'; end if;
      if v_option_record.kind<>'addon' and v_option_quantity<>1 then raise exception 'Quantidade inválida para a opção.'; end if;
      if v_option_record.kind='removal' and v_option_record.price_delta<>0 then raise exception 'Remoção com preço inválido.'; end if;
      if exists(select 1 from jsonb_array_elements(v_options_calculated) x where x->>'item_id'=v_option_record.item_id::text) then raise exception 'Opção duplicada.'; end if;
      v_unit_price:=v_unit_price+v_option_record.price_delta*v_option_quantity;
      v_options_calculated:=v_options_calculated||jsonb_build_array(jsonb_build_object('group_id',v_option_record.group_id,'group_name',v_option_record.group_name,'kind',v_option_record.kind,'item_id',v_option_record.item_id,'item_name',v_option_record.item_name,'price_delta',v_option_record.price_delta,'quantity',v_option_quantity));
    end loop;
    if v_unit_price<0 then raise exception 'Preço final inválido.'; end if;
    v_item_total:=round(v_unit_price*v_quantity,2); v_subtotal:=v_subtotal+v_item_total; v_preparation_extra:=greatest(v_preparation_extra,coalesce(v_product.preparation_time_minutes,0));
    v_items_calculated:=v_items_calculated||jsonb_build_array(jsonb_build_object('product_id',v_product.id,'product_name',v_product.name,'quantity',v_quantity,'party_package_weight_grams',v_party_weight,'unit_price',round(v_unit_price,2),'options',v_options_calculated,'item_total',v_item_total));
  end loop;

  v_subtotal:=round(v_subtotal,2); if v_subtotal<v_store.minimum_order then raise exception 'Pedido abaixo do mínimo da loja.'; end if; v_total:=round(v_subtotal+v_delivery_fee,2);
  begin v_review_confirmed:=coalesce((payload->>'review_confirmed')::boolean,false); exception when others then v_review_confirmed:=false; end;
  begin v_needs_change:=coalesce((payload->>'needs_change')::boolean,false); exception when others then v_needs_change:=false; end;
  if v_payment_method<>'cash' then v_needs_change:=false; end if;
  if v_needs_change then begin v_change_for:=(payload->>'change_for')::numeric; exception when others then raise exception 'Valor para troco inválido.'; end; if v_change_for<=v_total then raise exception 'O valor para troco deve ser maior que o total.'; end if; v_change_amount:=round(v_change_for-v_total,2); end if;

  insert into public.food_orders(id,store_id,public_request_id,customer_name,customer_phone,customer_email,delivery_type,desired_date,delivery_address,delivery_zip_code,delivery_street,delivery_number,delivery_complement,delivery_neighborhood,delivery_zone_id,delivery_zone_name,delivery_fee,delivery_city,delivery_state,reference_point,notes,payment_method,review_confirmed,subtotal,total,status,needs_change,change_for,change_amount,scheduled_for,preparation_estimate_minutes,source,stock_location_id,pickup_location_id)
  values(v_order_id,v_store.id,v_request_id,trim(payload->>'customer_name'),trim(payload->>'customer_phone'),nullif(trim(payload->>'customer_email'),''),payload->>'delivery_type',coalesce(v_scheduled_for::date,current_date),case when payload->>'delivery_type'='delivery' then nullif(trim(payload->>'delivery_address'),'') end,case when payload->>'delivery_type'='delivery' then nullif(trim(payload->>'delivery_zip_code'),'') end,case when payload->>'delivery_type'='delivery' then nullif(trim(payload->>'delivery_street'),'') end,case when payload->>'delivery_type'='delivery' then nullif(trim(payload->>'delivery_number'),'') end,case when payload->>'delivery_type'='delivery' then nullif(trim(payload->>'delivery_complement'),'') end,case when payload->>'delivery_type'='delivery' then v_zone.name end,case when payload->>'delivery_type'='delivery' then v_zone.id end,case when payload->>'delivery_type'='delivery' then v_zone.name end,v_delivery_fee,case when payload->>'delivery_type'='delivery' then v_zone.city end,case when payload->>'delivery_type'='delivery' then upper(v_zone.state) end,case when payload->>'delivery_type'='delivery' then nullif(trim(payload->>'reference_point'),'') end,nullif(trim(payload->>'notes'),''),v_payment_method,v_review_confirmed,v_subtotal,v_total,'received',v_needs_change,v_change_for,v_change_amount,v_scheduled_for,greatest(v_store.average_preparation_min,v_store.average_preparation_max)+v_preparation_extra,'site',v_location_id,v_pickup_id) returning food_orders.order_number into v_order_number;
  for v_item in select value from jsonb_array_elements(v_items_calculated) order by (nullif(value->>'party_package_weight_grams','') is not null) loop
    insert into public.food_order_items(order_id,product_id,product_name,quantity,party_package_weight_grams,unit_price,variant_name,variant_price_delta,addons,item_total) values(v_order_id,(v_item->>'product_id')::uuid,v_item->>'product_name',(v_item->>'quantity')::integer,nullif(v_item->>'party_package_weight_grams','')::numeric,(v_item->>'unit_price')::numeric,null,0,coalesce(v_item->'options','[]'::jsonb),(v_item->>'item_total')::numeric) returning id into v_order_item_id;
    for v_option in select * from jsonb_array_elements(coalesce(v_item->'options','[]'::jsonb)) loop
      insert into public.food_order_item_options(order_item_id,option_group_id,option_item_id,group_name,option_name,option_kind,price_delta,quantity) values(v_order_item_id,(v_option->>'group_id')::uuid,(v_option->>'item_id')::uuid,v_option->>'group_name',v_option->>'item_name',v_option->>'kind',(v_option->>'price_delta')::numeric,(v_option->>'quantity')::integer);
    end loop;
  end loop;
  return query select v_order_id,v_order_number,v_total;
end;
$function$;
CREATE OR REPLACE FUNCTION public.food_validate_party_order_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_product public.food_products%rowtype;
  v_order public.food_orders%rowtype;
  v_timezone text;
  v_local_scheduled date;
  v_local_today date;
  v_options_total numeric(12,2) := 0;
  v_base_price numeric(12,2);
  v_party_weight numeric(12,3);
begin
  if new.party_package_weight_grams is null then return new; end if;
  if tg_op='UPDATE' then
    if new.product_id is not distinct from old.product_id and new.quantity is not distinct from old.quantity and new.party_package_weight_grams is not distinct from old.party_package_weight_grams and new.addons is not distinct from old.addons then return new; end if;
  end if;
  select * into v_product
    from public.food_products
   where id = new.product_id;

  if v_product.id is null or not coalesce(v_product.party_order_enabled, false) then
    raise exception 'Este produto não aceita pedidos para eventos.';
  end if;

  if new.quantity < coalesce(v_product.party_minimum_packages, 1) then
    raise exception 'A encomenda de % exige pelo menos % pacote(s).',
      v_product.name, coalesce(v_product.party_minimum_packages, 1);
  end if;

  select * into v_order from public.food_orders where id = new.order_id;
  if v_order.id is null or v_order.scheduled_for is null then
    raise exception 'A encomenda de % precisa de uma data agendada.', v_product.name;
  end if;

  select coalesce(nullif(v_store.opening_hours->>'timezone',''), 'America/Sao_Paulo')
    into v_timezone
    from public.food_stores v_store
   where v_store.id = v_order.store_id;
  v_local_scheduled := v_order.scheduled_for at time zone coalesce(v_timezone, 'America/Sao_Paulo');
  v_local_today := now() at time zone coalesce(v_timezone, 'America/Sao_Paulo');
  if v_local_scheduled < v_local_today + coalesce(v_product.party_lead_time_days, 0) then
    raise exception 'A encomenda de % precisa de pelo menos % dia(s) de antecedência.',
      v_product.name, coalesce(v_product.party_lead_time_days, 0);
  end if;

  v_party_weight := new.party_package_weight_grams;
  if v_party_weight < 1 or v_party_weight > 10000 or v_party_weight <> trunc(v_party_weight) then raise exception 'Gramatura inválida.'; end if;
  new.party_package_weight_grams := v_party_weight;

  select coalesce(sum(
    coalesce(nullif(entry->>'price_delta', '')::numeric, 0)
      * greatest(1, coalesce(nullif(entry->>'quantity', '')::integer, 1))
  ), 0)
    into v_options_total
    from jsonb_array_elements(coalesce(new.addons, '[]'::jsonb)) entry;

  v_base_price := round(coalesce(
    nullif(v_product.party_price_per_gram, 0) * v_party_weight,
    v_product.price
  ), 2);
  new.unit_price := round(v_base_price + v_options_total, 2);
  new.item_total := round(new.unit_price * new.quantity, 2);
  return new;
end;
$function$;
create or replace function public.food_guard_public_item_future_stock()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  o public.food_orders%rowtype;
  p public.food_products%rowtype;
  v_location uuid;
  v_available integer;
  v_days integer;
  v_event boolean := new.party_package_weight_grams is not null;
  v_tz text;
begin
  select * into o from public.food_orders where id=new.order_id;
  if not found or o.source <> 'site' or new.product_id is null then return new; end if;
  select * into p from public.food_products where id=new.product_id and store_id=o.store_id for update;
  if not found then raise exception 'Produto indisponível nesta loja.'; end if;
  if v_event and not coalesce(p.party_order_enabled,false) then raise exception 'Este produto não aceita pedidos para eventos.'; end if;
  if not p.track_stock then return new; end if;
  v_location:=o.stock_location_id;
  if v_location is null then
    select id into v_location from public.food_stock_locations where store_id=o.store_id and is_default;
  end if;
  select greatest(stock_quantity-stock_reserved_quantity,0) into v_available
    from public.food_product_location_stock
    where store_id=o.store_id and product_id=p.id and location_id=v_location for update;
  if not found then raise exception 'Produto sem saldo no local selecionado.'; end if;
  if v_available>=new.quantity then return new; end if;
  if not v_event and (not coalesce(p.made_to_order,false) or v_available>0) then
    raise exception 'Quantidade indisponível para % neste ponto.',p.name;
  end if;
  select coalesce(nullif(opening_hours->>'timezone',''),'America/Sao_Paulo') into v_tz
    from public.food_stores where id=o.store_id;
  v_days:=greatest(1,case when v_event then coalesce(p.party_lead_time_days,0) else coalesce(p.production_days,1) end);
  if o.scheduled_for is null or (o.scheduled_for at time zone v_tz)::date < (now() at time zone v_tz)::date+v_days then
    raise exception 'A encomenda de % requer agendamento com pelo menos % dia(s) de antecedência.',p.name,v_days;
  end if;
  return new;
end $$;
revoke all on function public.food_guard_public_item_future_stock() from public,anon,authenticated;
drop trigger if exists food_guard_public_item_future_stock on public.food_order_items;
create trigger food_guard_public_item_future_stock before insert on public.food_order_items
for each row execute function public.food_guard_public_item_future_stock();
-- O guard geral acima mantém o bloqueio de estoque imediato e valida também as encomendas futuras por modalidade.
drop trigger if exists food_order_items_require_pickup_stock_trg on public.food_order_items;
notify pgrst,'reload schema';
commit;

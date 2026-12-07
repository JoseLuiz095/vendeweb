-- classificação: food (aluguel) com base shared_future. Aditiva e compatível com lojas existentes.
begin;

-- 1. Catálogo público enriquecido com fotos, descrição, categoria, logo/cidade/WhatsApp e offer_id nos itens de combo.
create or replace function public.food_modules_catalog(p_seller uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  base jsonb;
  s_json jsonb;
  enriched_offers jsonb;
  enriched_combos jsonb;
  hold boolean;
  requires_deposit boolean;
begin
  base := public.food_modules_catalog_before_evolution(p_seller);
  select rental_requires_deposit, rental_hold_until_decision
    into requires_deposit, hold
    from public.food_module_settings where store_id = p_seller;

  select to_jsonb(s) into s_json
    from public.food_stores s
    join public.food_module_settings m on m.store_id = s.id
    where s.id = p_seller and s.active and s.archived_at is null
      and (m.events_enabled or m.combos_enabled or m.rentals_enabled or m.custom_enabled);

  if s_json is not null then
    s_json := jsonb_build_object(
      'name', s_json->>'name',
      'logo_url', s_json->>'logo_url',
      'city', nullif(trim(coalesce(s_json->>'city','')), ''),
      'whatsapp', case when coalesce((s_json->>'show_whatsapp')::boolean, true) then nullif(trim(coalesce(s_json->>'whatsapp','')), '') else null end
    );
  end if;

  if to_regclass('public.food_product_images') is not null and to_regclass('public.food_categories') is not null then
    execute $q$
      select coalesce(jsonb_agg(
        x || jsonb_build_object(
          'image_url', (
            select i.url from public.food_module_catalog_sources src
            join public.food_product_images i on i.product_id = src.product_id
            where src.offer_id = (x->>'id')::uuid
            order by i.is_primary desc, i.sort_order asc, i.created_at asc
            limit 1
          ),
          'description', (
            select nullif(trim(coalesce(p.description, '')), '') from public.food_module_catalog_sources src
            join public.food_products p on p.id = src.product_id
            where src.offer_id = (x->>'id')::uuid
            limit 1
          ),
          'category_name', (
            select c.name from public.food_module_catalog_sources src
            join public.food_products p on p.id = src.product_id
            join public.food_categories c on c.id = p.category_id
            where src.offer_id = (x->>'id')::uuid
            limit 1
          )
        )
      ), '[]'::jsonb)
      from jsonb_array_elements($1) x
    $q$ into enriched_offers using coalesce(base->'offers', '[]'::jsonb);
  else
    enriched_offers := coalesce(base->'offers', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(
    c || jsonb_build_object(
      'store_only', coalesce((select store_only from public.food_combo_versions where id = (c->>'id')::uuid), false),
      'items', coalesce((
        select jsonb_agg(
          it || jsonb_build_object('offer_id', (select ci.offer_id from public.food_combo_items ci where ci.id = (it->>'id')::uuid))
        )
        from jsonb_array_elements(c->'items') it
      ), '[]'::jsonb)
    )
  ), '[]'::jsonb)
  into enriched_combos
  from jsonb_array_elements(coalesce(base->'combos', '[]'::jsonb)) c;

  return jsonb_build_object(
    'store', s_json,
    'offers', enriched_offers,
    'combos', enriched_combos,
    'rental_requires_deposit', coalesce(requires_deposit, false),
    'rental_hold_until_decision', coalesce(hold, false)
  );
end $$;
revoke all on function public.food_modules_catalog(uuid) from public;
grant execute on function public.food_modules_catalog(uuid) to anon,authenticated,service_role;

-- 2. Visão do cliente inclui WhatsApp da loja e flag rental_hold_until_decision para fluxo de pagamento e comprovante.
create or replace function food_modules_private.food_modules_customer_view(p_order uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select food_modules_private.food_modules_customer_view_before_evolution(p_order)||jsonb_build_object(
   'store_only',coalesce((select v.store_only from public.food_module_orders o join public.food_combo_versions v on v.id=o.version_id where o.id=p_order),false),
   'store_whatsapp',(select nullif(trim(coalesce(to_jsonb(s)->>'whatsapp','')),'') from public.food_stores s join public.food_module_orders o on o.seller_store_id=s.id where o.id=p_order),
   'rental_hold_until_decision',coalesce((select m.rental_hold_until_decision from public.food_module_settings m join public.food_module_orders o on o.seller_store_id=m.store_id where o.id=p_order),false),
   'rentals',coalesce((select jsonb_agg(jsonb_build_object('name',i.snapshot->>'name','status',r.status,'starts_at',r.starts_at,'ends_at',r.ends_at,'checked_out',r.checked_out_at is not null,'returned',r.returned_at is not null,'deposit_cents',r.deposit_cents)) from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id where i.order_id=p_order),'[]'::jsonb))
$$;
revoke all on function food_modules_private.food_modules_customer_view(uuid) from public,anon,authenticated;

-- 3. Permitir concluir revisão ('freeze') em lojas de aluguel mesmo quando Pix ainda não está habilitado (direciona para WhatsApp).
create or replace function public.food_modules_customer(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 o public.food_module_orders%rowtype; s public.food_stores%rowtype; m public.food_module_settings%rowtype;
 offer public.food_module_offers%rowtype; ci record; x jsonb; terms jsonb; arr jsonb; part uuid; item uuid; ord uuid;
 seller uuid; ver uuid; org uuid; token text; req uuid; qty integer; limit_qty integer; lead integer; urgent boolean;
 starts timestamptz; ends timestamptz; unit_cents bigint; base_cents bigint; line_cents bigint; discount integer; urgency_rate integer;
begin
 -- ACL service_role: somente a nova Edge Function valida origem, Turnstile e rate limit.
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' and session_user<>'postgres' then raise exception 'Acesso negado.' using errcode='42501'; end if;
 token:=p_data->>'token';
 if token is null or token !~ '^[a-f0-9]{64}$' then raise exception 'Credencial inválida.' using errcode='42501'; end if;
 if p_action='create' then
   seller:=(p_data->>'seller_store_id')::uuid; req:=(p_data->>'request_id')::uuid;
   perform pg_advisory_xact_lock(hashtextextended(seller::text||req::text,0));
   select * into o from public.food_module_orders where seller_store_id=seller and request_id=req;
   if found then
     if o.capability_hash<>sha256(convert_to(token,'UTF8')) then raise exception 'Credencial inválida.' using errcode='42501'; end if;
     return food_modules_private.food_modules_customer_view(o.id);
   end if;
   select * into strict s from public.food_stores where id=seller;
   select * into strict m from public.food_module_settings where store_id=seller;
   starts:=(p_data->>'scheduled_for')::timestamptz; ends:=(p_data->>'ends_at')::timestamptz;
   if starts is null or ends is null or starts<=now() or ends<=starts or ends>starts+interval '30 days' then raise exception 'Informe agendamento e término futuros válidos (até 30 dias).'; end if;
   ver:=nullif(p_data->>'version_id','')::uuid;
   if ver is not null then
     if not food_modules_private.food_modules_enabled(seller,'combos') then raise exception 'Combos desativados.'; end if;
     perform 1 from public.food_combo_versions where id=ver and seller_store_id=seller and published for update;
     if not found then raise exception 'Combo indisponível.'; end if;
     select jsonb_agg(jsonb_build_object('offer_id',i.offer_id,'quantity',i.quantity,'combo_item_id',i.id,'terms',i.snapshot,'discount_bps',i.discount_bps)) into arr
       from public.food_combo_items i where i.version_id=ver and i.approval='approved';
     if exists(select 1 from public.food_combo_items where version_id=ver and approval<>'approved') then raise exception 'Combo sem aprovação.'; end if;
   else
     arr:=p_data->'items';
   end if;
   if jsonb_typeof(arr) is distinct from 'array' or jsonb_array_length(arr) not between 1 and 50 then raise exception 'Pedido precisa de 1 a 50 itens.'; end if;
   insert into public.food_module_orders(organization_id,seller_store_id,version_id,request_id,capability_hash,customer_name,customer_phone,scheduled_for,ends_at)
     values(m.organization_id,seller,ver,req,sha256(convert_to(token,'UTF8')),trim(p_data->>'customer_name'),trim(p_data->>'customer_phone'),starts,ends) returning id into ord;
   -- Locks em ordem estável impedem overselling e reservas simultâneas do mesmo ativo.
   for x in select value from jsonb_array_elements(arr) order by value->>'offer_id' loop
     select * into strict offer from public.food_module_offers where id=(x->>'offer_id')::uuid and active and published for update;
     if ver is null and offer.store_id<>seller then raise exception 'Venda direta exige oferta da loja vendedora.'; end if;
     if not food_modules_private.food_modules_enabled(offer.store_id,case offer.kind when 'rental' then 'rentals' when 'custom' then 'custom' when 'printing3d' then 'custom' else 'events' end)
       or (ver is not null and not food_modules_private.food_modules_enabled(offer.store_id,'combos')) then raise exception 'Módulo do fornecedor desativado.'; end if;
     select * into strict m from public.food_module_settings where store_id=offer.store_id;
     qty:=(x->>'quantity')::integer;
     terms:=case when ver is null then jsonb_build_object('name',offer.name,'kind',offer.kind,'price_cents',offer.price_cents,'ready_now',offer.ready_now,'max_quantity',offer.max_quantity,'lead_hours',offer.lead_hours) else x->'terms' end;
     limit_qty:=least(offer.max_quantity,m.max_quantity,(terms->>'max_quantity')::integer);
     if qty is null or qty<1 or qty>limit_qty then raise exception 'Quantidade excede limite do fornecedor.'; end if;
     lead:=greatest(offer.lead_hours,m.lead_hours,(terms->>'lead_hours')::integer);
     urgent:=starts<now()+make_interval(hours=>lead); urgency_rate:=case when urgent then m.urgency_bps else 0 end;
     discount:=case when ver is null then 0 else (x->>'discount_bps')::integer end;
     unit_cents:=(terms->>'price_cents')::bigint;
     base_cents:=round(unit_cents::numeric*qty*(10000-discount)/10000);
     line_cents:=round(base_cents::numeric*(10000+urgency_rate)/10000);
     terms:=terms||jsonb_build_object('lead_hours',lead,'max_quantity',limit_qty,'urgent',urgent,'urgency_bps',urgency_rate,'discount_bps',discount,'stock_tracked',offer.stock_quantity is not null);
     if offer.kind='rental' then
       if qty<>1 then raise exception 'Cadastre cada ativo de aluguel separadamente; quantidade deve ser 1.'; end if;
       perform 1 from public.food_rental_assets where offer_id=offer.id and not maintenance for update;
       if not found then raise exception 'Ativo em manutenção ou indisponível.'; end if;
       -- Conflito e quantidade são decididos pelo guard food_rental_guard (com locks), inclusive reservas pendentes.
     end if;
     if offer.stock_quantity is not null then
       if offer.stock_quantity-offer.reserved_quantity<qty then raise exception 'Saldo destinado ao módulo insuficiente.'; end if;
       update public.food_module_offers set reserved_quantity=reserved_quantity+qty where id=offer.id;
     end if;
     insert into public.food_module_order_parts(order_id,organization_id,store_id,code,scheduled_for,urgency)
       select ord,offer.organization_id,offer.store_id,code,starts,case when urgent then 'pending' else 'not_needed' end from public.food_module_orders where id=ord
       on conflict(order_id,store_id) do update set urgency=case when excluded.urgency='pending' then 'pending' else food_module_order_parts.urgency end returning id into part;
     insert into public.food_module_order_items(order_id,part_id,organization_id,store_id,offer_id,combo_item_id,quantity,snapshot,total_cents)
       values(ord,part,offer.organization_id,offer.store_id,offer.id,case when ver is not null then (x->>'combo_item_id')::uuid end,qty,terms,line_cents) returning id into item;
     if offer.kind='rental' then
       insert into public.food_rental_reservations(offer_id,item_id,organization_id,store_id,starts_at,ends_at) values(offer.id,item,offer.organization_id,offer.store_id,starts,ends);
     end if;
     perform food_modules_private.food_modules_audit(offer.store_id,'part.created',part);
   end loop;
   perform food_modules_private.food_modules_recalculate(ord);
   perform food_modules_private.food_modules_audit(seller,'order.created',ord);
 else
   ord:=(p_data->>'order_id')::uuid;
   select * into strict o from public.food_module_orders where id=ord for update;
   if o.capability_hash<>sha256(convert_to(token,'UTF8')) then raise exception 'Credencial inválida.' using errcode='42501'; end if;
   if p_action='remove' then
     if o.status<>'draft' or o.expires_at<=now() then raise exception 'Revisão encerrada ou expirada.'; end if;
     item:=(p_data->>'item_id')::uuid;
     perform 1 from public.food_module_order_items where id=item and order_id=ord and status='active';
     if not found then raise exception 'Item indisponível.'; end if;
     perform food_modules_private.food_modules_release(item,'removed');
     perform food_modules_private.food_modules_recalculate(ord);
     perform food_modules_private.food_modules_audit(o.seller_store_id,'customer.item_removed',item);
   elsif p_action='freeze' then
     if o.status not in ('draft','payment_pending') or o.expires_at<=now() or o.total_cents<=0 then raise exception 'Pedido indisponível ou vazio.'; end if;
     if exists(select 1 from public.food_module_order_parts where order_id=ord and total_cents>0 and urgency in ('pending','rejected')) then raise exception 'Prazo mínimo não atendido: aguarde decisão de urgência dos fornecedores ou remova os itens recusados.'; end if;
     select * into strict s from public.food_stores where id=o.seller_store_id;
     if not s.pix_enabled and not exists(select 1 from public.food_module_settings where store_id=o.seller_store_id and rentals_enabled) then
       raise exception 'Pix da loja vendedora indisponível.';
     end if;
     if o.total_cents is distinct from (p_data->>'expected_cents')::bigint then raise exception 'Total alterado. Revise o pedido.'; end if;
     update public.food_module_orders set status='payment_pending',charged_cents=total_cents,
       pix_snapshot=case when s.pix_enabled then jsonb_build_object('receiptMode',s.pix_receipt_mode,'key',s.pix_key,'copyPaste',s.pix_copy_paste,'receiver',s.pix_holder_name,'city',s.city) else null end
       where id=ord;
     perform food_modules_private.food_modules_audit(o.seller_store_id,'charge.created',ord);
   elsif p_action<>'get' then raise exception 'Comando público desconhecido.';
   end if;
 end if;
 return food_modules_private.food_modules_customer_view(ord);
end $$;
revoke all on function public.food_modules_customer(text,jsonb) from public,anon,authenticated;
grant execute on function public.food_modules_customer(text,jsonb) to service_role;

-- 4. Permitir que o lojista atualize a quantidade de unidades (units) em rental_asset.
create or replace function public.food_rental_command_v1(p_store uuid,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare org uuid; offer uuid; ord uuid; r public.food_rental_reservations%rowtype; a public.food_rental_assets%rowtype; k text; list jsonb;
begin
 select organization_id into org from public.food_module_stores where store_id=p_store;
 if auth.uid() is null or not coalesce(food_modules_private.food_modules_access(org,p_store,true),false) then
   raise exception 'Acesso negado.' using errcode='42501';
 end if;
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Dados inválidos.'; end if;
 -- Mesma ordem do comando administrativo legado: configuração, pedido, oferta, ativo, reserva.
 perform 1 from public.food_module_settings where store_id=p_store for update;
 if p_action='rental_asset' then
   offer:=(p_data->>'offer_id')::uuid;
 else
   select rr.offer_id,i.order_id into offer,ord from public.food_rental_reservations rr
     join public.food_module_order_items i on i.id=rr.item_id where rr.id=(p_data->>'id')::uuid and rr.store_id=p_store;
   if not found then raise exception 'Reserva indisponível.'; end if;
   perform 1 from public.food_module_orders where id=ord for update;
 end if;
 perform 1 from public.food_module_offers where id=offer and store_id=p_store for update;
 select * into a from public.food_rental_assets where offer_id=offer and store_id=p_store for update;
 if not found then raise exception 'Ativo indisponível.'; end if;
 if p_action='rental_asset' then
   if p_data ? 'maintenance' and jsonb_typeof(p_data->'maintenance') is distinct from 'boolean' then raise exception 'Informe a situação da manutenção.'; end if;
   if not (p_data ? 'maintenance') and not (p_data ? 'units') and not (p_data ? 'notes') then raise exception 'Informe a situação da manutenção.'; end if;
   if p_data ? 'units' then
     if jsonb_typeof(p_data->'units') is distinct from 'number'
        or (p_data->>'units')::numeric <> trunc((p_data->>'units')::numeric)
        or (p_data->>'units')::integer not between 1 and 1000 then
       raise exception 'Quantidade de unidades deve ser um inteiro entre 1 e 1000.';
     end if;
   end if;
   update public.food_rental_assets set
     maintenance=case when p_data ? 'maintenance' then (p_data->>'maintenance')::boolean else maintenance end,
     maintenance_notes=case when p_data ? 'notes' then left(coalesce(p_data->>'notes',''),2000) else maintenance_notes end,
     units=case when p_data ? 'units' then (p_data->>'units')::integer else units end
     where offer_id=offer;
 else
   select * into strict r from public.food_rental_reservations where id=(p_data->>'id')::uuid and store_id=p_store for update;
   if p_action='rental_update' then
     foreach k in array array['assembly_checklist','return_checklist'] loop
       if p_data ? k then
         list:=p_data->k;
         if jsonb_typeof(list) is distinct from 'array' then raise exception 'Checklist inválido.'; end if;
         if jsonb_array_length(list)>50 or exists(select 1 from jsonb_array_elements(list) x
           where jsonb_typeof(x) is distinct from 'object' or jsonb_typeof(x->'label') is distinct from 'string'
             or length(x->>'label') not between 1 and 200 or jsonb_typeof(x->'checked') is distinct from 'boolean') then raise exception 'Checklist inválido.'; end if;
       end if;
     end loop;
     if p_data ? 'deposit_cents' and ((p_data->>'deposit_cents') is null or (p_data->>'deposit_cents')::bigint<0) then raise exception 'Sinal inválido.'; end if;
     if (p_data ? 'deposit_cents' or p_data ? 'deposit_reference') and coalesce((p_data->>'deposit_cents')::bigint,r.deposit_cents)>0
       and length(trim(coalesce(case when p_data ? 'deposit_reference' then p_data->>'deposit_reference' else r.deposit_reference end,'')))=0 then
       raise exception 'Informe a referência do sinal manual.';
     end if;
     update public.food_rental_reservations set
       deposit_cents=case when p_data ? 'deposit_cents' then (p_data->>'deposit_cents')::bigint else deposit_cents end,
       deposit_reference=case when p_data ? 'deposit_reference' then nullif(left(trim(p_data->>'deposit_reference'),200),'') else deposit_reference end,
       contract=case when p_data ? 'contract' then left(coalesce(p_data->>'contract',''),20000) else contract end,
       assembly_checklist=coalesce(p_data->'assembly_checklist',assembly_checklist),return_checklist=coalesce(p_data->'return_checklist',return_checklist)
       where id=r.id;
   elsif p_action='rental_checkout' then
     if r.checked_out_at is not null then return jsonb_build_object('id',r.id,'already_recorded',true); end if;
     if r.status<>'reserved' or a.maintenance then raise exception 'Reserva cancelada, devolvida ou equipamento em manutenção.'; end if;
     if exists(select 1 from public.food_module_orders where id=ord and (status='cancelled' or (status in ('draft','payment_pending') and expires_at<=now()))) then
       raise exception 'Pedido cancelado ou expirado. Revise a reserva antes da saída.';
     end if;
     if coalesce(p_data->>'method','') not in ('pickup','delivery') then raise exception 'Informe retirada ou entrega.'; end if;
     if exists(select 1 from public.food_rental_reservations u where u.offer_id=offer and u.id<>r.id and u.checked_out_at is not null and u.returned_at is null) then
       raise exception 'Equipamento ainda não devolvido em outra reserva.';
     end if;
     if exists(select 1 from public.food_rental_reservations u where u.offer_id=offer and u.id<>r.id and u.status='reserved'
       and u.starts_at<greatest(r.ends_at,clock_timestamp()) and u.ends_at>least(r.starts_at,clock_timestamp())) then
       raise exception 'Saída antecipada ou atrasada conflita com outra reserva.';
     end if;
     perform public.food_rental_command_v1(p_store,'rental_update',jsonb_build_object('id',r.id)||case when p_data ? 'assembly_checklist' then jsonb_build_object('assembly_checklist',p_data->'assembly_checklist') else '{}'::jsonb end);
     update public.food_rental_reservations set checked_out_at=clock_timestamp(),checked_out_by=auth.uid(),handover_method=p_data->>'method' where id=r.id;
   elsif p_action='rental_return' then
     if r.returned_at is not null then return jsonb_build_object('id',r.id,'already_recorded',true); end if;
     if r.checked_out_at is null then raise exception 'Registre a saída antes da devolução.'; end if;
     if length(trim(coalesce(p_data->>'notes','')))=0 then raise exception 'Informe as condições na devolução.'; end if;
     if p_data ? 'maintenance' and jsonb_typeof(p_data->'maintenance') is distinct from 'boolean' then raise exception 'Manutenção inválida.'; end if;
     perform public.food_rental_command_v1(p_store,'rental_update',jsonb_build_object('id',r.id)||case when p_data ? 'return_checklist' then jsonb_build_object('return_checklist',p_data->'return_checklist') else '{}'::jsonb end);
     update public.food_rental_reservations set returned_at=clock_timestamp(),returned_by=auth.uid(),return_notes=left(trim(p_data->>'notes'),2000),
       status=case when status='cancelled' then status else 'returned' end where id=r.id;
     -- A devolução nunca conclui uma manutenção preexistente.
     if coalesce((p_data->>'maintenance')::boolean,false) then
       update public.food_rental_assets set maintenance=true,maintenance_notes=left(trim(p_data->>'notes'),2000) where offer_id=offer;
     end if;
   elsif p_action='rental_followup' then
     if length(trim(coalesce(p_data->>'notes','')))=0 then raise exception 'Descreva o acompanhamento.'; end if;
     insert into public.food_rental_events(organization_id,store_id,offer_id,reservation_id,actor_id,action,details)
       values(org,p_store,offer,r.id,auth.uid(),'followup',jsonb_build_object('notes',left(trim(p_data->>'notes'),2000)));
   else raise exception 'Comando de aluguel desconhecido.';
   end if;
 end if;
 perform food_modules_private.food_modules_audit(p_store,p_action,coalesce(r.id,offer),
   case when p_action='rental_update' then (select jsonb_build_object('deposit_cents',deposit_cents) from public.food_rental_reservations where id=r.id) else '{}'::jsonb end);
 return jsonb_build_object('id',coalesce(r.id,offer));
end $$;
revoke all on function public.food_rental_command_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.food_rental_command_v1(uuid,text,jsonb) to authenticated;

notify pgrst,'reload schema';
commit;

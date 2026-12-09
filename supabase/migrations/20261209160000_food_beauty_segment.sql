-- shared_future: enable Beauty as a distinct segment; no production apply.
begin;
alter table public.food_business_profiles
  drop constraint food_business_profiles_primary_segment_check;
alter table public.food_business_profiles
  add constraint food_business_profiles_primary_segment_check
  check (primary_segment in ('food','florist','retail','rentals','personal','nutrition','creator','confectionery','printing3d','services','fitness','beauty'));

create or replace function food_business_private.segment_defaults(p_segment text)
returns text[] language sql immutable set search_path='' as $$
  select case p_segment
    when 'personal' then array['clients','appointments','training']
    when 'fitness' then array['clients','appointments','training']
    when 'nutrition' then array['clients','appointments','nutrition']
    when 'creator' then array['creator']
    when 'florist' then array['florist']
    when 'rentals' then array['clients','appointments']
    when 'services' then array['clients','appointments']
    when 'beauty' then array['clients','appointments']
    else array[]::text[] end;
$$;

create or replace function food_business_private.set_segment(p_store uuid,p_segment text,p_preserve_legacy boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare defaults text[]; old_profile public.food_business_profiles%rowtype; m text; flags public.food_module_settings%rowtype;
begin
 if auth.uid() is null and coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'Sessão obrigatória.' using errcode='42501'; end if;
 if p_segment not in ('food','florist','retail','rentals','personal','nutrition','creator','confectionery','printing3d','services','fitness','beauty') or p_segment is null then raise exception 'Segmento inválido.' using errcode='22023'; end if;
 if p_segment='fitness' and exists(select 1 from public.food_products where store_id=p_store and active) then raise exception 'Oculte os produtos existentes antes de ativar Fitness/Academia; preços e estoque precisam de revisão.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('food-business:'||p_store::text,0));
 select * into old_profile from public.food_business_profiles where store_id=p_store for update;
 select * into flags from public.food_module_settings where store_id=p_store;
 if old_profile.store_id is null and (coalesce(flags.events_enabled,false) or coalesce(flags.combos_enabled,false) or coalesce(flags.rentals_enabled,false) or coalesce(flags.custom_enabled,false)) and not (p_preserve_legacy and food_business_private.is_master()) then
   raise exception 'Este negócio possui módulos legados ativos. O Master precisa preservar os direitos existentes antes da inicialização.' using errcode='22023';
 end if;
 defaults:=food_business_private.segment_defaults(p_segment);
 insert into public.food_business_profiles(store_id,primary_segment,initialized_by) values(p_store,p_segment,auth.uid())
 on conflict(store_id) do update set primary_segment=excluded.primary_segment,updated_at=now();
 update public.food_business_entitlements set enabled=false,updated_at=now(),reason='Pacote do segmento anterior substituído' where store_id=p_store and source='segment' and not(module_code=any(defaults));
 foreach m in array defaults loop
  insert into public.food_business_entitlements(store_id,module_code,enabled,source,reason,granted_by) values(p_store,m,true,'segment','Incluído no segmento principal',auth.uid())
  on conflict(store_id,module_code) do update set enabled=true,source='segment',reason=excluded.reason,expires_at=null,granted_by=excluded.granted_by,updated_at=now();
 end loop;
 if old_profile.store_id is null and p_preserve_legacy and food_business_private.is_master() then
  foreach m in array array['events','combos','rentals','custom'] loop
   if (case m when 'events' then flags.events_enabled when 'combos' then flags.combos_enabled when 'rentals' then flags.rentals_enabled else flags.custom_enabled end) then
    insert into public.food_business_entitlements(store_id,module_code,enabled,source,reason,granted_by) values(p_store,m,true,'exception','Migração de direitos existentes',auth.uid())
    on conflict(store_id,module_code) do nothing;
   end if;
  end loop;
 end if;
 if exists(select 1 from public.food_business_entitlements e cross join lateral unnest(food_business_private.dependencies(e.module_code)) dep where e.store_id=p_store and e.enabled and not food_business_private.granted(p_store,dep)) then
  raise exception 'A mudança removeria uma dependência de módulo ativo. Revise as concessões no Master.' using errcode='22023';
 end if;
 update public.food_stores set visual_theme=coalesce(visual_theme,'{}'::jsonb)||jsonb_build_object('businessSegment',p_segment),updated_at=now() where id=p_store;
 insert into public.food_business_audit(store_id,actor_id,action,details) values(p_store,auth.uid(),'set_segment',jsonb_build_object('previous_segment',old_profile.primary_segment,'segment',p_segment,'preserve_legacy',p_preserve_legacy));
end;
$$;


create or replace function public.food_catalog_initialize_v1(p_store uuid,p_segment text,p_offering text,p_categories jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; label text; category_slug text; position integer:=0;
begin
 if not (coalesce(auth.role(),'')='service_role' or public.food_is_platform_admin() or
   (public.food_is_store_admin(p_store) and exists(select 1 from public.food_store_users where store_id=p_store and user_id=auth.uid() and active and role='owner'))) then
   raise exception 'Sem permissão para preparar este catálogo.' using errcode='42501';
 end if;
 perform 1 from public.food_stores where id=p_store and archived_at is null for update;
 if not found then raise exception 'Loja indisponível.'; end if;
 if exists(select 1 from public.food_catalog_initializations where store_id=p_store) then
   return jsonb_build_object('existing',true);
 end if;
 if p_segment is null or p_segment not in ('food','confectionery','retail','printing3d','rentals','services','florist','personal','fitness','nutrition','creator','beauty') then
   raise exception 'Ramo inválido.' using errcode='22023';
 end if;
 if length(trim(coalesce(p_offering,'')))<2 or length(p_offering)>500 or jsonb_typeof(p_categories) is distinct from 'array' then
   raise exception 'Informe o que será vendido e as categorias iniciais.' using errcode='22023';
 end if;
 if jsonb_array_length(p_categories)<1 or jsonb_array_length(p_categories)>12 then raise exception 'Informe entre 1 e 12 categorias.' using errcode='22023'; end if;
 -- No existing category is updated, hidden or removed, including conflicting slugs.
 for item in select value from jsonb_array_elements(p_categories) loop
   if jsonb_typeof(item)<>'string' then raise exception 'Categoria inválida.' using errcode='22023'; end if;
   label:=trim(item#>>'{}');
   category_slug:=trim(both '-' from regexp_replace(lower(translate(label,'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),'[^a-z0-9]+','-','g'));
   if length(label)<2 or length(label)>80 or category_slug='' then raise exception 'Categorias devem ter entre 2 e 80 caracteres.' using errcode='22023'; end if;
   position:=position+10;
   insert into public.food_categories(store_id,name,slug,active,sort_order)
   values(p_store,label,category_slug,true,position) on conflict(store_id,slug) do nothing;
 end loop;
 insert into public.food_catalog_initializations(store_id,offering,categories) values(p_store,trim(p_offering),p_categories);
 return jsonb_build_object('existing',false,'categories',p_categories);
end $$;
revoke all on function public.food_catalog_initialize_v1(uuid,text,text,jsonb) from public,anon;
grant execute on function public.food_catalog_initialize_v1(uuid,text,text,jsonb) to authenticated,service_role;


-- Extend commercial configuration without changing any existing subscription.
alter table public.food_segment_plan_prices drop constraint food_segment_plan_prices_segment_check;
alter table public.food_segment_plan_prices add constraint food_segment_plan_prices_segment_check check(segment in ('creator','personal','services','confectionery','printing3d','rentals','retail','florist','nutrition','food','fitness','beauty'));
insert into public.food_segment_plan_prices(segment,essential_cents,starter_cents,professional_cents)
select 'beauty',essential_cents,starter_cents,professional_cents from public.food_segment_plan_prices where segment='services' on conflict do nothing;
alter table food_segment_billing_private.store_selection drop constraint store_selection_active_segments_check, drop constraint store_selection_next_segments_check;
alter table food_segment_billing_private.store_selection add constraint store_selection_active_segments_check check(cardinality(active_segments) between 1 and 12), add constraint store_selection_next_segments_check check(cardinality(next_segments) between 1 and 12);
create or replace function food_segment_billing_private.tier_cents(p_segments text[], p_code text)
returns integer language plpgsql stable set search_path='' as $$
declare amount integer; matched integer;
begin
 select max(case p_code when 'ESSENTIAL' then essential_cents when 'STARTER' then starter_cents when 'PROFESSIONAL' then professional_cents end),count(p.segment)
 into amount,matched from unnest(p_segments) s(segment) left join public.food_segment_plan_prices p on p.segment=s.segment;
 if amount is null or coalesce(cardinality(p_segments),0) not between 1 and 12 or matched<>cardinality(p_segments)
 or matched<>(select count(distinct x) from unnest(p_segments) x)
 then raise exception 'Ramo ou plano inválido.' using errcode='22023'; end if;
 return amount;
end $$;
revoke all on function food_segment_billing_private.tier_cents(text[],text) from public,anon,authenticated;


commit;

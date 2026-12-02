begin;

-- Core: initialization is explicit and independent of operational entitlements.
create table public.food_catalog_initializations (
 store_id uuid primary key references public.food_stores(id) on delete cascade,
 offering text not null check (length(offering)<=500),
 categories jsonb not null,
 initialized_at timestamptz not null default now()
);
alter table public.food_catalog_initializations enable row level security;
revoke all on public.food_catalog_initializations from public,anon,authenticated;
grant all on public.food_catalog_initializations to service_role;

create function public.food_catalog_initialize_v1(p_store uuid,p_segment text,p_offering text,p_categories jsonb)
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
 if p_segment is null or p_segment not in ('food','confectionery','retail','printing3d','rentals','services','florist','personal','fitness','nutrition','creator') then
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

-- Preserve the geographical setup; remove the unconditional food category seed.
create or replace function public.food_platform_seed_new_store(p_store_id uuid,p_city text,p_state text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.food_stores where id=p_store_id and visual_theme->>'businessSegment'='fitness') then return; end if;
 if lower(trim(coalesce(p_city,'')))='linhares' and upper(trim(coalesce(p_state,'')))='ES' then
   insert into public.food_delivery_zones(store_id,name,aliases,city,state,fee,active,sort_order)
   select p_store_id,x.name,'{}'::text[],'Linhares','ES',0,false,x.ord*10
   from unnest(array['Centro','Aviso','Interlagos','Shell','Jardim Laguna']) with ordinality x(name,ord)
   where not exists(select 1 from public.food_delivery_zones dz where dz.store_id=p_store_id and lower(dz.name)=lower(x.name));
 end if;
end $$;

create function public.food_complete_self_service_signup_v3(
 p_store_name text default null,p_owner_name text default null,p_plan_code text default null,
 p_city text default null,p_state text default null,p_contact_phone text default null,p_business_document text default null,
 p_segment text default 'food',p_offering text default null,p_categories jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; store uuid;
begin
 result:=public.food_complete_self_service_signup_v2(p_store_name,p_owner_name,p_plan_code,p_city,p_state,p_contact_phone,p_business_document);
 if coalesce((result->>'existing')::boolean,false) then return result; end if;
 store:=(result->>'storeId')::uuid;
 perform public.food_business_initialize(store,p_segment);
 perform public.food_catalog_initialize_v1(store,p_segment,p_offering,p_categories);
 return result||jsonb_build_object('catalogConfigured',true);
end $$;
revoke all on function public.food_complete_self_service_signup_v3(text,text,text,text,text,text,text,text,text,jsonb) from public,anon;
grant execute on function public.food_complete_self_service_signup_v3(text,text,text,text,text,text,text,text,text,jsonb) to authenticated,service_role;

create function public.food_complete_self_service_signup_for_user_v2(
 p_user_id uuid,p_store_name text default null,p_owner_name text default null,p_plan_code text default null,
 p_city text default null,p_state text default null,p_contact_phone text default null,p_business_document text default null,
 p_segment text default 'food',p_offering text default null,p_categories jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Acesso restrito ao cadastro seguro.' using errcode='42501'; end if;
 if p_user_id is null then raise exception 'Usuário não informado.'; end if;
 perform set_config('request.jwt.claim.sub',p_user_id::text,true);
 return public.food_complete_self_service_signup_v3(p_store_name,p_owner_name,p_plan_code,p_city,p_state,p_contact_phone,p_business_document,p_segment,p_offering,p_categories);
end $$;
revoke all on function public.food_complete_self_service_signup_for_user_v2(uuid,text,text,text,text,text,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.food_complete_self_service_signup_for_user_v2(uuid,text,text,text,text,text,text,text,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;

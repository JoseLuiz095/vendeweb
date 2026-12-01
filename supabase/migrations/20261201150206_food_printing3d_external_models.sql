-- shared_future: importação assistida; nenhum acesso autenticado ao MakerWorld.
begin;
create table public.food_print_external_models (
 product_id uuid primary key,store_id uuid not null,
 source_url text not null check(length(source_url)<=1000 and source_url ~ '^https://makerworld[.]com/([a-z]{2}/)?models/[0-9]+([-/]|$)'),
 author text not null default '' check(length(author)<=200),license_name text not null default '' check(length(license_name)<=300),
 permission text not null default 'unknown' check(permission in ('unknown','confirmed','prohibited')),
 evidence_url text not null default '' check(length(evidence_url)<=1000),attribution text not null default '' check(length(attribution)<=2000),
 own_images boolean not null default false,price_reviewed boolean not null default false,import_hash text not null,reviewed_at timestamptz,reviewed_by uuid references auth.users(id),
 metadata jsonb,costs jsonb,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 foreign key(product_id,store_id) references public.food_products(id,store_id) on delete cascade,
 check(permission<>'confirmed' or (length(trim(author))>0 and length(trim(license_name))>0 and evidence_url ~ '^https://[^ /]+/' and reviewed_at is not null))
);
create index food_print_external_models_store on public.food_print_external_models(store_id);
alter table public.food_print_external_models enable row level security;
revoke all on public.food_print_external_models from public,anon,authenticated;
grant select on public.food_print_external_models to authenticated;
create policy food_print_external_models_read on public.food_print_external_models for select to authenticated using(public.food_is_store_admin(store_id));

-- A escrita privilegiada é privada, autenticada e limitada ao ramo e à loja.
create function food_modules_private.print_external_model(p_store uuid,p_product uuid,p_model jsonb,p_draft jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare oldrow public.food_print_external_models%rowtype; permission_value text; source text; draft_price numeric;
begin
 if auth.uid() is null or not coalesce(public.food_is_store_admin(p_store),false)
 or not coalesce(food_modules_private.food_modules_enabled(p_store,'custom'),false)
 or not exists(select 1 from public.food_business_profiles where store_id=p_store and primary_segment='printing3d') then raise exception 'Importação indisponível nesta loja.' using errcode='42501';end if;
 if p_product is null or p_model is null or jsonb_typeof(p_model)<>'object' or octet_length(p_model::text)>30000 then raise exception 'Revise os dados do modelo.';end if;
 -- Serializa reenvios do mesmo identificador; produto e origem são atômicos.
 perform pg_advisory_xact_lock(hashtextextended(p_product::text,0));
 source:=p_model->>'source_url';permission_value:=coalesce(p_model->>'permission','unknown');
 if source is null or source !~ '^https://makerworld[.]com/([a-z]{2}/)?models/[0-9]+([-/]|$)' or source ~ '[?#@]' then raise exception 'Informe o link HTTPS do modelo no MakerWorld.';end if;
 select * into oldrow from public.food_print_external_models where product_id=p_product for update;
 if found then
  if oldrow.store_id<>p_store then raise exception 'Projeto de outra loja.' using errcode='42501';end if;
  if p_draft is not null then
   if source<>oldrow.source_url or oldrow.import_hash<>md5(p_model::text||p_draft::text) then raise exception 'O identificador já pertence a um rascunho. Revise a ficha existente.';end if;
   return jsonb_build_object('id',p_product,'duplicate',true);
  end if;
  if source<>oldrow.source_url then raise exception 'A origem do modelo deve ser preservada.';end if;
 else
  if p_draft is null or jsonb_typeof(p_draft)<>'object' then raise exception 'Cadastre primeiro o rascunho importado.';end if;
  if length(trim(coalesce(p_draft->>'name',''))) not between 2 and 200 or length(coalesce(p_draft->>'description',''))>4000 then raise exception 'Informe um nome próprio para o produto.';end if;
  if not exists(select 1 from public.food_categories where id=(p_draft->>'category')::uuid and store_id=p_store) then raise exception 'Categoria de outra loja ou inexistente.';end if;
  draft_price:=(p_draft->>'price_cents')::numeric;
  if draft_price is null or draft_price::text in ('NaN','Infinity','-Infinity') or draft_price<0 or draft_price>100000000 or trunc(draft_price)<>draft_price then raise exception 'Preço inicial inválido.';end if;
  insert into public.food_products(id,store_id,category_id,name,slug,description,price,active,made_to_order,track_stock,production_days)
  values(p_product,p_store,(p_draft->>'category')::uuid,trim(p_draft->>'name'),'projeto-'||p_product::text,coalesce(p_draft->>'description',''),draft_price/100,false,true,false,1);
 end if;
 -- Licença revogada/desconhecida oculta o produto na mesma transação.
 if permission_value<>'confirmed' or not coalesce((p_model->>'own_images')::boolean,false) or not coalesce((p_model->>'price_reviewed')::boolean,false) then
  update public.food_products set active=false where id=p_product and store_id=p_store;
 end if;
 insert into public.food_print_external_models(product_id,store_id,source_url,author,license_name,permission,evidence_url,attribution,own_images,price_reviewed,import_hash,reviewed_at,reviewed_by,metadata,costs)
 values(p_product,p_store,source,coalesce(p_model->>'author',''),coalesce(p_model->>'license_name',''),permission_value,coalesce(p_model->>'evidence_url',''),coalesce(p_model->>'attribution',''),coalesce((p_model->>'own_images')::boolean,false),coalesce((p_model->>'price_reviewed')::boolean,false),coalesce(oldrow.import_hash,md5(p_model::text||p_draft::text)),case when permission_value='confirmed' then now() end,auth.uid(),nullif(p_model->'metadata','null'::jsonb),nullif(p_model->'costs','null'::jsonb))
 on conflict(product_id) do update set author=excluded.author,license_name=excluded.license_name,permission=excluded.permission,evidence_url=excluded.evidence_url,attribution=excluded.attribution,own_images=excluded.own_images,price_reviewed=excluded.price_reviewed,reviewed_at=excluded.reviewed_at,reviewed_by=excluded.reviewed_by,updated_at=now();
 return jsonb_build_object('id',p_product);
end $$;
revoke all on function food_modules_private.print_external_model(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function food_modules_private.print_external_model(uuid,uuid,jsonb,jsonb) to authenticated;
create function public.food_print_external_model_v1(p_store uuid,p_product uuid,p_model jsonb,p_draft jsonb default null) returns jsonb
language sql security invoker set search_path='' as $$select food_modules_private.print_external_model(p_store,p_product,p_model,p_draft)$$;
revoke all on function public.food_print_external_model_v1(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.food_print_external_model_v1(uuid,uuid,jsonb,jsonb) to authenticated;

-- Protege publicação rápida e ficha completa; catálogo existente não é alterado.
create function food_modules_private.print_external_publish_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare model public.food_print_external_models%rowtype;
begin
 select * into model from public.food_print_external_models where product_id=new.id;
 if not found then return new;end if;
 if new.store_id<>model.store_id then raise exception 'A loja do modelo importado não pode ser alterada.';end if;
 if new.active and (model.permission<>'confirmed' or not model.own_images or not model.price_reviewed
  or not exists(select 1 from public.food_product_images where product_id=new.id)) then
  raise exception 'Antes de publicar, revise o preço, a permissão comercial e cadastre fotos próprias na ficha do produto.';
 end if;
 return new;
end $$;
revoke all on function food_modules_private.print_external_publish_guard() from public,anon,authenticated;
create trigger food_print_external_publish before update on public.food_products for each row execute function food_modules_private.print_external_publish_guard();
commit;

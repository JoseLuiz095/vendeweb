-- Private, versioned project files and reproducible costing for catalog products.
begin;
create table public.food_print_product_files (
 id uuid primary key, store_id uuid not null, product_id uuid not null,
 filename text not null check(length(filename) between 1 and 255),
 object_path text not null unique, size_bytes bigint not null check(size_bytes between 1 and 52428800),
 created_at timestamptz not null default now(),
 foreign key(product_id,store_id) references public.food_products(id,store_id) on delete cascade
);
create index food_print_product_files_lookup on public.food_print_product_files(store_id,product_id,created_at desc);
create table public.food_print_product_cost_revisions (
 id uuid primary key, store_id uuid not null, product_id uuid not null,
 inputs jsonb not null, basis jsonb not null, quantity integer not null check(quantity between 1 and 100000),
 cycles integer not null check(cycles between 1 and quantity), urgency_bps integer not null default 0 check(urgency_bps between 0 and 10000),
 base_cents bigint not null, batch_cents bigint not null, suggested_cents bigint not null, price_cents bigint not null,
 previous_price_cents bigint not null, created_at timestamptz not null default now(),
 foreign key(product_id,store_id) references public.food_products(id,store_id) on delete cascade
);
create index food_print_product_cost_lookup on public.food_print_product_cost_revisions(store_id,product_id,created_at desc);
alter table public.food_print_product_files enable row level security;
alter table public.food_print_product_cost_revisions enable row level security;
revoke all on public.food_print_product_files,public.food_print_product_cost_revisions from public,anon,authenticated;
grant select on public.food_print_product_files,public.food_print_product_cost_revisions to authenticated;

create function food_modules_private.print_catalog_access(p_store uuid,p_product uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce(public.food_is_store_admin(p_store),false)
 and exists(select 1 from public.food_business_profiles where store_id=p_store and primary_segment='printing3d')
 and exists(select 1 from public.food_products where id=p_product and store_id=p_store)
$$;
revoke all on function food_modules_private.print_catalog_access(uuid,uuid) from public,anon;
grant execute on function food_modules_private.print_catalog_access(uuid,uuid) to authenticated;
create policy food_print_product_files_read on public.food_print_product_files for select to authenticated
 using(food_modules_private.print_catalog_access(store_id,product_id));
create policy food_print_product_cost_read on public.food_print_product_cost_revisions for select to authenticated
 using(food_modules_private.print_catalog_access(store_id,product_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('food-print-product-files','food-print-product-files',false,52428800,array['application/octet-stream']);
create function food_modules_private.print_catalog_path_access(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.food_products p where
 p.id=case when p_path ~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/){2}[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](stl|3mf|gcode|obj)$'
 then split_part(p_path,'/',2)::uuid end
 and p.store_id::text=split_part(p_path,'/',1)
 and food_modules_private.print_catalog_access(p.store_id,p.id))
$$;
revoke all on function food_modules_private.print_catalog_path_access(text) from public,anon;
grant execute on function food_modules_private.print_catalog_path_access(text) to authenticated;
create policy food_print_catalog_storage_insert on storage.objects for insert to authenticated
 with check(bucket_id='food-print-product-files' and food_modules_private.print_catalog_path_access(name));
create policy food_print_catalog_storage_read on storage.objects for select to authenticated
 using(bucket_id='food-print-product-files' and food_modules_private.print_catalog_path_access(name));
-- Failed registration can be retried with the same immutable path. No overwrite of history.

create function public.food_print_product_file_v1(p_store uuid,p_product uuid,p_id uuid,p_filename text,p_path text,p_size bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old public.food_print_product_files%rowtype;
begin
 if not food_modules_private.print_catalog_access(p_store,p_product) then raise exception 'Projeto indisponível nesta loja.' using errcode='42501';end if;
 if p_id is null or p_filename is null or length(p_filename) not between 1 and 255 or p_filename ~ '[[:cntrl:]/\\]'
 or lower(p_filename) !~ '[.](stl|3mf|gcode|obj)$' or p_size is null or p_size not between 1 and 52428800
 or p_path is distinct from p_store::text||'/'||p_product::text||'/'||p_id::text||substring(lower(p_filename) from '([.](?:stl|3mf|gcode|obj))$')
 then raise exception 'Arquivo 3D inválido.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into old from public.food_print_product_files where id=p_id;
 if found then
   if old.store_id<>p_store or old.product_id<>p_product or old.object_path<>p_path or old.filename<>p_filename or old.size_bytes<>p_size then raise exception 'Identificador de arquivo já utilizado.';end if;
   return jsonb_build_object('id',p_id);
 end if;
 if not exists(select 1 from storage.objects where bucket_id='food-print-product-files' and name=p_path
   and (metadata->>'size')::bigint=p_size) then raise exception 'Envio não confirmado. Tente novamente.';end if;
 insert into public.food_print_product_files(id,store_id,product_id,filename,object_path,size_bytes)
 values(p_id,p_store,p_product,p_filename,p_path,p_size);
 return jsonb_build_object('id',p_id);
end $$;
revoke all on function public.food_print_product_file_v1(uuid,uuid,uuid,text,text,bigint) from public,anon;
grant execute on function public.food_print_product_file_v1(uuid,uuid,uuid,text,text,bigint) to authenticated;

create function public.food_print_product_cost_v1(p_store uuid,p_product uuid,p_id uuid,p_inputs jsonb,p_basis jsonb,p_quantity integer,p_cycles integer,p_urgency integer,p_price bigint,p_expected bigint,p_apply boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old public.food_print_product_cost_revisions%rowtype; prod public.food_products%rowtype;
 units jsonb; totals jsonb; k text; v text; factor numeric; calc jsonb; batch numeric; suggested numeric; fees numeric;
begin
 if not food_modules_private.print_catalog_access(p_store,p_product) then raise exception 'Projeto indisponível nesta loja.' using errcode='42501';end if;
 if p_id is null or p_price is null or p_price not between 0 and 100000000 or p_expected is null or p_apply is null
 or p_urgency is null or p_urgency not between 0 and 10000 or p_quantity is null or p_quantity not between 1 and 100000 or p_cycles is null or p_cycles not between 1 and p_quantity
 or jsonb_typeof(p_inputs) is distinct from 'object' or jsonb_typeof(p_basis) is distinct from 'object'
 or octet_length(p_inputs::text)>4096 or octet_length(p_basis::text)>1024
 or not (p_inputs ?& array['grams','cents_per_gram','hours','watts','energy_cents_kwh','machine_cents_hour','labor_cents','finishing_cents','margin_bps'])
 or (p_inputs->>'grams')::numeric<=0 then raise exception 'Revise os parâmetros de cálculo.';end if;
 select * into prod from public.food_products where id=p_product and store_id=p_store for update;
 if not found then raise exception 'Produto não encontrado.';end if;
 select * into old from public.food_print_product_cost_revisions where id=p_id;
 if found then
   if old.store_id<>p_store or old.product_id<>p_product or old.inputs<>p_inputs or old.basis<>p_basis or old.quantity<>p_quantity or old.cycles<>p_cycles or old.urgency_bps<>p_urgency or old.price_cents<>p_price then raise exception 'Identificador de revisão já utilizado.';end if;
   return jsonb_build_object('id',p_id,'price_cents',old.price_cents);
 end if;
 if round(prod.price*100)<>p_expected then raise exception 'O preço foi alterado em outra tela. Reabra o produto antes de salvar.';end if;
 if not p_apply and p_price<>p_expected then raise exception 'O preço informado não corresponde ao catálogo.';end if;
 if p_apply and prod.promotional_price>p_price/100.0 then raise exception 'Ajuste o preço promocional da ficha antes de reduzir o preço normal.';end if;
 if exists(select 1 from jsonb_each(p_inputs) where jsonb_typeof(value)<>'number')
 or p_inputs ?| array['base_cents','suggested_cents','urgency_bps'] then raise exception 'Informe apenas parâmetros originais.';end if;
 perform food_modules_private.print_cost(p_inputs);
 units:=p_inputs; totals:=p_inputs;
 for k,v in select key,value from jsonb_each_text(p_basis) loop
   if k not in ('grams','hours','labor_cents','finishing_cents','packaging_cents','other_cents','fixed_fee_cents') or v is null or v not in ('piece','batch','cycle') then raise exception 'Base de custo inválida.';end if;
 end loop;
 foreach k in array array['grams','hours','labor_cents','finishing_cents','packaging_cents','other_cents','fixed_fee_cents'] loop
   if not p_inputs ? k then continue; end if;
   factor:=case p_basis->>k when 'batch' then 1 when 'cycle' then p_cycles else p_quantity end;
   totals:=jsonb_set(totals,array[k],to_jsonb((p_inputs->>k)::numeric*factor));
   units:=jsonb_set(units,array[k],to_jsonb((p_inputs->>k)::numeric*factor/p_quantity));
 end loop;
 calc:=food_modules_private.print_cost(units,p_urgency);
 batch:=round(((totals->>'grams')::numeric*(totals->>'cents_per_gram')::numeric+
 (totals->>'hours')::numeric*((totals->>'watts')::numeric/1000*(totals->>'energy_cents_kwh')::numeric+(totals->>'machine_cents_hour')::numeric))
 *(1+coalesce((totals->>'loss_bps')::numeric,0)/10000)
 +(totals->>'labor_cents')::numeric+(totals->>'finishing_cents')::numeric+
 coalesce((totals->>'packaging_cents')::numeric,0)+coalesce((totals->>'other_cents')::numeric,0)+coalesce((totals->>'fixed_fee_cents')::numeric,0));
 fees:=coalesce((p_inputs->>'payment_fee_bps')::numeric,0)+coalesce((p_inputs->>'tax_bps')::numeric,0);
 suggested:=case when exists(select 1 from jsonb_each_text(p_basis) where value<>'piece')
 then ceil(batch/p_quantity*10000/(10000-(p_inputs->>'margin_bps')::numeric-fees)*(10000+p_urgency)/10000) else (calc->>'suggested_cents')::numeric end;
 if batch>9007199254740991 or suggested>9007199254740991 then raise exception 'Custo excede o limite.';end if;
 if p_apply then update public.food_products set price=p_price/100.0,updated_at=now() where id=p_product and store_id=p_store;end if;
 insert into public.food_print_product_cost_revisions(id,store_id,product_id,inputs,basis,quantity,cycles,urgency_bps,base_cents,batch_cents,suggested_cents,price_cents,previous_price_cents)
 values(p_id,p_store,p_product,p_inputs,p_basis,p_quantity,p_cycles,p_urgency,(calc->>'base_cents')::bigint,batch,suggested,p_price,p_expected);
 return jsonb_build_object('id',p_id,'price_cents',p_price);
end $$;
revoke all on function public.food_print_product_cost_v1(uuid,uuid,uuid,jsonb,jsonb,integer,integer,integer,bigint,bigint,boolean) from public,anon;
grant execute on function public.food_print_product_cost_v1(uuid,uuid,uuid,jsonb,jsonb,integer,integer,integer,bigint,bigint,boolean) to authenticated;
commit;

-- shared_future / Fitness only: administrative delivery of an immutable final
-- document supplied by an external nutritionist. No clinical role is granted.
begin;
create table food_fitness_private.nutrition_documents (
 id uuid primary key,
 store_id uuid not null references public.food_stores(id),
 client_id uuid not null,
 student_user_id uuid not null references auth.users(id),
 uploaded_by uuid not null references auth.users(id),
 title text not null check(length(trim(title)) between 3 and 120),
 author_name text not null check(length(trim(author_name)) between 3 and 160),
 author_registration text not null check(length(trim(author_registration)) between 3 and 80),
 original_name text not null check(length(original_name) between 1 and 240),
 mime_type text not null check(mime_type in ('application/pdf','image/png','image/jpeg')),
 size_bytes bigint not null check(size_bytes between 1 and 10485760),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 object_path text not null unique,
 status text not null default 'uploading' check(status in ('uploading','ready','revoked')),
 previous_id uuid references food_fitness_private.nutrition_documents(id),
 created_at timestamptz not null default now(),
 published_at timestamptz,
 accepted_at timestamptz,
 revoked_at timestamptz,
 foreign key(client_id,store_id) references public.food_business_clients(id,store_id)
);
create index food_fitness_nutrition_document_student on food_fitness_private.nutrition_documents(store_id,student_user_id,created_at desc);
create table food_fitness_private.nutrition_document_events (
 id bigint generated always as identity primary key,
 document_id uuid not null references food_fitness_private.nutrition_documents(id),
 actor_id uuid not null references auth.users(id),
 action text not null check(action in ('prepared','published','accepted','declined','withdrawn','opened')),
 created_at timestamptz not null default now()
);
alter table food_fitness_private.nutrition_documents enable row level security;
alter table food_fitness_private.nutrition_document_events enable row level security;
revoke all on food_fitness_private.nutrition_documents,food_fitness_private.nutrition_document_events from public,anon,authenticated;

create function food_fitness_private.document_store(p_store uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select food_fitness_private.is_fitness(p_store)
 and food_business_private.module_enabled(p_store,'clients') and food_business_private.module_enabled(p_store,'training')
 and exists(select 1 from public.food_stores s where s.id=p_store and s.active and s.archived_at is null and s.access_status<>'suspended');
$$;
revoke all on function food_fitness_private.document_store(uuid) from public,anon,authenticated;

create function food_fitness_private.document_manager(p_store uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and food_fitness_private.document_store(p_store)
 and food_fitness_private.identity_verified(auth.uid())
 and exists(select 1 from public.food_store_users u where u.store_id=p_store and u.user_id=auth.uid() and u.active and not u.must_change_password and u.role in ('owner','admin'))
 and exists(select 1 from auth.sessions s where s.id::text=auth.jwt()->>'session_id' and s.user_id=auth.uid() and (s.not_after is null or s.not_after>now()));
$$;
revoke all on function food_fitness_private.document_manager(uuid) from public,anon,authenticated;

create function food_fitness_private.document_json(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',d.id,'client_id',d.client_id,'student_name',c.name,'title',d.title,
 'author_name',d.author_name,'author_registration',d.author_registration,'original_name',d.original_name,
 'mime_type',d.mime_type,'size_bytes',d.size_bytes,'sha256',d.sha256,'status',d.status,'previous_id',d.previous_id,
 'created_at',d.created_at,'published_at',d.published_at,'accepted_at',d.accepted_at,
 'can_publish',d.status='uploading' and d.uploaded_by=auth.uid() and food_fitness_private.document_manager(d.store_id),
 'can_download',d.status='ready' and ((d.uploaded_by=auth.uid() and food_fitness_private.document_manager(d.store_id))
 or (d.student_user_id=auth.uid() and d.status='ready' and d.accepted_at is not null and food_fitness_private.student_session_active(d.store_id,d.client_id))))
 from food_fitness_private.nutrition_documents d join public.food_business_clients c on c.id=d.client_id and c.store_id=d.store_id where d.id=p_id;
$$;
revoke all on function food_fitness_private.document_json(uuid) from public,anon,authenticated;

create function public.food_fitness_nutrition_documents_v1(p_store uuid,p_client uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=food_fitness_private.document_manager(p_store); result jsonb;
begin
 if not food_fitness_private.document_store(p_store) then raise exception 'Entrega de fichas indisponível nesta loja.' using errcode='42501'; end if;
 if not manager then perform food_fitness_private.require_student_session(p_store); end if;
 select coalesce(jsonb_agg(food_fitness_private.document_json(d.id) order by d.created_at desc),'[]'::jsonb) into result
 from food_fitness_private.nutrition_documents d join public.food_business_clients c on c.id=d.client_id and c.store_id=d.store_id and c.active
 join public.food_fitness_students st on st.store_id=d.store_id and st.client_id=d.client_id and st.user_id=d.student_user_id
 where d.store_id=p_store and (p_client is null or p_client=d.client_id)
 and (manager or (d.student_user_id=auth.uid() and d.status in ('ready','revoked') and food_fitness_private.student_session_active(p_store,d.client_id)));
 return result;
end; $$;

create function public.food_fitness_nutrition_document_prepare_v1(p_store uuid,p_id uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d food_fitness_private.nutrition_documents%rowtype; c uuid:=(p_data->>'client_id')::uuid; student uuid; ext text; path text; previous uuid:=nullif(p_data->>'previous_id','')::uuid;
begin
 if not food_fitness_private.document_manager(p_store) then raise exception 'Sem acesso para gerenciar a entrega de fichas.' using errcode='42501'; end if;
 if p_id is null or coalesce((p_data->>'unchanged_final')::boolean,false) is not true then raise exception 'Confirme que recebeu o arquivo final da profissional, sem alterações.' using errcode='22023'; end if;
 select st.user_id into student from public.food_fitness_students st join public.food_business_clients b on b.id=st.client_id and b.store_id=st.store_id and b.active where st.store_id=p_store and st.client_id=c;
 if student is null then raise exception 'Vincule a conta do aluno nesta loja antes de anexar a ficha individual.' using errcode='22023'; end if;
 if previous is not null and not exists(select 1 from food_fitness_private.nutrition_documents x where x.id=previous and x.store_id=p_store and x.client_id=c and x.student_user_id=student) then raise exception 'Versão anterior não pertence a esta pessoa e loja.' using errcode='42501'; end if;
 ext:=case p_data->>'mime_type' when 'application/pdf' then 'pdf' when 'image/png' then 'png' when 'image/jpeg' then 'jpg' else null end;
 if ext is null then raise exception 'Envie PDF, PNG ou JPEG.' using errcode='22023'; end if;
 path:=p_store::text||'/'||auth.uid()::text||'/'||p_id::text||'/original.'||ext;
 select * into d from food_fitness_private.nutrition_documents where id=p_id for update;
 if d.id is not null then
  if d.store_id<>p_store or d.uploaded_by<>auth.uid() or d.client_id<>c or d.student_user_id<>student then raise exception 'Documento não pertence a esta operação.' using errcode='42501'; end if;
  if d.sha256 is distinct from p_data->>'sha256' or d.size_bytes is distinct from (p_data->>'size_bytes')::bigint or d.mime_type is distinct from p_data->>'mime_type'
   or d.title is distinct from trim(p_data->>'title') or d.author_name is distinct from trim(p_data->>'author_name')
   or d.author_registration is distinct from trim(p_data->>'author_registration') or d.original_name is distinct from p_data->>'original_name'
   or d.previous_id is distinct from previous then raise exception 'O arquivo ou a autoria mudou. Inicie um novo envio para preservar o original.' using errcode='22023'; end if;
  if d.status='revoked' then raise exception 'Este envio foi retirado; inicie uma nova versão.' using errcode='22023'; end if;
  return jsonb_build_object('id',d.id,'object_path',d.object_path,'status',d.status);
 end if;
 insert into food_fitness_private.nutrition_documents(id,store_id,client_id,student_user_id,uploaded_by,title,author_name,author_registration,original_name,mime_type,size_bytes,sha256,object_path,previous_id)
 values(p_id,p_store,c,student,auth.uid(),trim(p_data->>'title'),trim(p_data->>'author_name'),trim(p_data->>'author_registration'),p_data->>'original_name',p_data->>'mime_type',(p_data->>'size_bytes')::bigint,p_data->>'sha256',path,previous);
 insert into food_fitness_private.nutrition_document_events(document_id,actor_id,action) values(p_id,auth.uid(),'prepared');
 return jsonb_build_object('id',p_id,'object_path',path,'status','uploading');
end; $$;

create function public.food_fitness_nutrition_document_action_v1(p_store uuid,p_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d food_fitness_private.nutrition_documents%rowtype; manager boolean:=food_fitness_private.document_manager(p_store); own_student boolean; meta jsonb;
begin
 select * into d from food_fitness_private.nutrition_documents where id=p_id and store_id=p_store for update;
 if d.id is null then raise exception 'Documento indisponível para este acesso.' using errcode='42501'; end if;
 own_student:=food_fitness_private.document_store(p_store) and d.student_user_id=auth.uid() and food_fitness_private.student_session_active(p_store,d.client_id)
 and exists(select 1 from public.food_business_clients c join public.food_fitness_students st on st.store_id=c.store_id and st.client_id=c.id and st.user_id=d.student_user_id where c.id=d.client_id and c.store_id=p_store and c.active);
 if not manager and not own_student then raise exception 'Documento indisponível para este acesso.' using errcode='42501'; end if;
 if p_action='publish' then
  if not manager or d.uploaded_by<>auth.uid() then raise exception 'Somente quem anexou o original pode concluir este envio.' using errcode='42501'; end if;
  if d.status='revoked' then raise exception 'A retirada foi preservada. Anexe outra versão.' using errcode='22023'; end if;
  if not exists(select 1 from public.food_business_clients c join public.food_fitness_students st on st.store_id=c.store_id and st.client_id=c.id where c.id=d.client_id and c.store_id=p_store and c.active and st.user_id=d.student_user_id) then raise exception 'O vínculo do destinatário mudou. Confira antes de continuar.' using errcode='42501'; end if;
  select o.metadata into meta from storage.objects o where o.bucket_id='food-fitness-nutrition-documents' and o.name=d.object_path and o.owner_id=auth.uid()::text;
  if meta is null or (meta->>'size')::bigint is distinct from d.size_bytes or meta->>'mimetype' is distinct from d.mime_type then raise exception 'O arquivo original ainda não foi confirmado no armazenamento.' using errcode='22023'; end if;
  if d.status='uploading' then update food_fitness_private.nutrition_documents set status='ready',published_at=now() where id=p_id;insert into food_fitness_private.nutrition_document_events(document_id,actor_id,action) values(p_id,auth.uid(),'published');end if;
 elsif p_action='accept' then
  if not own_student or d.status<>'ready' then raise exception 'Recebimento não autorizado para esta pessoa.' using errcode='42501'; end if;
  if d.accepted_at is null then update food_fitness_private.nutrition_documents set accepted_at=now() where id=p_id;insert into food_fitness_private.nutrition_document_events(document_id,actor_id,action) values(p_id,auth.uid(),'accepted');end if;
 elsif p_action='decline' then
  if not own_student or d.status<>'ready' then raise exception 'Sem acesso a esta entrega.' using errcode='42501'; end if;
  if d.accepted_at is not null then update food_fitness_private.nutrition_documents set accepted_at=null where id=p_id;insert into food_fitness_private.nutrition_document_events(document_id,actor_id,action) values(p_id,auth.uid(),'declined');end if;
 elsif p_action='withdraw' then
  if not manager then raise exception 'Sem acesso para retirar a entrega.' using errcode='42501'; end if;
  if d.status<>'revoked' then update food_fitness_private.nutrition_documents set status='revoked',revoked_at=now() where id=p_id;insert into food_fitness_private.nutrition_document_events(document_id,actor_id,action) values(p_id,auth.uid(),'withdrawn');end if;
 elsif p_action='open' then
  if d.status='revoked' or not ((manager and d.uploaded_by=auth.uid()) or (own_student and d.status='ready' and d.accepted_at is not null)) then raise exception 'Sem acesso ao arquivo original.' using errcode='42501'; end if;
  insert into food_fitness_private.nutrition_document_events(document_id,actor_id,action) values(p_id,auth.uid(),'opened');
  return jsonb_build_object('object_path',d.object_path,'original_name',d.original_name);
 else raise exception 'Ação inválida.' using errcode='22023'; end if;
 return food_fitness_private.document_json(p_id);
end; $$;

-- Boolean-only Storage policy API: no schema-wide USAGE/EXECUTE grant is added.
create function public.food_fitness_nutrition_file_access_v1(p_path text,p_upload boolean default false)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare d food_fitness_private.nutrition_documents%rowtype;
begin
 select * into d from food_fitness_private.nutrition_documents where object_path=p_path;
 if d.id is null or d.status='revoked' or not food_fitness_private.document_store(d.store_id) then return false; end if;
 if p_upload then return d.status='uploading' and d.uploaded_by=auth.uid() and food_fitness_private.document_manager(d.store_id); end if;
 if d.uploaded_by=auth.uid() and food_fitness_private.document_manager(d.store_id) then return true; end if;
 return d.status='ready' and d.accepted_at is not null and d.student_user_id=auth.uid()
 and food_fitness_private.student_session_active(d.store_id,d.client_id)
 and exists(select 1 from public.food_business_clients c join public.food_fitness_students st on st.store_id=c.store_id and st.client_id=c.id and st.user_id=d.student_user_id where c.id=d.client_id and c.store_id=d.store_id and c.active);
end; $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('food-fitness-nutrition-documents','food-fitness-nutrition-documents',false,10485760,array['application/pdf','image/png','image/jpeg']);
create policy food_fitness_nutrition_original_insert on storage.objects for insert to authenticated
with check(bucket_id='food-fitness-nutrition-documents' and public.food_fitness_nutrition_file_access_v1(name,true));
create policy food_fitness_nutrition_original_select on storage.objects for select to authenticated
using(bucket_id='food-fitness-nutrition-documents' and public.food_fitness_nutrition_file_access_v1(name,false));
-- No update/delete policy: every replacement is a distinct immutable original.
revoke all on function public.food_fitness_nutrition_documents_v1(uuid,uuid),public.food_fitness_nutrition_document_prepare_v1(uuid,uuid,jsonb),public.food_fitness_nutrition_document_action_v1(uuid,uuid,text),public.food_fitness_nutrition_file_access_v1(text,boolean) from public,anon;
grant execute on function public.food_fitness_nutrition_documents_v1(uuid,uuid),public.food_fitness_nutrition_document_prepare_v1(uuid,uuid,jsonb),public.food_fitness_nutrition_document_action_v1(uuid,uuid,text),public.food_fitness_nutrition_file_access_v1(text,boolean) to authenticated;
commit;

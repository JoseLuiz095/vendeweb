-- Core: manual receipts/expenses, exactly once per operation and tenant.
create table public.food_financial_manual_operations (
 store_id uuid not null references public.food_stores(id) on delete cascade,
 operation_key uuid not null,
 payload jsonb not null,
 entry_id uuid not null references public.food_financial_entries(id) on delete restrict,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 primary key(store_id,operation_key)
);
alter table public.food_financial_manual_operations enable row level security;
revoke all on public.food_financial_manual_operations from public,anon,authenticated;

create function public.food_financial_manual_create_v1(p_store uuid,p_key uuid,p_data jsonb)
returns setof public.food_financial_entries language plpgsql security definer set search_path='' as $$
declare op public.food_financial_manual_operations%rowtype; result public.food_financial_entries%rowtype; amount_value numeric; category uuid;
begin
 if auth.uid() is null or not coalesce(public.food_can_manage_finance(p_store),false) then raise exception 'Sem acesso ao financeiro desta loja.' using errcode='42501'; end if;
 if exists(select 1 from public.food_store_users where user_id=auth.uid() and store_id=p_store and must_change_password) then raise exception 'Atualize sua senha antes de continuar.' using errcode='42501'; end if;
 if p_key is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Operação inválida.'; end if;
 if exists(select 1 from jsonb_object_keys(p_data) k where k not in ('direction','category_id','description','amount','occurred_on','due_on','status','payment_method','counterparty','document_type','document_number','notes')) then raise exception 'Campos não permitidos no lançamento manual.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-finance:'||p_store::text||':'||p_key::text,0));
 select * into op from public.food_financial_manual_operations where store_id=p_store and operation_key=p_key;
 if found then
  if op.payload is distinct from p_data or op.created_by is distinct from auth.uid() then raise exception 'A identificação já foi usada em outra operação.' using errcode='23505'; end if;
  return query select * from public.food_financial_entries where id=op.entry_id and store_id=p_store;return;
 end if;
 if coalesce(p_data->>'direction','') not in ('income','expense') or coalesce(p_data->>'status','') not in ('paid','pending') then raise exception 'Tipo ou situação inválidos.'; end if;
 if length(trim(coalesce(p_data->>'description',''))) not between 1 and 300 then raise exception 'Informe uma descrição de até 300 caracteres.'; end if;
 amount_value:=(p_data->>'amount')::numeric;
 if amount_value is null or amount_value<=0 or amount_value>=10000000000 or amount_value::text in ('NaN','Infinity','-Infinity') or amount_value<>round(amount_value,2) then raise exception 'Valor inválido.'; end if;
 if nullif(p_data->>'occurred_on','') is null then raise exception 'Informe a data.'; end if;
 category:=nullif(p_data->>'category_id','')::uuid;
 if category is not null and not exists(select 1 from public.food_financial_categories where id=category and store_id=p_store and active and direction in ('both',p_data->>'direction')) then raise exception 'Categoria incompatível com esta loja ou tipo.'; end if;
 insert into public.food_financial_entries(store_id,direction,source,category_id,description,amount,occurred_on,due_on,status,paid_at,payment_method,counterparty,document_type,document_number,notes,created_by)
 values(p_store,p_data->>'direction','manual',category,trim(p_data->>'description'),amount_value,(p_data->>'occurred_on')::date,nullif(p_data->>'due_on','')::date,p_data->>'status',case when p_data->>'status'='paid' then now() end,nullif(p_data->>'payment_method',''),nullif(p_data->>'counterparty',''),coalesce(nullif(p_data->>'document_type',''),'none'),nullif(p_data->>'document_number',''),nullif(p_data->>'notes',''),auth.uid()) returning * into result;
 insert into public.food_financial_manual_operations(store_id,operation_key,payload,entry_id,created_by) values(p_store,p_key,p_data,result.id,auth.uid());
 return next result;
end $$;
revoke all on function public.food_financial_manual_create_v1(uuid,uuid,jsonb) from public,anon;
grant execute on function public.food_financial_manual_create_v1(uuid,uuid,jsonb) to authenticated;

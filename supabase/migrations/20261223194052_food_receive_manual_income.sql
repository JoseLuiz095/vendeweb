-- Uma baixa encerra o título original. O saldo ganha outro id para impedir reenvio.
create or replace function public.food_receive_manual_income_v1(
 p_store uuid,p_entry uuid,p_expected numeric,p_received numeric,p_method text,p_day date
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare e public.food_financial_entries%rowtype; balance_id uuid;
begin
 if auth.uid() is null or not coalesce(public.food_can_manage_finance(p_store),false)
    or exists(select 1 from public.food_store_users where user_id=auth.uid() and store_id=p_store and must_change_password)
 then raise exception 'Sem acesso ao financeiro.' using errcode='42501'; end if;
 if p_received is null or p_received<=0 or p_received<>round(p_received,2)
    or p_method is null or p_method not in ('pix','cash','card') or p_day is null
 then raise exception 'Confira os dados do recebimento.'; end if;
 select * into e from public.food_financial_entries where store_id=p_store and id=p_entry
   and source='manual' and direction='income' and status='pending'
   and order_id is null and inventory_purchase_id is null for update;
 if not found or e.amount is distinct from p_expected or p_received>e.amount
 then raise exception 'Saldo alterado ou indisponível. Atualize o histórico.'; end if;
 update public.food_financial_entries set amount=p_received,status='paid',paid_at=now(),
   occurred_on=p_day,payment_method=p_method,updated_at=now()
 where id=e.id and store_id=p_store;
 if not found then raise exception 'Recebimento não autorizado.'; end if;
 if e.amount>p_received then
   insert into public.food_financial_entries(store_id,direction,source,category_id,description,amount,
     occurred_on,due_on,status,counterparty,document_type,document_number,notes,created_by)
   values(p_store,'income','manual',e.category_id,e.description,e.amount-p_received,
     e.occurred_on,e.due_on,'pending',e.counterparty,e.document_type,e.document_number,e.notes,auth.uid())
   returning id into balance_id;
 end if;
 return balance_id;
end $$;
revoke all on function public.food_receive_manual_income_v1(uuid,uuid,numeric,numeric,text,date) from public,anon;
grant execute on function public.food_receive_manual_income_v1(uuid,uuid,numeric,numeric,text,date) to authenticated;

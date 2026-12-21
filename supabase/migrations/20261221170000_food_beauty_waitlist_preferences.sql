-- Legacy requests retain their free-text preferences for manual review.
alter table food_beauty_private.leads
 add column variant_id uuid,
 add column staff_id uuid;

create or replace function food_beauty_private.public_lead(s uuid,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare lead_id uuid; req uuid; phone_digits text; fp text; attempts int; variant_choice uuid; staff_choice uuid;
begin
 if not food_beauty_private.public_enabled(s) then raise exception 'Agenda indisponível.';end if;
 if coalesce((p->>'contact_allowed')::boolean,false)=false then raise exception 'Autorize o contato sobre esta solicitação.';end if;
 req:=(p->>'request_id')::uuid;phone_digits:=regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g');fp:=p->>'fingerprint';
 if req is null or fp is null or fp !~ '^[a-f0-9]{64}$' or phone_digits !~ '^[0-9]{10,13}$' then raise exception 'Solicitação inválida.';end if;
 perform food_beauty_private.lock_store(s);
 select id into lead_id from food_beauty_private.leads where store_id=s and request_id=req and phone=phone_digits;
 if found then return jsonb_build_object('id',lead_id,'status','received');end if;
 delete from food_beauty_private.public_attempts where store_id=s and window_start<now()-interval '1 day';
 insert into food_beauty_private.public_attempts(store_id,fingerprint,window_start,count) values(s,fp,now(),1)
 on conflict(store_id,fingerprint) do update set count=case when food_beauty_private.public_attempts.window_start<now()-interval '15 minutes' then 1 else food_beauty_private.public_attempts.count+1 end,window_start=case when food_beauty_private.public_attempts.window_start<now()-interval '15 minutes' then now() else food_beauty_private.public_attempts.window_start end returning count into attempts;
 if attempts>5 or (select count(*) from food_beauty_private.leads where store_id=s and phone=phone_digits and created_at>now()-interval '1 hour')>=3 then raise exception 'Aguarde antes de enviar novas solicitações.';end if;
 if p->>'type'='waitlist' and nullif(p->>'variant_id','') is not null then
  select v.id into variant_choice from food_beauty_private.variants v
  join food_beauty_private.services sv on sv.id=v.service_id and sv.store_id=v.store_id
  where v.store_id=s and v.id=(p->>'variant_id')::uuid and v.active and sv.active;
  if not found then raise exception 'Serviço indisponível para encaixe.';end if;
  staff_choice:=nullif(p->>'staff_id','')::uuid;
  if staff_choice is not null and not exists(
   select 1 from food_beauty_private.staff st
   join food_beauty_private.staff_services ss on ss.staff_id=st.id and ss.store_id=st.store_id
   join food_beauty_private.variants v on v.id=variant_choice and v.service_id=ss.service_id and v.store_id=st.store_id
   where st.id=staff_choice and st.store_id=s and st.active
  ) then raise exception 'Profissional indisponível.';end if;
 end if;
 insert into food_beauty_private.leads(store_id,name,phone,type,description,request_id,variant_id,staff_id)
 values(s,trim(p->>'name'),phone_digits,p->>'type',trim(p->>'description'),req,variant_choice,staff_choice) returning id into lead_id;
 insert into food_beauty_private.audit(store_id,action,entity_id) values(s,'lead.public',lead_id);
 return jsonb_build_object('id',lead_id,'status','received');
end $$;

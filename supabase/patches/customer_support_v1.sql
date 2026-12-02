-- core: pre-sale support. Service-only RPC; never calls order/payment creation.
create table public.food_support_sessions (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.food_stores(id) on delete cascade,
 token_hash text not null check(token_hash ~ '^[0-9a-f]{64}$'),
 state text not null default 'bot' check(state in ('bot','waiting','human','closed')),
 assigned_to uuid references auth.users(id) on delete set null,
 revision bigint not null default 0,
 summary text not null default '',
 expires_at timestamptz not null default now()+interval '30 days',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(store_id,token_hash), unique(id,store_id)
);
create index food_support_sessions_inbox on public.food_support_sessions(store_id,updated_at desc);
create table public.food_support_messages (
 id uuid primary key default gen_random_uuid(),
 seq bigint generated always as identity unique,
 session_id uuid not null references public.food_support_sessions(id) on delete cascade,
 sender text not null check(sender in ('customer','store','assistant','system')),
 actor uuid references auth.users(id) on delete set null,
 request_id uuid not null,
 body text not null check(length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default now(),
 unique(session_id,sender,request_id)
);
create index food_support_messages_thread on public.food_support_messages(session_id,seq desc);
create table public.food_support_reads (
 session_id uuid not null references public.food_support_sessions(id) on delete cascade,
 actor uuid not null references auth.users(id) on delete cascade,
 last_seq bigint not null default 0,
 primary key(session_id,actor)
);
create table public.food_support_knowledge (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.food_stores(id) on delete cascade,
 title text not null check(length(btrim(title)) between 1 and 100),
 body text not null check(length(btrim(body)) between 1 and 4000),
 visibility text not null check(visibility in ('public','internal')),
 status text not null default 'draft' check(status in ('draft','published')),
 reviewed_by uuid,
 reviewed_at timestamptz,
 updated_at timestamptz not null default now(),
 check(status='draft' or (reviewed_by is not null and reviewed_at is not null))
);
create index food_support_knowledge_store on public.food_support_knowledge(store_id,status,visibility);
create table public.food_support_orders (
 session_id uuid not null,
 store_id uuid not null,
 order_id uuid not null,
 order_token_hash text not null references public.food_order_conversation_tokens(token_hash) on delete cascade,
 primary key(session_id,order_id),
 foreign key(session_id,store_id) references public.food_support_sessions(id,store_id) on delete cascade,
 foreign key(order_id,store_id) references public.food_orders(id,store_id) on delete cascade
);
alter table public.food_support_orders enable row level security;
revoke all on public.food_support_orders from public,anon,authenticated;
grant all on public.food_support_orders to service_role;
alter table public.food_support_sessions enable row level security;
alter table public.food_support_messages enable row level security;
alter table public.food_support_reads enable row level security;
alter table public.food_support_knowledge enable row level security;
revoke all on public.food_support_sessions,public.food_support_messages,public.food_support_reads,public.food_support_knowledge from public,anon,authenticated;
grant all on public.food_support_sessions,public.food_support_messages,public.food_support_reads,public.food_support_knowledge to service_role;
grant usage,select on sequence public.food_support_messages_seq_seq to service_role;

create or replace function public.food_support_v1(
 p_store uuid,p_action text,p_token_hash text default null,p_actor uuid default null,
 p_session uuid default null,p_body text default null,p_request uuid default null,
 p_revision bigint default null,p_payload jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.food_support_sessions%rowtype; v_message public.food_support_messages%rowtype;
 v_body text:=btrim(coalesce(p_body,'')); v_id uuid; v_result jsonb; v_duplicate boolean:=false;
begin
 if not exists(select 1 from public.food_stores where id=p_store and active and coalesce(access_status,'online')='online') then raise exception 'UNAVAILABLE'; end if;
 if p_actor is not null and not exists(select 1 from public.food_store_users where store_id=p_store and user_id=p_actor and active and not coalesce(must_change_password,false) and role in ('owner','admin','manager')) then raise exception 'ACCESS_DENIED'; end if;
 if p_action in ('inbox','knowledge','save_knowledge','publish_knowledge','take','resume','close','staff_list','staff_send') and p_actor is null then raise exception 'ACCESS_DENIED'; end if;
 if p_action='inbox' then
   return coalesce((select jsonb_agg(row_to_json(t) order by t.updated_at desc) from (
    select c.id,c.state,c.summary,c.assigned_to,c.updated_at,
     (select count(*) from public.food_support_messages m where m.session_id=c.id and m.sender='customer' and m.seq>coalesce(r.last_seq,0)) unread
    from public.food_support_sessions c left join public.food_support_reads r on r.session_id=c.id and r.actor=p_actor
    where c.store_id=p_store order by c.updated_at desc limit 100) t),'[]'::jsonb);
 end if;
 if p_action='knowledge' then
   return coalesce((select jsonb_agg(to_jsonb(k) order by k.updated_at desc) from public.food_support_knowledge k where k.store_id=p_store),'[]'::jsonb);
 end if;
 if p_action='save_knowledge' then
   if p_payload->>'visibility' not in ('public','internal') or length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 100 or length(v_body) not between 1 and 4000 then raise exception 'INVALID_KNOWLEDGE'; end if;
   if (select count(*) from public.food_support_knowledge where store_id=p_store)>=100 and p_session is null then raise exception 'KNOWLEDGE_FULL'; end if;
   if p_session is null then
    insert into public.food_support_knowledge(store_id,title,body,visibility) values(p_store,btrim(p_payload->>'title'),v_body,p_payload->>'visibility') returning id into v_id;
   else
    update public.food_support_knowledge set title=btrim(p_payload->>'title'),body=v_body,visibility=p_payload->>'visibility',status='draft',reviewed_by=null,reviewed_at=null,updated_at=now() where id=p_session and store_id=p_store returning id into v_id;
    if v_id is null then raise exception 'NOT_FOUND'; end if;
   end if;
   return jsonb_build_object('id',v_id);
 elsif p_action='publish_knowledge' then
   update public.food_support_knowledge set status='published',reviewed_by=p_actor,reviewed_at=now(),updated_at=now() where id=p_session and store_id=p_store and updated_at=(p_payload->>'updatedAt')::timestamptz returning id into v_id;
   if v_id is null then raise exception 'REVIEW_STALE'; end if;
   return jsonb_build_object('id',v_id);
 end if;
 if p_action='start' then
   if p_actor is not null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_ACCESS'; end if;
   insert into public.food_support_sessions(store_id,token_hash) values(p_store,p_token_hash) on conflict(store_id,token_hash) do nothing;
 end if;
 if p_actor is not null or p_action='assistant' then
   select * into s from public.food_support_sessions where id=p_session and store_id=p_store for update;
 else
   if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_ACCESS'; end if;
   select * into s from public.food_support_sessions where store_id=p_store and token_hash=p_token_hash and expires_at>now() for update;
 end if;
 if s.id is null then raise exception 'INVALID_ACCESS'; end if;
 if p_actor is null and p_action not in ('start','list','send','human','assistant','order_status') then raise exception 'ACCESS_DENIED'; end if;
 if p_action='order_status' and p_payload ? 'orderHash' then
   if (p_payload->>'orderHash') !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_ORDER_ACCESS'; end if;
   insert into public.food_support_orders(session_id,store_id,order_id,order_token_hash)
    select s.id,p_store,c.order_id,t.token_hash from public.food_order_conversation_tokens t
    join public.food_order_conversations c on c.id=t.conversation_id and c.store_id=p_store
    where t.token_hash=p_payload->>'orderHash' and t.revoked_at is null and t.expires_at>now()
    on conflict(session_id,order_id) do update set order_token_hash=excluded.order_token_hash returning order_id into v_id;
   if v_id is null then raise exception 'INVALID_ORDER_ACCESS'; end if;
 end if;
 if p_action in ('send','staff_send','assistant') then
   if length(v_body) not between 1 and 2000 or p_request is null then raise exception 'INVALID_MESSAGE'; end if;
   select * into v_message from public.food_support_messages where session_id=s.id and sender=case p_action when 'send' then 'customer' when 'staff_send' then 'store' else 'assistant' end and request_id=p_request;
   if found then
    if v_message.body<>v_body or v_message.actor is distinct from p_actor then raise exception 'REQUEST_CONFLICT'; end if;
    v_duplicate:=true;
   else
    if p_action='assistant' and (s.state<>'bot' or s.revision is distinct from p_revision or s.expires_at<=now()) then return jsonb_build_object('discarded',true); end if;
    -- Recheck publication in the same transaction as persisting an AI reply.
    if p_action='assistant' and p_payload ? 'knowledge' then
     if jsonb_typeof(p_payload->'knowledge')<>'array' or jsonb_array_length(p_payload->'knowledge') not between 1 and 2 then raise exception 'INVALID_KNOWLEDGE'; end if;
     perform 1 from public.food_support_knowledge k where k.store_id=p_store and k.id in(select (item->>'id')::uuid from jsonb_array_elements(p_payload->'knowledge') item) for share;
     if exists(select 1 from jsonb_array_elements(p_payload->'knowledge') item where not exists(select 1 from public.food_support_knowledge k where k.id=(item->>'id')::uuid and k.store_id=p_store and k.status='published' and k.visibility='public' and k.updated_at=(item->>'updatedAt')::timestamptz)) then raise exception 'KNOWLEDGE_CHANGED'; end if;
     select left(string_agg(k.title||E'\n'||k.body,E'\n\n' order by k.id),2000) into v_body from public.food_support_knowledge k where k.store_id=p_store and k.id in(select (item->>'id')::uuid from jsonb_array_elements(p_payload->'knowledge') item);
    end if;
    if p_action='staff_send' and (s.state<>'human' or s.assigned_to is distinct from p_actor) then raise exception 'TAKE_FIRST'; end if;
    if (select count(*) from public.food_support_messages where session_id=s.id)>=2000 then raise exception 'CONVERSATION_FULL'; end if;
    if (select count(*) from public.food_support_messages where session_id=s.id and sender='customer' and created_at>now()-interval '1 minute')>=20 and p_action='send' then raise exception 'RATE_LIMITED'; end if;
    insert into public.food_support_messages(session_id,sender,actor,request_id,body) values(s.id,case p_action when 'send' then 'customer' when 'staff_send' then 'store' else 'assistant' end,p_actor,p_request,v_body);
    update public.food_support_sessions set updated_at=now(),revision=revision+1,
      state=case when p_action='send' and state='closed' or p_action='assistant' and p_payload->>'handoff'='true' then 'waiting' else state end where id=s.id;
    if p_action='send' then
     -- Extractive context: customer quotations, never promoted to store rules.
     update public.food_support_sessions set summary=coalesce((select string_agg(left(body,200),E'\n' order by seq) from (select body,seq from public.food_support_messages where session_id=s.id and sender='customer' order by seq desc limit 6) recent),'') where id=s.id;
    end if;
   end if;
 elsif p_action in ('take','resume','close','human') then
   if p_action='human' and p_revision is not null and (s.state<>'bot' or s.revision<>p_revision) then return jsonb_build_object('discarded',true); end if;
   if p_action='take' and s.state='human' and s.assigned_to is distinct from p_actor then raise exception 'ALREADY_ASSIGNED'; end if;
   if p_action in ('resume','close') and s.state='human' and s.assigned_to is distinct from p_actor then raise exception 'ALREADY_ASSIGNED'; end if;
   if p_action='human' and s.state in ('waiting','human') then null;
   else
    update public.food_support_sessions set state=case p_action when 'take' then 'human' when 'resume' then 'bot' when 'close' then 'closed' else 'waiting' end,
      assigned_to=case when p_action='take' then p_actor else null end,revision=revision+1,updated_at=now() where id=s.id;
    insert into public.food_support_messages(session_id,sender,actor,request_id,body) values(s.id,'system',p_actor,gen_random_uuid(),case p_action when 'take' then 'A loja assumiu o atendimento.' when 'resume' then 'Atendimento automático retomado.' when 'close' then 'Atendimento encerrado. Envie uma mensagem para solicitar a retomada.' else 'Atendimento humano solicitado. A loja responderá por aqui; não há prazo confirmado.' end);
   end if;
 elsif p_action not in ('list','start','staff_list','order_status') then raise exception 'INVALID_ACTION'; end if;
 select * into s from public.food_support_sessions where id=s.id;
 if p_actor is not null then
   insert into public.food_support_reads(session_id,actor,last_seq) values(s.id,p_actor,coalesce((select max(seq) from public.food_support_messages where session_id=s.id),0)) on conflict(session_id,actor) do update set last_seq=excluded.last_seq;
 end if;
 return jsonb_build_object('id',s.id,'state',s.state,'revision',s.revision,'summary',s.summary,'assignedTo',s.assigned_to,'duplicate',v_duplicate,
   'respond',p_action='send' and s.state='bot' and not exists(select 1 from public.food_support_messages where session_id=s.id and sender='assistant' and request_id=p_request) and p_request=(select request_id from public.food_support_messages where session_id=s.id and sender='customer' order by seq desc limit 1),
   'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'number',o.order_number,'status',o.status,'paymentStatus',o.payment_status,'total',o.total,'scheduledFor',o.scheduled_for) order by o.created_at desc) from public.food_support_orders l join public.food_orders o on o.id=l.order_id and o.store_id=l.store_id join public.food_order_conversation_tokens t on t.token_hash=l.order_token_hash where l.session_id=s.id and l.store_id=p_store and (p_actor is not null or (t.revoked_at is null and t.expires_at>now()))),'[]'::jsonb),
   'messages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'sender',sender,'body',body,'createdAt',created_at) order by seq) from (select * from public.food_support_messages where session_id=s.id order by seq desc limit 100) recent),'[]'::jsonb));
end $$;
revoke all on function public.food_support_v1(uuid,text,text,uuid,uuid,text,uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.food_support_v1(uuid,text,text,uuid,uuid,text,uuid,bigint,jsonb) to service_role;

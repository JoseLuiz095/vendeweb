import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite(),store='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',user='20000000-0000-4000-8000-000000000001',session='40000000-0000-4000-8000-000000000001';
const campaign=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema food_business_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
create table public.food_stores(id uuid primary key,active bool default true,creator bool default true,visual_theme jsonb);
create table public.food_creator_campaigns(id uuid primary key,store_id uuid references public.food_stores(id),title text,status text,starts_at timestamptz,ends_at timestamptz,created_at timestamptz default now(),unique(id,store_id));
create function public.food_store_accessible(p_store uuid) returns bool language sql stable as $$select coalesce((select active from public.food_stores where id=p_store),false)$$;
create function food_business_private.module_enabled(p_store uuid,p_module text) returns bool language sql stable as $$select coalesce((select creator from public.food_stores where id=p_store),false)$$;
create function food_business_private.read_module(p_store uuid,p_module text) returns bool language sql stable as $$select auth.uid()='${user}'::uuid and p_store='${store}'::uuid and food_business_private.module_enabled(p_store,p_module)$$;
insert into public.food_stores(id) values('${store}'),('${other}');
insert into public.food_creator_campaigns(id,store_id,title,status) values('${campaign(1)}','${store}','Natal','active'),('${campaign(2)}','${other}','Outra loja','active');
insert into public.food_creator_campaigns(id,store_id,title,status,ends_at) values('${campaign(3)}','${store}','Expirada','active',now()-interval '1 day');
`);
await db.exec(await readFile(new URL('../supabase/migrations/20261202115849_marketing_campaign_visits.sql',import.meta.url),'utf8'));
const visit=(s=store,c=campaign(1),anon=session)=>db.query('select public.food_track_campaign_visit_v1($1,$2,$3)',[s,c,anon]);
await db.exec('set role anon');await visit();await visit();await visit(store,campaign(2));await visit(store,campaign(3));
await assert.rejects(db.query('select * from food_marketing_private.campaign_visits'),'anônimo não lê identificadores de sessões');
await assert.rejects(db.query('select public.food_campaign_visits_v1($1,now()-interval \'1 day\',now()+interval \'1 day\')',[store]),'anônimo não lê relatório');
await db.exec('reset role');let result=await db.query('select count(*)::int as n from food_marketing_private.campaign_visits');assert.equal(result.rows[0].n,1,'retry + visita do produto/vitrine contam uma sessão-dia; campanha de outra loja/expirada recusadas');
await db.exec(`update public.food_stores set creator=false where id='${store}';set role anon`);await visit(store,campaign(1),'40000000-0000-4000-8000-000000000002');await db.exec('reset role');result=await db.query('select count(*)::int n from food_marketing_private.campaign_visits');assert.equal(result.rows[0].n,1,'módulo desativado não coleta');
await db.exec(`update public.food_stores set creator=true where id='${store}';set role authenticated;select set_config('test.user','${user}',false)`);
result=await db.query('select public.food_campaign_visits_v1($1,now()-interval \'1 day\',now()+interval \'1 day\') as report',[store]);assert.equal(result.rows[0].report.items.find(x=>x.id===campaign(1)).sessions,1);assert.equal(result.rows[0].report.attributed_orders,null);assert.equal(result.rows[0].report.instagram_reach,null);
await assert.rejects(db.query('select public.food_campaign_visits_v1($1,now()-interval \'1 day\',now())',[other]),'gestor não lê outra loja');
await assert.rejects(db.query('select public.food_campaign_visits_v1($1,now(),now()-interval \'1 day\')',[store]),'período invertido recusado');
await assert.rejects(db.query('select public.food_campaign_visits_v1($1,now()-interval \'400 days\',now())',[store]),'limite de consulta explícito');
await assert.rejects(db.exec(`insert into food_marketing_private.campaign_visits values('${store}','${campaign(1)}','${session}',current_date,now())`),'autenticado sem escrita direta');
await db.exec('reset role');
for(let i=4;i<=104;i++)await db.query('insert into public.food_creator_campaigns(id,store_id,title,status) values($1,$2,$3,\'active\')',[campaign(i),store,'Campanha '+i]);
await db.exec('set role anon');for(let i=4;i<=104;i++)await visit(store,campaign(i));
await db.exec('reset role');result=await db.query('select count(*)::int n from food_marketing_private.campaign_visits');assert.equal(result.rows[0].n,100,'teto técnico de campanhas distintas por sessão/loja/dia');
result=await db.query(`select relrowsecurity as rls from pg_class where oid='food_marketing_private.campaign_visits'::regclass`);assert.equal(result.rows[0].rls,true);
await db.exec(`
  create table public.food_orders (
    id uuid primary key default gen_random_uuid(), store_id uuid references public.food_stores(id),
    public_request_id uuid, order_number bigint generated always as identity,
    recipient_name text, recipient_phone text, card_message text, card_signature text, anonymous_sender boolean,
    delivery_type text not null default 'delivery',
    total numeric not null default 100, status text not null default 'received',
    payment_status text not null default 'pending', created_at timestamptz not null default now(),
    unique(store_id,public_request_id)
  );
  create function public.food_create_public_order_with_receipt_v1(payload jsonb)
  returns table(order_id uuid, order_number bigint, order_total numeric)
  language sql security definer as $$
    insert into public.food_orders as o (store_id, public_request_id)
    values ((payload->>'store_id')::uuid,(payload->>'public_request_id')::uuid)
    on conflict (store_id,public_request_id) do update set status=o.status
    returning o.id,o.order_number,o.total
  $$;
`);
await db.exec(await readFile(new URL('../supabase/migrations/20261221132000_food_creator_campaign_sales.sql', import.meta.url), 'utf8'));
const checkout = async (request, source, shop = store) => (await db.query(
  'select * from public.food_create_public_order_with_receipt_v2($1::jsonb)',
  [JSON.stringify({ store_id: shop, public_request_id: request, campaign_id: source })],
)).rows[0].order_id;
const report = async () => (await db.query(
  "select public.food_campaign_sales_v1($1,now()-interval '1 day',now()+interval '1 day') as report",
  [store],
)).rows[0].report;
const request = '50000000-0000-4000-8000-000000000001';
await db.exec('set role anon');
await assert.rejects(checkout(request, campaign(1)), 'checkout de atribuição exige a Edge Function');
await db.exec('reset role; set role service_role');
const tagged = await checkout(request, campaign(1));
assert.equal(await checkout(request, campaign(4)), tagged, 'reenvio ignora mudança de origem');
await checkout('50000000-0000-4000-8000-000000000002', null);
await checkout('50000000-0000-4000-8000-000000000003', campaign(2));
await checkout('50000000-0000-4000-8000-000000000004', campaign(1), other);
await db.exec('reset role');
await db.query("update public.food_orders set payment_status='paid' where id=$1", [tagged]);
await db.exec('set role authenticated');
let sales = await report();
assert.equal(sales.attributed_orders, 1);
assert.equal(sales.unattributed_orders, 2);
assert.equal(sales.items.find((item) => item.id === campaign(1)).paid, 1);
assert.equal(sales.items.find((item) => item.id === campaign(1)).revenue, 100);
await db.exec('reset role');
await db.query("update public.food_orders set payment_status='pending' where id=$1", [tagged]);
await db.exec('set role authenticated');
sales = await report();
assert.equal(sales.items.find((item) => item.id === campaign(1)).paid, 0);
assert.equal(sales.items.find((item) => item.id === campaign(1)).reversed, 1);
assert.equal(sales.items.find((item) => item.id === campaign(1)).revenue, 0);
await db.exec('reset role');
await db.query("update public.food_stores set visual_theme=jsonb_build_object('businessSegment','florist'),creator=false where id=$1",[other]);
const gift = {
  store_id: other, public_request_id: '50000000-0000-4000-8000-000000000005',
  florist_dispatch: { recipient_name: 'Destinatária Lia', card_message: 'Parabéns!', card_signature: 'Ana', anonymous_sender: true },
};
const createGift = async (payload) => (await db.query('select * from public.food_create_public_order_with_receipt_v2($1::jsonb)', [JSON.stringify(payload)])).rows[0].order_id;
const giftId = await createGift(gift);
assert.equal(await createGift({ ...gift, florist_dispatch: { recipient_name: 'Nome alterado' } }), giftId);
const giftDetails = (await db.query('select recipient_name,card_message,card_signature,anonymous_sender from public.food_orders where id=$1',[giftId])).rows[0];
assert.deepEqual(giftDetails,{recipient_name:'Destinatária Lia',card_message:'Parabéns!',card_signature:null,anonymous_sender:true});
console.log('OK floricultura: checkout preserva destinatário e cartão anônimo, inclusive no reenvio.');
console.log('OK marketing: deduplicação, autorização, troca de loja, perda de origem, pagamento e reversão.');
await db.close();

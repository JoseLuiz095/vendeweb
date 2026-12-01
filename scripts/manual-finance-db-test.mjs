import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
export async function runManualFinanceTests(db,concurrentCases){let checks=0;const ok=(v)=>{assert.ok(v);checks++};const rejects=async(fn)=>{await assert.rejects(fn);checks++};
const user=randomUUID(),other=randomUUID(),store=randomUUID(),outside=randomUUID(),category=randomUUID();
try{
await db.exec(`create role anon;create role authenticated;create schema auth;
create table auth.users(id uuid primary key);create table food_stores(id uuid primary key);
create table food_store_users(user_id uuid,store_id uuid,must_change_password boolean default false);
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
create function food_can_manage_finance(s uuid) returns boolean language sql as $$select exists(select 1 from public.food_store_users where store_id=s and user_id=auth.uid())$$;
create table food_financial_categories(id uuid primary key,store_id uuid,active bool,direction text);
create table food_financial_entries(id uuid primary key default gen_random_uuid(),store_id uuid references food_stores,direction text,source text,category_id uuid,description text,amount numeric(12,2),occurred_on date,due_on date,status text,paid_at timestamptz,payment_method text,counterparty text,document_type text,document_number text,notes text,created_by uuid);
`);
await db.query('insert into auth.users values($1),($2)',[user,other]);await db.query('insert into food_stores values($1),($2)',[store,outside]);await db.query('insert into food_store_users values($1,$2,false)',[user,store]);await db.query("insert into food_financial_categories values($1,$2,true,'expense')",[category,outside]);
await db.exec(readFileSync('supabase/migrations/20261201170718_food_manual_finance_idempotency.sql','utf8'));
const payload={description:'Despesa operacional',amount:12.34,direction:'expense',status:'paid',occurred_on:'2026-12-01',document_type:'none'},key=randomUUID();
const save=(data=payload,k=key,s=store)=>db.query('select * from food_financial_manual_create_v1($1,$2,$3)',[s,k,data]);
await db.query("select set_config('test.user',$1,false)",[user]);
const first=(await save()).rows[0];const retry=(await save()).rows[0];ok(first.id===retry.id);ok((await db.query('select * from food_financial_entries')).rows.length===1);ok(first.amount==='12.34'||first.amount===12.34);
await concurrentCases?.({db,user,store,payload});
await rejects(()=>save({...payload,amount:99}));await rejects(()=>save(payload,randomUUID(),outside));await rejects(()=>save({...payload,amount:0},randomUUID()));await rejects(()=>save({...payload,amount:1.234},randomUUID()));await rejects(()=>save({...payload,category_id:category},randomUUID()));await rejects(()=>save({...payload,source:'order'},randomUUID()));
await db.query("select set_config('test.user',$1,false)",[other]);await rejects(()=>save());
await db.query("select set_config('test.user',$1,false)",[user]);await db.exec('update food_store_users set must_change_password=true');await rejects(()=>save(payload,randomUUID()));
await db.exec('set role anon');await rejects(()=>save());
console.log(`${checks} verificações: retry pós-commit, payload divergente, valor, categoria, isolamento e permissão.`);
}finally{await db.close()}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await runManualFinanceTests(new PGlite());

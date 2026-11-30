import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
test('diagnostic state is isolated, actor bound, expires and is consumed once',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key); create table public.food_stores(id uuid primary key); create table public.food_mp_test_oauth_slots(store_id uuid primary key,generation bigint,seller_id text); create function public.food_mp_test_oauth_authorize_v1(a uuid,s uuid) returns boolean language sql as $$ select a='11111111-1111-4111-8111-111111111111'::uuid and s='3659d8c9-0e68-4c86-9e0d-779c36ff28a9'::uuid $$; insert into auth.users values('11111111-1111-4111-8111-111111111111'); insert into public.food_stores values('3659d8c9-0e68-4c86-9e0d-779c36ff28a9'); insert into public.food_mp_test_oauth_slots values('3659d8c9-0e68-4c86-9e0d-779c36ff28a9',7,'3840680792');`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261130154248_food_mp_diagnostic_oauth_states.sql',import.meta.url),'utf8'));
  const a='11111111-1111-4111-8111-111111111111',s='3659d8c9-0e68-4c86-9e0d-779c36ff28a9',hash='A'.repeat(43);
  const inserted=await db.query(`select public.food_mp_diagnostic_oauth_start_v1($1,$2,$3,'v1.safe',now()+interval '5 minutes') as ok`,[s,a,hash]);assert.equal(inserted.rows[0].ok,true);
  assert.deepEqual((await db.query('select generation,seller_id from public.food_mp_test_oauth_slots')).rows,[{generation:7,seller_id:'3840680792'}]);
  assert.equal((await db.query(`select public.food_mp_diagnostic_oauth_consume_v1($1,'22222222-2222-4222-8222-222222222222',$2) as v`,[s,hash])).rows[0].v,null);
  const outcomes=await Promise.all([db.query('select public.food_mp_diagnostic_oauth_consume_v1($1,$2,$3) as v',[s,a,hash]),db.query('select public.food_mp_diagnostic_oauth_consume_v1($1,$2,$3) as v',[s,a,hash])]);
  assert.deepEqual(outcomes.map(x=>x.rows[0].v).sort((x,y)=>String(x).localeCompare(String(y))),[null,'v1.safe']);
  const expiredHash='B'.repeat(43);await db.query(`insert into public.food_mp_diagnostic_oauth_states(state_hash,store_id,actor_id,sealed_verifier,expires_at) values($1,$2,$3,'v1.safe',now()-interval '1 minute')`,[expiredHash,s,a]);assert.equal((await db.query('select public.food_mp_diagnostic_oauth_consume_v1($1,$2,$3) as v',[s,a,expiredHash])).rows[0].v,null);
  const rights=await db.query(`select has_table_privilege('anon','public.food_mp_diagnostic_oauth_states','select') as table_read,has_function_privilege('authenticated','public.food_mp_diagnostic_oauth_consume_v1(uuid,uuid,text)','execute') as function_execute`);
  assert.equal(rights.rows[0].table_read,false);assert.equal(rights.rows[0].function_execute,false);
 }finally{await db.close();}
});

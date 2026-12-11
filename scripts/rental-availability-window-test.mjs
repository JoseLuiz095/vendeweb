import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const store=id(1),other=id(2),offer=id(3),otherOffer=id(4),org=id(5);
const migrationPaths=['supabase/migrations/20261211135153_rental_availability_window.sql','supabase/migrations/20261211135154_rental_availability_admin.sql','supabase/migrations/20261211135155_rental_availability_public.sql'];
const query=async(s,args=[])=>db.query(s,args);
const admin=async(start,end)=> (await query('select public.food_rental_availability_v1($1,$2,$3) as result',[store,start,end])).rows[0].result.assets[0];
const pub=async(offers=[offer])=>(await query('select public.food_rental_public_availability($1,$2::uuid[],$3,$4) as result',[store,offers,'2026-12-20','2026-12-20'])).rows[0].result;
try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema food_modules_private;
 create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''test.user'',true),'''')::uuid';
 create table public.food_module_stores(store_id uuid primary key,organization_id uuid);
 create table public.food_module_settings(store_id uuid primary key,rental_hold_until_decision boolean);
 create table public.food_rental_assets(store_id uuid,offer_id uuid primary key,units integer,maintenance boolean);
 create table public.food_module_offers(id uuid primary key,name text,active boolean,published boolean);
 create table public.food_module_order_items(id uuid primary key,order_id uuid,store_id uuid);
 create table public.food_rental_event_logistics(order_id uuid primary key,store_id uuid,delivery_at timestamptz,collection_at timestamptz);
 create table public.food_rental_reservations(id uuid primary key,offer_id uuid,item_id uuid,store_id uuid,starts_at timestamptz,ends_at timestamptz,status text,checked_out_at timestamptz,returned_at timestamptz);
 create function food_modules_private.food_modules_access(uuid,uuid) returns boolean language sql stable as 'select $2=''${store}''::uuid';
 create function public.food_rental_availability_v1(p_store uuid,p_starts timestamptz,p_ends timestamptz) returns jsonb language sql as 'select null::jsonb';
 create function public.food_rental_public_availability(p_store uuid,p_offer_ids uuid[],p_from date,p_to date) returns jsonb language sql as 'select null::jsonb';
 revoke execute on function public.food_rental_availability_v1(uuid,timestamptz,timestamptz) from public,anon;
 grant execute on function public.food_rental_availability_v1(uuid,timestamptz,timestamptz) to authenticated,service_role;
 revoke execute on function public.food_rental_public_availability(uuid,uuid[],date,date) from public,anon,authenticated;
 grant execute on function public.food_rental_public_availability(uuid,uuid[],date,date) to service_role;
 insert into public.food_module_stores values ('${store}','${org}'),('${other}','${org}');
 insert into public.food_module_settings values ('${store}',true);
 insert into public.food_rental_assets values ('${store}','${offer}',2,false),('${other}','${otherOffer}',1,false);
 insert into public.food_module_offers values ('${offer}','Pula-pula',true,true),('${otherOffer}','Outra loja',true,true);
 select set_config('test.user','${id(9)}',false);`);
 for(const path of migrationPaths)await db.exec(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
 const add=async(n,start,end,status='reserved',returned=null,checkout=null)=>{
  await query('insert into public.food_module_order_items values ($1,$2,$3)',[id(n),id(n+100),store]);
  await query('insert into public.food_rental_reservations values ($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id(n+200),offer,id(n),store,start,end,status,checkout,returned]);
 };
 await add(10,'2026-12-20T10:00Z','2026-12-20T12:00Z');
 await query('insert into public.food_rental_event_logistics values($1,$2,$3,$4)',[id(110),store,'2026-12-20T09:00Z','2026-12-20T13:00Z']);
 assert.equal((await admin('2026-12-20T12:30Z','2026-12-20T13:00Z')).free_units,1);
 assert.equal((await admin('2026-12-20T13:00Z','2026-12-20T14:00Z')).free_units,2);
 await add(11,'2026-12-20T12:30Z','2026-12-20T14:00Z','requested');
 assert.equal((await admin('2026-12-20T12:30Z','2026-12-20T13:00Z')).status,'reserved');
 assert.equal((await pub())[0].days[0].free,0);
 await query('update public.food_module_settings set rental_hold_until_decision=false');
 assert.equal((await admin('2026-12-20T12:30Z','2026-12-20T13:00Z')).free_units,1);
 assert.equal((await pub())[0].days[0].free,0); // public remains conservative
 await add(12,'2026-12-20T12:00Z','2026-12-20T16:00Z','returned','2026-12-20T12:15Z','2026-12-20T11:00Z');
 assert.equal((await admin('2026-12-20T12:30Z','2026-12-20T13:00Z')).free_units,1);
 assert.deepEqual(await pub([otherOffer]),[]);
 const result=await pub();assert.deepEqual(Object.keys(result[0]).sort(),['days','name','offer_id','units']);
 await add(13,'2026-12-21T10:00Z','2026-12-21T12:00Z','cancelled',null,'2026-12-21T09:00Z');
 const snapshot=async()=>(await query('select * from food_modules_private.food_rental_window_snapshot($1,$2,$3,$4,$5,$6)',[store,offer,'2026-12-21T13:00Z','2026-12-21T14:00Z',false,'2026-12-21T15:00Z'])).rows[0];
 assert.equal((await snapshot()).occupied,1);
 await query('update public.food_rental_reservations set returned_at=$1 where id=$2',['2026-12-21T14:30Z',id(213)]);
 assert.equal((await snapshot()).occupied,0);
 await query('update public.food_rental_assets set maintenance=true where offer_id=$1',[offer]);
 assert.equal((await admin('2026-12-20T17:00Z','2026-12-20T18:00Z')).status,'maintenance');
 assert.equal((await pub())[0].days[0].free,0);
 await query('update public.food_rental_assets set maintenance=false where offer_id=$1',[offer]);
 await query('update public.food_module_offers set published=false where id=$1',[offer]);
 assert.deepEqual(await pub(),[]);
 await assert.rejects(query('select public.food_rental_availability_v1($1,$2,$3)',[other,'2026-12-20T10:00Z','2026-12-20T11:00Z']),/Acesso negado/);
 await assert.rejects(query('select public.food_rental_public_availability($1,$2::uuid[],$3,$4)',[store,[offer],'2026-12-20','2027-04-01']),/Período inválido/);
 const acl=(await query(`select has_function_privilege('anon','public.food_rental_availability_v1(uuid,timestamptz,timestamptz)','execute') as admin_anon,
 has_function_privilege('authenticated','public.food_rental_public_availability(uuid,uuid[],date,date)','execute') as public_auth,
 has_function_privilege('service_role','public.food_rental_public_availability(uuid,uuid[],date,date)','execute') as public_service,
 has_function_privilege('authenticated','food_modules_private.food_rental_window_snapshot(uuid,uuid,timestamptz,timestamptz,boolean,timestamptz)','execute') as helper_auth`)).rows[0];
 assert.deepEqual(acl,{admin_anon:false,public_auth:false,public_service:true,helper_auth:false});
 console.log('Disponibilidade logística: 17 verificações de integração, capacidade, políticas e ACL aprovadas.');
}finally{await db.close();}

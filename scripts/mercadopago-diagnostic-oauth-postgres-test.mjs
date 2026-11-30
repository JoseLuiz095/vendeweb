/** PostgreSQL 17 local e efêmero; não aceita URL de banco remoto. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {mkdtemp,rm,realpath,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {randomBytes} from 'node:crypto';
assert.notEqual(process.getuid?.(),0,'Execute como usuário sem privilégios.');
assert.ok(process.env.FOOD_DB_TEST_RUNTIME,'Defina FOOD_DB_TEST_RUNTIME para dependências isoladas.');
const requireRuntime=createRequire(path.join(path.resolve(process.env.FOOD_DB_TEST_RUNTIME),'food-db-test.cjs'));
const {default:EmbeddedPostgres}=await import(pathToFileURL(requireRuntime.resolve('embedded-postgres')));
const pg=requireRuntime('pg');
const parent=await realpath(tmpdir()),dir=await mkdtemp(path.join(parent,'food-mp-oauth-diagnostic-'));
const clients=[];let server;
try{
 const sock=net.createServer();await new Promise((resolve,reject)=>{sock.once('error',reject);sock.listen(0,'127.0.0.1',resolve)});
 const port=sock.address().port;await new Promise(resolve=>sock.close(resolve));
 const password=randomBytes(24).toString('hex');
 server=new EmbeddedPostgres({databaseDir:path.join(dir,'data'),port,user:'postgres',password,authMethod:'scram-sha-256',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:message=>{if(message.includes('FATAL')||message.includes('error'))console.error(message)},onError:console.error});
 await server.initialise();await server.start();
 const connect=async name=>{const client=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres',password,application_name:name,connectionTimeoutMillis:10000,options:'-c statement_timeout=20000 -c lock_timeout=15000'});await client.connect();clients.push(client);return client;};
 const admin=await connect('mp-diag-admin'),a=await connect('mp-diag-a'),b=await connect('mp-diag-b');
 assert.match((await admin.query('show server_version')).rows[0].server_version,/^17\./);
 await admin.query(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create table public.food_stores(id uuid primary key);create table public.food_mp_test_oauth_slots(store_id uuid primary key,generation bigint,seller_id text);create function public.food_mp_test_oauth_authorize_v1(a uuid,s uuid) returns boolean language sql as $$ select a='11111111-1111-4111-8111-111111111111'::uuid and s='3659d8c9-0e68-4c86-9e0d-779c36ff28a9'::uuid $$;insert into auth.users values('11111111-1111-4111-8111-111111111111');insert into food_stores values('3659d8c9-0e68-4c86-9e0d-779c36ff28a9');insert into food_mp_test_oauth_slots values('3659d8c9-0e68-4c86-9e0d-779c36ff28a9',7,'3840680792');`);
 await admin.query(await readFile(new URL('../supabase/migrations/20261130154248_food_mp_diagnostic_oauth_states.sql',import.meta.url),'utf8'));
 const store='3659d8c9-0e68-4c86-9e0d-779c36ff28a9',actor='11111111-1111-4111-8111-111111111111',hash='A'.repeat(43);
 assert.equal((await admin.query(`select food_mp_diagnostic_oauth_start_v1($1,$2,$3,'v1.safe',now()+interval '5 minutes') ok`,[store,actor,hash])).rows[0].ok,true);
 await a.query('set role service_role');await b.query('set role service_role');await a.query('begin');
 const first=await a.query('select food_mp_diagnostic_oauth_consume_v1($1,$2,$3) v',[store,actor,hash]);assert.equal(first.rows[0].v,'v1.safe');
 const second=b.query('select food_mp_diagnostic_oauth_consume_v1($1,$2,$3) v',[store,actor,hash]);
 let blocked=false;for(let i=0;i<50;i++){const state=await admin.query("select wait_event_type from pg_stat_activity where application_name='mp-diag-b'");if(state.rows[0]?.wait_event_type==='Lock'){blocked=true;break;}await new Promise(resolve=>setTimeout(resolve,100));}
 assert.equal(blocked,true,'Segunda sessão deve esperar lock da primeira.');
 await a.query('commit');assert.equal((await second).rows[0].v,null);
 const slot=(await admin.query('select generation,seller_id from food_mp_test_oauth_slots')).rows[0];assert.equal(slot.generation,'7');assert.equal(slot.seller_id,'3840680792');
 console.log('PostgreSQL 17: consumo concorrente único confirmado; slot e geração preservados.');
}finally{
 await Promise.allSettled(clients.map(c=>c.end()));if(server)await server.stop();
 assert.equal(path.dirname(dir),parent);assert.ok(path.basename(dir).startsWith('food-mp-oauth-diagnostic-'));await rm(dir,{recursive:true,force:true,maxRetries:20,retryDelay:100});
}

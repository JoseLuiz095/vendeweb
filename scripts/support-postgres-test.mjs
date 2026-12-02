/** Isolated PostgreSQL 17 concurrency checks. Never accepts a remote database URL. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {mkdtemp,rm,realpath,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {randomBytes,randomUUID} from 'node:crypto';

assert.notEqual(process.getuid?.(),0,'Run as a non-root user; this runner never changes OS accounts.');
assert.ok(process.env.FOOD_DB_TEST_RUNTIME,'Set FOOD_DB_TEST_RUNTIME to isolated embedded-postgres and pg dependencies.');
const requireRuntime=createRequire(path.join(path.resolve(process.env.FOOD_DB_TEST_RUNTIME),'food-db-test.cjs'));
const {default:EmbeddedPostgres}=await import(pathToFileURL(requireRuntime.resolve('embedded-postgres')));
const pg=requireRuntime('pg');pg.types.setTypeParser(20,Number);
const parent=await realpath(tmpdir()),dir=await mkdtemp(path.join(parent,'food-support-'));
const socket=net.createServer();await new Promise((resolve,reject)=>{socket.once('error',reject);socket.listen(0,'127.0.0.1',resolve);});
const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
const password=randomBytes(24).toString('hex');
const config={host:'127.0.0.1',port,user:'postgres',database:'postgres',password,connectionTimeoutMillis:10000,options:'-c statement_timeout=20000 -c lock_timeout=15000'};
const server=new EmbeddedPostgres({databaseDir:path.join(dir,'data'),port,user:'postgres',password,authMethod:'scram-sha-256',persistent:true,
 initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
const clients=[];
const connect=async()=>{const c=new pg.Client(config);await c.connect();clients.push(c);return c;};
const store=randomUUID(),actor=randomUUID(),otherActor=randomUUID(),hash='a'.repeat(64);
const call=async(c,action,opts={})=>(await c.query('select food_support_v1($1,$2,$3,$4,$5,$6,$7,$8,$9) result',[
 store,action,hash,opts.actor??null,opts.id??null,opts.body??null,opts.request??null,opts.revision??null,JSON.stringify(opts.payload??{})])).rows[0].result;
const waitForLock=async(observer,client)=>{
 const pid=(await client.query('select pg_backend_pid() pid')).rows[0].pid;
 return async()=>{const end=Date.now()+5000;while(Date.now()<end){if((await observer.query("select wait_event_type='Lock' waiting from pg_stat_activity where pid=$1",[pid])).rows[0]?.waiting)return;await new Promise(r=>setTimeout(r,20));}assert.fail('Second PostgreSQL connection did not block on the expected row lock.');};
};
try{
 await server.initialise();await server.start();
 const db=await connect(),a=await connect(),b=await connect();
 const version=(await db.query('show server_version')).rows[0].server_version;assert.match(version,/^17\./);
 await db.query(`create role anon;create role authenticated;create role service_role bypassrls;
  create schema auth;create table auth.users(id uuid primary key);
  create table food_stores(id uuid primary key,active boolean default true,access_status text default 'online');
  create table food_store_users(store_id uuid,user_id uuid,active boolean default true,must_change_password boolean default false,role text);
  create table food_orders(id uuid primary key,store_id uuid,order_number bigint,status text,payment_status text,total numeric,scheduled_for timestamptz,created_at timestamptz default now(),unique(id,store_id));
  create table food_order_conversations(id uuid primary key,store_id uuid,order_id uuid);
  create table food_order_conversation_tokens(token_hash text primary key,conversation_id uuid,expires_at timestamptz,revoked_at timestamptz);`);
 await db.query(await readFile('supabase/patches/customer_support_v1.sql','utf8'));
 await db.query('insert into food_stores(id) values($1)',[store]);
 await db.query('insert into auth.users(id) values($1),($2)',[actor,otherActor]);
 await db.query("insert into food_store_users(store_id,user_id,role) values($1,$2,'owner'),($1,$3,'manager')",[store,actor,otherActor]);
 const s=await call(db,'start'),id=s.id;

 // A committed takeover serializes and rejects a competing assignee.
 let wait=await waitForLock(db,b);
 await a.query('begin');await call(a,'take',{actor,id});
 let pending=call(b,'take',{actor:otherActor,id}).then(value=>({value}),error=>({error}));
 await wait();await a.query('commit');assert.match((await pending).error?.message??'',/ALREADY_ASSIGNED/);
 assert.equal((await call(db,'list')).assignedTo,actor);

 // Taking over while an automatic reply is pending discards that reply after commit.
 await call(db,'resume',{actor,id});
 let sent=await call(db,'send',{body:'Consulta de teste',request:randomUUID()});
 wait=await waitForLock(db,b);await a.query('begin');await call(a,'take',{actor,id});
 pending=call(b,'assistant',{id,body:'Resposta obsoleta',request:randomUUID(),revision:sent.revision}).then(value=>({value}),error=>({error}));
 await wait();await a.query('commit');assert.equal((await pending).value?.discarded,true);
 assert.ok(!(await call(db,'list')).messages.some(m=>m.body==='Resposta obsoleta'));

 // A concurrent retry with the same key produces one customer message.
 await call(db,'resume',{actor,id});const request=randomUUID();
 wait=await waitForLock(db,b);await a.query('begin');await call(a,'send',{body:'Mensagem única',request});
 pending=call(b,'send',{body:'Mensagem única',request}).then(value=>({value}),error=>({error}));
 await wait();await a.query('commit');assert.equal((await pending).value?.duplicate,true);
 assert.equal(Number((await db.query("select count(*) n from food_support_messages where session_id=$1 and sender='customer' and request_id=$2",[id,request])).rows[0].n),1);

 // Publication must reject a version changed by another transaction while waiting.
 const k=await call(db,'save_knowledge',{actor,body:'Texto público',payload:{title:'Retirada',visibility:'public'}});
 const original=(await call(db,'knowledge',{actor})).find(x=>x.id===k.id);
 wait=await waitForLock(db,b);await a.query('begin');
 await call(a,'save_knowledge',{actor,id:k.id,body:'Novo texto interno',payload:{title:'Retirada',visibility:'internal'}});
 pending=call(b,'publish_knowledge',{actor:otherActor,id:k.id,payload:{updatedAt:original.updated_at}}).then(value=>({value}),error=>({error}));
 await wait();await a.query('commit');assert.match((await pending).error?.message??'',/REVIEW_STALE/);

 // A knowledge answer cannot persist a body that became internal during its model call.
 let kb=(await call(db,'knowledge',{actor})).find(x=>x.id===k.id);
 await call(db,'save_knowledge',{actor,id:k.id,body:'Orientação publicada',payload:{title:'Retirada',visibility:'public'}});
 kb=(await call(db,'knowledge',{actor})).find(x=>x.id===k.id);
 await call(db,'publish_knowledge',{actor,id:k.id,payload:{updatedAt:kb.updated_at}});
 kb=(await call(db,'knowledge',{actor})).find(x=>x.id===k.id);
 sent=await call(db,'send',{body:'Dúvida sobre retirada',request:randomUUID()});
 wait=await waitForLock(db,b);await a.query('begin');
 await call(a,'save_knowledge',{actor,id:k.id,body:'Informação interna',payload:{title:'Retirada',visibility:'internal'}});
 pending=call(b,'assistant',{id,body:'Orientação publicada',request:randomUUID(),revision:sent.revision,payload:{knowledge:[{id:k.id,updatedAt:kb.updated_at}]}}).then(value=>({value}),error=>({error}));
 await wait();await a.query('commit');assert.match((await pending).error?.message??'',/KNOWLEDGE_CHANGED/);
 assert.ok(!(await call(db,'list')).messages.some(m=>m.body==='Informação interna'));
 console.log(`OK isolated PostgreSQL ${version}: exclusive takeover, stale automatic reply, concurrent replay, stale review and concurrent knowledge change.`);
}finally{
 await Promise.allSettled(clients.map(c=>c.end()));
 await server.stop().catch(()=>{});
 assert.equal(path.dirname(dir),parent);assert.ok(path.basename(dir).startsWith('food-support-'));
 await rm(dir,{recursive:true,force:true,maxRetries:20,retryDelay:100});
}

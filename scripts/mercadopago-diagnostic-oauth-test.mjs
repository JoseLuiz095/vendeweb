import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestOAuthHandler} from '../supabase/functions/food-mercadopago-oauth/handler.ts';
import {DUOFORMA_PILOT_STORE as store} from '../supabase/functions/_shared/mpTestWebhookAdapter.ts';
const origin='https://app.example.test';
function fixture(){
 const states=new Map(),key=crypto.getRandomValues(new Uint8Array(32));let calls=0,comparisons=0,connectionMutations=0;
 const deps={enabled:true,allowedOrigins:new Set([origin]),clientId:'123',clientSecret:'secret',redirectUri:'https://app.example.test/admin/configuracoes',key,now:()=>100000,
  authenticate:async jwt=>jwt==='ok'?'actor':null,authorize:async(actor,id)=>actor==='actor'&&id===store,
  status:async()=>({connected:true}),saveState:async()=>{connectionMutations++},consumeState:async()=>{connectionMutations++;return null},commitConnection:async()=>{connectionMutations++;return false},disconnect:async()=>{connectionMutations++},
  exchange:async()=>{calls++;return {user_id:'3835760583',access_token:'secret-access'}},verifyTestSeller:async(token,id)=>token==='secret-access'&&id==='3835760583',
  diagnostic:{save:async(v)=>{states.set(v.hash,v);return true;},consume:async({store,actor,hash})=>{const v=states.get(hash);if(!v||v.store!==store||v.actor!==actor||v.expiresAt<=deps.now())return null;states.delete(hash);return v.sealed;},compare:async()=>{comparisons++;return {direct:{result:'provider_order',status:'processed',category:'other',secret:'must-not-leak'},oauth:{result:'provider_order',status:'failed',category:'invalid_users_involved'}};}}
 };
 const call=async(body,token='ok')=>{const r=await createTestOAuthHandler(deps)(new Request('https://local.test',{method:'POST',headers:{origin,authorization:`Bearer ${token}`},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()}};
 const start=async()=>{const out=await call({action:'diagnostic_start',storeId:store});assert.equal(out.status,200);return new URL(out.body.authorizationUrl).searchParams.get('state')};
 return {deps,call,start,calls:()=>calls,comparisons:()=>comparisons,connectionMutations:()=>connectionMutations};
}
test('isolates state, consumes it once, validates identity and hides credentials',async()=>{
 const f=fixture(),state=await f.start();assert.match(state,/^D_/);
 const body={action:'diagnostic_complete',storeId:store,state,code:'one-use'};
 const [a,b]=await Promise.all([f.call(body),f.call(body)]);
 assert.deepEqual([a.status,b.status].sort(),[200,400]);assert.equal(f.calls(),1);assert.equal(f.comparisons(),1);assert.equal(f.connectionMutations(),0);
 assert(!JSON.stringify(a).includes('secret-access'));assert(!JSON.stringify(b).includes('must-not-leak'));
});
test('wrong seller and revoked access fail before comparison',async()=>{
 const f=fixture(),state=await f.start();f.deps.exchange=async()=>({user_id:'3840680792',access_token:'secret-access'});
 assert.equal((await f.call({action:'diagnostic_complete',storeId:store,state,code:'x'})).status,400);assert.equal(f.comparisons(),0);assert.equal(f.connectionMutations(),0);
});
test('diagnostic state cannot enter the standard callback route',async()=>{
 const f=fixture(),state=await f.start();
 assert.equal((await f.call({action:'complete',storeId:store,state,code:'x'})).status,400);assert.equal(f.calls(),0);
});

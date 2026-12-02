import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSupportHandler} from '../supabase/functions/food-customer-support/handler.ts';
import {maskSupportContext,parseSupportIntent,renderSupportAnswer} from '../supabase/functions/food-customer-support/grounding.ts';
const store='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222';
const base={id:session,state:'bot',revision:1,summary:'Quero comprar',messages:[{sender:'customer',body:'Quero comprar'}],respond:true};
const facts={products:[{id:'p1',name:'Pipoca',price:10}],knowledge:[{id:'k1',title:'Retirada',body:'Retirada na loja',updatedAt:'2026-12-02T12:00:00Z'}]};
function setup(extra={}){
 const calls=[];let intents=0;
 const deps={enabled:true,allowedOrigins:new Set(['https://www.vendeweb.com.br']),authenticate:async()=>null,rateLimit:async()=>{},facts:async()=>facts,intent:async()=>{intents++;return {kind:'catalog'}},rpc:async input=>{calls.push(input);return input.p_action==='send'?structuredClone(base):{...structuredClone(base),respond:false}},...extra};
 const handler=createSupportHandler(deps);
 const req=(body,headers={})=>handler(new Request('https://support.invalid',{method:'POST',headers:{origin:'https://www.vendeweb.com.br','content-type':'application/json',...headers},body:JSON.stringify({storeId:store,token:'a'.repeat(43),...body})}));
 return {req,calls,get intents(){return intents},handler};
}
test('customer token is digested, actor/session spoofing and arbitrary actions cannot escalate',async()=>{
 const s=setup();assert.equal((await s.req({action:'send',actor:'fake',sessionId:session,message:'Catálogo',requestId:crypto.randomUUID()})).status,200);
 assert.equal(s.calls[0].p_actor,undefined);assert.match(s.calls[0].p_token_hash,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(s.calls).includes('a'.repeat(43)));
 assert.equal((await s.req({action:'assistant'})).status,400);assert.equal((await s.req({action:'inbox'})).status,401);
 assert.equal((await s.req({action:'list',token:'bad'})).status,400);
});
test('human mode never calls Gemini and duplicate replay without pending answer never calls it',async()=>{
 for(const data of [{...base,state:'human',respond:false},{...base,state:'waiting',respond:false},{...base,duplicate:true,respond:false}]){
  const s=setup({rpc:async()=>data});await s.req({action:'send',message:'Oi',requestId:crypto.randomUUID()});assert.equal(s.intents,0);
 }
});
test('provider failure persists a clear fallback and queues human without any order action',async()=>{
 const s=setup({intent:async()=>{throw Error('provider secret text')}});const r=await s.req({action:'send',message:'Oi',requestId:crypto.randomUUID()});
 assert.equal(r.status,200);assert.deepEqual(s.calls.map(c=>c.p_action),['send','assistant','list']);assert.equal(s.calls[1].p_payload.handoff,true);assert.match(s.calls[1].p_body,/mensagem foi salva/);assert.ok(!JSON.stringify(await r.json()).includes('secret'));
});
test('knowledge reply carries publication version to database; review payload rejects privilege injection',async()=>{
 const s=setup({authenticate:async()=>'staff',intent:async()=>({kind:'knowledge',ids:['k1']})});await s.req({action:'send',message:'Retirada',requestId:crypto.randomUUID()});
 assert.deepEqual(s.calls[1].p_payload,{knowledge:[{id:'k1',updatedAt:facts.knowledge[0].updatedAt}]});
 await s.req({action:'save_knowledge',message:'Texto',payload:{title:'Política',visibility:'public',status:'published',reviewed_by:'spoof'}} ,{authorization:'Bearer valid'});
 assert.deepEqual(s.calls.at(-1).p_payload,{title:'Política',visibility:'public'});
});
test('input bounds, CORS, disabled feature and rate limit all fail before provider',async()=>{
 let s=setup();assert.equal((await s.req({action:'list'},{origin:'https://evil.invalid'})).status,403);
 assert.equal((await s.req({action:'send',message:'a'.repeat(2001),requestId:crypto.randomUUID()})).status,400);
 assert.equal((await s.req({action:'list',junk:'a'.repeat(25000)})).status,413);
 s=setup({enabled:false});assert.equal((await s.req({action:'list'})).status,503);
 s=setup({rateLimit:async()=>{throw Error('limited')}});assert.equal((await s.req({action:'send',message:'Oi',requestId:crypto.randomUUID()})).status,400);assert.equal(s.calls.length,0);
});
test('model cannot provide prose, unknown facts, extra calls or arbitrary commercial values',()=>{
 for(const response of [{steps:[{type:'model_output',text:'Preço R$ 1'}]},{steps:[{type:'function_call',name:'create_order',arguments:{}}]},{steps:[{type:'function_call',name:'route_support',arguments:{kind:'knowledge',ids:['private']}}]}])assert.throws(()=>parseSupportIntent(response,facts));
 const intent=parseSupportIntent({steps:[{type:'function_call',name:'route_support',arguments:JSON.stringify({kind:'catalog',ids:['p1'],price:1})}]},facts);
 assert.match(renderSupportAnswer(intent,facts),/10,00/);assert.match(renderSupportAnswer({kind:'order'},facts),/link privado/);
});
test('private links and credentials accidentally pasted are masked before the provider',()=>{
 const token='b'.repeat(43);const masked=maskSupportContext(`Meu link https://www.vendeweb.com.br/conversa/pedido#${token} e token ${token} contato teste@example.com 27 99999-1234`);
 assert.ok(!masked.includes(token));assert.ok(!masked.includes('teste@example.com'));assert.ok(!masked.includes('99999'));assert.match(masked,/omitido/);
});
test('order token is hashed separately and never sent to the model',async()=>{
 const s=setup();const token='b'.repeat(43);assert.equal((await s.req({action:'order_status',orderToken:token})).status,200);assert.equal(s.intents,0);assert.match(s.calls[0].p_payload.orderHash,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(s.calls).includes(token));
});
test('standard purchase and order help works without Gemini or a knowledge lookup', async () => {
 const s=setup({facts:async()=>{throw Error('unexpected lookup')}});
 for(const [message,expected] of [
  ['Como faço para comprar ou contratar?', /Escolher produtos/],
  ['Como acompanho um pedido?', /link privado/],
 ]){
  const response=await s.req({action:'send',message,requestId:crypto.randomUUID()});
  assert.equal(response.status,200);
  assert.match(s.calls.at(-2).p_body,expected);
 }
 assert.equal(s.intents,0);
});

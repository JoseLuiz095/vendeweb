import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {maskSupportContext,parseSupportIntent} from '../supabase/functions/food-customer-support/grounding.ts';
const source=readFileSync('supabase/functions/food-customer-support/index.ts','utf8').replace(/^import .*;\r?\n/gm,'');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
const store='11111111-1111-4111-8111-111111111111';
async function adapter({snapshot={found:true,status:'online',store:{id:store},products:[{active:true,id:'p1',name:'Produto',price:15,promotional_price:10},{active:false,id:'p2',name:'Inativo',price:5}]},user={id:'user',is_anonymous:false},aal={currentLevel:'aal1',nextLevel:'aal1'},providerStatus=200}={}){
 let handler,deps,sent,queries=[],keys=[];
 const chain=(table)=>{queries.push({table,filters:[]});const entry=queries.at(-1);const q={select:()=>q,eq:(...v)=>{entry.filters.push(v);return q},order:()=>q,maybeSingle:async()=>({data:{slug:'loja'},error:null}),limit:async()=>({data:[{id:'k1',title:'Retirada',body:'Texto revisado',updated_at:'2026-12-02T12:00:00Z'}],error:null})};return q};
 const client={auth:{getUser:async()=>({data:{user},error:null}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:aal,error:null})}},from:chain,rpc:async(name,params)=>{if(name==='food_modules_rate_limit'){keys.push(params.p_key);return {error:null}}return {data:snapshot,error:null}}};
 const Deno={env:{get:k=>({SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'server-secret',GEMINI_API_KEY:'provider-secret',CUSTOMER_SUPPORT_ENABLED:'true'})[k]},serve:f=>handler=f};
 const fetch=async(url,options)=>{sent={url,options,body:JSON.parse(options.body)};return new Response(JSON.stringify({steps:[{type:'function_call',name:'route_support',arguments:{kind:'catalog',ids:['p1']}}]}),{status:providerStatus})};
 new Function('Deno','createClient','createSupportHandler','maskSupportContext','parseSupportIntent','fetch',compiled)(Deno,()=>client,d=>{deps=d;return()=>new Response('{}')},maskSupportContext,parseSupportIntent,fetch);
 await handler(new Request('https://support.invalid'));
 return {deps,queries,keys,get sent(){return sent}};
}
test('adapter refuses anonymous users and required MFA not satisfied',async()=>{
 const anonymous=await adapter({user:{id:'user',is_anonymous:true}});assert.equal(await anonymous.deps.authenticate('token'),null);
 const pending=await adapter({aal:{currentLevel:'aal1',nextLevel:'aal2'}});assert.equal(await pending.deps.authenticate('token'),null);
 const authorized=await adapter({aal:{currentLevel:'aal2',nextLevel:'aal2'}});assert.equal(await authorized.deps.authenticate('token'),'user');
});
test('adapter reads public snapshot, published public knowledge and rejects other store projections',async()=>{
 const a=await adapter();const facts=await a.deps.facts(store);assert.deepEqual(facts.products,[{id:'p1',name:'Produto',price:10}]);
 const query=a.queries.find(q=>q.table==='food_support_knowledge');assert.deepEqual(query.filters,[['store_id',store],['visibility','public'],['status','published']]);
 const other=await adapter({snapshot:{found:true,status:'online',store:{id:'other'},products:[]}});await assert.rejects(other.deps.facts(store));
});
test('adapter bounds context and never sends credential, knowledge body or prices to Gemini',async()=>{
 const a=await adapter(),facts=await a.deps.facts(store);const token='z'.repeat(43);
 const intent=await a.deps.intent(`Quero ${token}`,{summary:'s'.repeat(3000),messages:Array.from({length:20},()=>({sender:'customer',body:'b'.repeat(500)}))},facts);
 assert.equal(intent.kind,'catalog');const data=JSON.parse(a.sent.body.input);assert.equal(data.recent.length,6);assert.ok(data.context.length<=1200);assert.ok(data.recent.every(m=>m.text.length<=300));assert.ok(!a.sent.body.input.includes(token));assert.ok(!a.sent.body.input.includes('Texto revisado'));assert.equal(data.catalog[0].price,undefined);
 assert.equal(a.sent.body.store,false);assert.equal(a.sent.body.generation_config.max_output_tokens,300);assert.equal(a.sent.body.model,'gemini-3.5-flash-lite');assert.equal(a.sent.options.headers['x-goog-api-key'],'provider-secret');
});
test('adapter fails on provider quota and scopes polling limits per authenticated identity',async()=>{
 const a=await adapter({providerStatus:429});await assert.rejects(a.deps.intent('Oi',{summary:'',messages:[]},{products:[],knowledge:[]}));
 await a.deps.rateLimit(new Request('https://support.invalid'),store,'list','identity-1');await a.deps.rateLimit(new Request('https://support.invalid'),store,'list','identity-2');assert.notEqual(a.keys[0],a.keys[1]);
});

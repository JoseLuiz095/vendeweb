import {conversationTokenDigest} from '../_shared/orderConversationToken.ts';
import {renderSupportAnswer,supportQuickIntent,type SupportFacts,type SupportIntent} from './grounding.ts';
type Thread={id:string;state:string;revision:number;respond?:boolean;messages:Array<{sender:string;body:string}>;summary:string};
type RpcInput={p_store:string;p_action:string;p_token_hash?:string;p_actor?:string;p_session?:string;p_body?:string;p_request?:string;p_revision?:number;p_payload?:Record<string,unknown>};
type Deps={enabled:boolean;allowedOrigins:Set<string>;authenticate:(jwt:string)=>Promise<string|null>;
 rateLimit:(req:Request,store:string,action:string,identity:string)=>Promise<void>;
 rpc:(input:RpcInput)=>Promise<unknown>;facts:(store:string)=>Promise<SupportFacts>;
 intent:(message:string,thread:Thread,facts:SupportFacts)=>Promise<SupportIntent>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const staff=new Set(['inbox','staff_list','staff_send','take','resume','close','knowledge','save_knowledge','publish_knowledge']);
const customer=new Set(['start','list','send','human','order_status']);
export function createSupportHandler(deps:Deps){return async(req:Request):Promise<Response>=>{
 const origin=req.headers.get('origin')||'';
 const headers={'Content-Type':'application/json','Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','Vary':'Origin','Access-Control-Allow-Origin':deps.allowedOrigins.has(origin)?origin:'null','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'};
 const reply=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers});
 if(origin&&!deps.allowedOrigins.has(origin))return reply(403,{error:'Origem não autorizada.'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{error:'Método não permitido.'});
 if(!deps.enabled)return reply(503,{error:'Atendimento por chat indisponível. Use os contatos da loja.'});
 try{
  const reader=req.body?.getReader();let size=0,raw='';const decoder=new TextDecoder();
  if(reader)for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>24000){await reader.cancel();return reply(413,{error:'Mensagem muito grande.'});}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
  const body=JSON.parse(raw);
  if(!body||typeof body!=='object'||Array.isArray(body)||!uuid.test(body.storeId||'')||!staff.has(body.action)&&!customer.has(body.action))return reply(400,{error:'Solicitação inválida.'});
  const action=body.action as string;
  const input:RpcInput={p_store:body.storeId,p_action:action};
  if(staff.has(action)){
   const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];const actor=jwt?await deps.authenticate(jwt):null;
   if(!actor)return reply(401,{error:'Entre novamente na conta da loja.'});input.p_actor=actor;
  }else input.p_token_hash=await conversationTokenDigest(body.token);
  if(action==='order_status'&&body.orderToken!==undefined)input.p_payload={orderHash:await conversationTokenDigest(body.orderToken)};
  if(body.sessionId!==undefined){if(!uuid.test(body.sessionId))return reply(400,{error:'Conversa inválida.'});input.p_session=body.sessionId;}
  if(['staff_list','staff_send','take','resume','close','publish_knowledge'].includes(action)&&!input.p_session)return reply(400,{error:'Escolha uma conversa ou orientação.'});
  if(['send','staff_send','save_knowledge'].includes(action)){
   if(typeof body.message!=='string'||!body.message.trim()||body.message.length>(action==='save_knowledge'?4000:2000))return reply(400,{error:'Confira o tamanho da mensagem.'});input.p_body=body.message;
   if(action!=='save_knowledge'){if(!uuid.test(body.requestId||''))return reply(400,{error:'Identificação de envio inválida.'});input.p_request=body.requestId;}
  }
  if(action==='save_knowledge'||action==='publish_knowledge'){
   if(!body.payload||typeof body.payload!=='object'||Array.isArray(body.payload))return reply(400,{error:'Confira a orientação.'});
   input.p_payload=action==='save_knowledge'?{title:body.payload.title,visibility:body.payload.visibility}:{updatedAt:body.payload.updatedAt};
  }
  await deps.rateLimit(req,input.p_store,action,input.p_actor||input.p_token_hash!);
  let thread=await deps.rpc(input) as Thread;
  if(action==='send'&&thread.respond){
   try{
    const shortcut=supportQuickIntent(input.p_body!);
    const facts=shortcut?{products:[],knowledge:[]}:await deps.facts(input.p_store);
    const intent=shortcut??await deps.intent(input.p_body!,thread,facts);
    if(intent.kind==='human'){
     await deps.rpc({...input,p_action:'human',p_revision:thread.revision});
     thread=await deps.rpc({...input,p_action:'list'}) as Thread;
    }
    else {
     const knowledge=intent.kind==='knowledge'?facts.knowledge.filter(k=>intent.ids?.includes(k.id)).slice(0,2).map(k=>({id:k.id,updatedAt:k.updatedAt})):[];
     await deps.rpc({p_store:input.p_store,p_action:'assistant',p_session:thread.id,p_request:input.p_request,p_revision:thread.revision,p_body:renderSupportAnswer(intent,facts),...(knowledge.length?{p_payload:{knowledge}}:{})});
     thread=await deps.rpc({...input,p_action:'list'}) as Thread;
    }
   }catch{
    // If takeover occurred during the provider call, the DB rejects this stale reply.
    await deps.rpc({p_store:input.p_store,p_action:'assistant',p_session:thread.id,p_request:input.p_request,p_revision:thread.revision,p_body:'A consulta automática não está disponível agora. Sua mensagem foi salva. Você pode continuar pelo catálogo; vou solicitar atendimento humano à loja.',p_payload:{handoff:true}});
    thread=await deps.rpc({...input,p_action:'list'}) as Thread;
   }
  }
  return reply(200,thread);
 }catch{return reply(400,{error:'Não foi possível confirmar a operação. Tente novamente mantendo a mesma mensagem. Se a sessão expirou, inicie uma nova conversa pela loja.'});}
};}

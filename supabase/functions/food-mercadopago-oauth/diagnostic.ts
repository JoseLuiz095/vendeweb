import {beginTestOAuth,buildTestTokenExchange,hashTestOAuthState,openTestSecret,sealTestSecret} from '../_shared/mercadoPagoOAuthTest.ts';
import {DUOFORMA_PILOT_STORE} from '../_shared/mpTestWebhookAdapter.ts';
const SELLER='3835760583';
const ORDER='ORDTST01M8BYCYVXZ26HMZVM24B0C8ZD';
/** Read an existing test order only. No endpoint supplied by a client is used. */
export async function readDiagnosticOrder(token:string,applicationId:string,transport:typeof fetch){
 const unavailable={result:'unavailable',status:'unknown',category:'other'};
 if(!/^\d{1,32}$/.test(applicationId)||!token||token.length>8192||/[\r\n]/.test(token))return unavailable;
 try{
  const response=await transport(`https://api.mercadopago.com/v1/orders/${ORDER}`,{method:'GET',redirect:'error',headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)return {result:'provider_rejected',status:'unknown',category:response.status===401?'invalid_credentials':'other'};
  const reader=response.body?.getReader();if(!reader)return unavailable;
  let text='',size=0;const decoder=new TextDecoder();
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();return unavailable;}text+=decoder.decode(value,{stream:true});}
  const o=JSON.parse(text+decoder.decode()),p=o?.transactions?.payments;
  if(o?.id!==ORDER||String(o.user_id)!==SELLER||o.country_code!=='BRA'||String(o.integration_data?.application_id)!==applicationId||o.total_amount!=='50.00'||!Array.isArray(p)||p.length!==1||p[0]?.amount!=='50.00'||p[0]?.payment_method?.id!=='pix'||p[0]?.payment_method?.type!=='bank_transfer'||(o.currency!==undefined&&o.currency!=='BRL')||(o.currency_id!==undefined&&o.currency_id!=='BRL'))return unavailable;
  return {result:'provider_order',status:['created','processing','action_required','processed','failed','canceled','expired'].includes(o.status)?o.status:'unknown',category:'other'};
 }catch{return unavailable;}
}
type Deps={clientId:string;clientSecret:string;redirectUri:string;key:Uint8Array;now:()=>number;
 authorize:(actor:string,store:string)=>Promise<boolean>;
 save:(data:{store:string;actor:string;hash:string;sealed:string;expiresAt:number})=>Promise<boolean>;
 consume:(data:{store:string;actor:string;hash:string})=>Promise<string|null>;
 exchange:(url:string,body:Record<string,unknown>)=>Promise<unknown>;
 verify:(token:string,seller:string)=>Promise<boolean>;
 compare:(token:string,seller:string,stateHash:string,store:string,actor:string)=>Promise<unknown>;
};
/** This experiment never reads or changes the ordinary OAuth slot. */
export async function startDiagnostic(deps:Deps,store:string,actor:string){
 if(store!==DUOFORMA_PILOT_STORE||!await deps.authorize(actor,store))throw Error('not_available');
 const next=await beginTestOAuth({clientId:deps.clientId,redirectUri:deps.redirectUri,storeId:store,actorId:actor,now:deps.now()});
 const sealed=await sealTestSecret(deps.key,store,'oauth-verifier',next.verifier);
 if(!await deps.save({store,actor,hash:next.stateHash,sealed,expiresAt:next.expiresAt}))throw Error('not_available');
 const url=new URL(next.authorizationUrl);url.searchParams.set('state',`D_${url.searchParams.get('state')}`);
 return {authorizationUrl:url.toString()};
}
export async function completeDiagnostic(deps:Deps,store:string,actor:string,state:string,code:string){
 if(store!==DUOFORMA_PILOT_STORE||!await deps.authorize(actor,store)||!/^D_[A-Za-z0-9_-]{43}$/.test(state)||!code||code.length>2048)throw Error('not_available');
 const hash=await hashTestOAuthState(state.slice(2));
 const sealed=await deps.consume({store,actor,hash});if(!sealed)throw Error('not_available');
 const verifier=await openTestSecret(deps.key,store,'oauth-verifier',sealed);
 const request=buildTestTokenExchange({clientId:deps.clientId,clientSecret:deps.clientSecret,redirectUri:deps.redirectUri,code,verifier});
 const result=await deps.exchange(request.url,request.body);
 if(!result||typeof result!=='object'||Array.isArray(result))throw Error('not_available');
 const candidate=result as Record<string,unknown>;
 if(String(candidate.user_id)!==SELLER||typeof candidate.access_token!=='string'||!candidate.access_token||candidate.access_token.length>8192||!await deps.verify(candidate.access_token,SELLER)||!await deps.authorize(actor,store))throw Error('not_available');
 const comparison=await deps.compare(candidate.access_token,SELLER,hash,store,actor);
 if(!comparison||typeof comparison!=='object'||Array.isArray(comparison))throw Error('not_available');
 const record=comparison as Record<string,unknown>;
 const clean=(value:unknown)=>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('not_available');const v=value as Record<string,unknown>;if(!['provider_order','provider_rejected','unavailable'].includes(String(v.result))||!['created','processing','action_required','processed','failed','canceled','expired','unknown'].includes(String(v.status))||!['invalid_users_involved','invalid_credentials','other'].includes(String(v.category)))throw Error('not_available');return {result:String(v.result),status:String(v.status),category:String(v.category)};};
 const safe={direct:clean(record.direct),oauth:clean(record.oauth)};
 if(!await deps.authorize(actor,store))throw Error('not_available');
 return {environment:'test',sellerVerified:true,comparison:safe};
}

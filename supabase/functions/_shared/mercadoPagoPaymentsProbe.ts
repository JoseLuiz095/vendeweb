import {testBuyerEmail} from './mercadoPagoTestBuyer.ts';
import type {SandboxConnection,PixSnapshot,ProviderTransport} from './mercadoPagoOrdersSandbox.ts';

/** An independent test-only Payments API experiment. Never binds a commercial
 * order, emits a payable QR, or applies a balance. The caller verifies the
 * authenticated operator and Brazilian test seller before invoking this helper. */
export async function probePaymentsPix(connection:SandboxConnection,snapshot:PixSnapshot,transport:ProviderTransport,verify:(token:string,seller:string)=>Promise<boolean>){
 const {sellerId,accessToken}=connection, email=testBuyerEmail(snapshot.payerEmail);
 if(connection.mode!=='test'||connection.provenance!=='oauth_test_token'||!email||snapshot.total!=='50.00'||!/^\d{1,32}$/.test(sellerId)||!accessToken||accessToken.length>8192||/[\r\n]/.test(accessToken)||!/^[0-9a-f-]{36}$/i.test(snapshot.idempotencyKey))throw Error('test_unavailable');
 if(!await verify(accessToken,sellerId))throw Error('test_unavailable');
 const reference='payments_probe_'+snapshot.idempotencyKey;
 const headers={Authorization:'Bearer '+accessToken,Accept:'application/json','Content-Type':'application/json','X-Idempotency-Key':reference};
 const base='https://api.mercadopago.com/v1/payments';
 const read=async(response:Response)=>{
  const raw=await response.text();if(raw.length>262144)throw Error('test_unavailable');
  try{return JSON.parse(raw) as Record<string,unknown>;}catch{throw Error('test_unavailable');}
 };
 const response=await transport(base,{method:'POST',headers,body:JSON.stringify({transaction_amount:50,payment_method_id:'pix',description:'VendeWeb teste isolado',external_reference:reference,payer:{email}})});
 const body=await read(response);
 if(!response.ok&&response.status!==402){
  const codes=JSON.stringify(body);
  // Never log provider messages, descriptions, payer data or raw bodies.
  const known=['bad_request','invalid_request','invalid_users_involved','invalid_credentials','invalid_token','invalid_payment_method','invalid_payment_method_id','invalid_payer','invalid_idempotency_key','forbidden','unauthorized','invalid_parameters','validation_error'];
  const safeCode=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=99999?String(v):typeof v==='string'&&(/^\d{1,5}$/.test(v)||known.includes(v))?v:null;
  const cause=Array.isArray(body.cause)?body.cause.slice(0,8):[];
  const providerCodes=[...new Set([safeCode(body.error),...cause.map(c=>c&&typeof c==='object'?safeCode(c.code):null)].filter((c):c is string=>c!==null))];
  const normalized=codes.toLowerCase();
  const category=providerCodes.includes('2034')||normalized.includes('invalid_users_involved')||normalized.includes('invalid users involved')?'invalid_users_involved':normalized.includes('invalid_credentials')?'invalid_credentials':'other';
  const fields=['payer.identification','payer.email','payer.id','payment_method_id','transaction_amount','x-idempotency-key','collector_id','application_fee','payer.first_name','payer.last_name'].filter(field=>new RegExp('(?:^|[^a-z0-9_.-])'+field.replaceAll('.','\\.')+'(?:$|[^a-z0-9_.-])','i').test(codes));
  console.info('mp_payments_probe_rejected',JSON.stringify({httpStatus:response.status,category,providerCodes,fields}));
  return {result:'provider_rejected',httpStatus:response.status,category,providerCodes,fields};
 }
 const id=String(body.id??'');
 if(!/^\d{1,32}$/.test(id)||body.live_mode!==false||String(body.collector_id)!==sellerId||body.external_reference!==reference||body.payment_method_id!=='pix'||body.currency_id!=='BRL'||body.transaction_amount!==50)throw Error('test_unavailable');
 const checked=await transport(base+'/'+id,{method:'GET',headers:{Authorization:headers.Authorization,Accept:'application/json'}});
 if(!checked.ok)throw Error('test_unavailable');
 const current=await read(checked);
 if(String(current.id)!==id||current.live_mode!==false||String(current.collector_id)!==sellerId||current.external_reference!==reference||current.payment_method_id!=='pix'||current.currency_id!=='BRL'||current.transaction_amount!==50)throw Error('test_unavailable');
 const status=['approved','pending','in_process','rejected','cancelled','refunded','charged_back','authorized'].includes(String(current.status))?String(current.status):'unknown';
 return {result:'provider_payment',id,status,category:'other'};
}

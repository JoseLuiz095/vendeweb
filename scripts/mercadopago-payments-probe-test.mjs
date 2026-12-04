import {test} from 'node:test';
import assert from 'node:assert/strict';
import {probePaymentsPix} from '../supabase/functions/_shared/mercadoPagoPaymentsProbe.ts';
const connection={mode:'test',provenance:'oauth_test_token',sellerId:'123',accessToken:'synthetic'};
const snapshot={total:'50.00',payerEmail:'test_user123@testuser.com',idempotencyKey:'c53c79c6-0453-48bb-85e9-024c5bb26463',externalReference:'isolated1'};
const ref='payments_probe_'+snapshot.idempotencyKey;
const payment={id:123456,collector_id:123,live_mode:false,external_reference:ref,payment_method_id:'pix',currency_id:'BRL',transaction_amount:50,status:'approved',point_of_interaction:{transaction_data:{qr_code:'secret'}}};
test('same test seller and buyer, independent durable idempotency and verified GET',async()=>{
 let calls=0;
 const transport=async(url,init)=>{calls++;assert.equal(url,'https://api.mercadopago.com/v1/payments'+(calls===2?'/123456':''));if(calls===1){assert.equal(init.headers['X-Idempotency-Key'],ref);assert.deepEqual(JSON.parse(init.body).payer,{email:snapshot.payerEmail});}return Response.json(payment);};
 assert.deepEqual(await probePaymentsPix(connection,snapshot,transport,async()=>true),{result:'provider_payment',id:'123456',status:'approved',category:'other'});assert.equal(calls,2);
});
test('reject real or unverified participants before POST',async()=>{
 for(const [c,s,verified] of [[{...connection,mode:'production'},snapshot,true],[connection,{...snapshot,payerEmail:'real@example.com'},true],[connection,snapshot,false]]) await assert.rejects(probePaymentsPix(c,s,async()=>{assert.fail('network called')},async()=>verified));
});
test('reject mismatched response and never expose QR or private response',async()=>{
 for(const patch of [{live_mode:true},{live_mode:undefined},{collector_id:456},{transaction_amount:51},{currency_id:'USD'},{external_reference:'other'}]){
  await assert.rejects(probePaymentsPix(connection,snapshot,async()=>Response.json({...payment,...patch}),async()=>true));
  let n=0;await assert.rejects(probePaymentsPix(connection,snapshot,async()=>Response.json(++n===1?payment:{...payment,...patch}),async()=>true));
 }
});
test('provider rejection returns only safe bounded information',async()=>{
 assert.deepEqual(await probePaymentsPix(connection,snapshot,async()=>Response.json({message:'invalid_users_involved',token:'secret'},{status:400}),async()=>true),{result:'provider_rejected',httpStatus:400,category:'invalid_users_involved',providerCodes:[],fields:[]});
});

test('returns numeric cause codes and known fields without exposing private values',async()=>{
 const r=await probePaymentsPix(connection,snapshot,async()=>Response.json({error:'bad_request',message:'private@example.invalid',cause:[{code:4006,description:'payer.identification private document 12345678901'},{code:'secret_token'}]},{status:400}),async()=>true);
 assert.deepEqual(r,{result:'provider_rejected',httpStatus:400,category:'other',providerCodes:['bad_request','4006'],fields:['payer.identification']});
});

test('Mercado Pago 2034 is classified as incompatible participants, including numeric and string cause codes',async()=>{
 for(const code of [2034,'2034']){
  const r=await probePaymentsPix(connection,snapshot,async()=>Response.json({error:'bad_request',cause:[{code,description:'redacted'}]},{status:400}),async()=>true);
  assert.deepEqual(r,{result:'provider_rejected',httpStatus:400,category:'invalid_users_involved',providerCodes:['bad_request','2034'],fields:[]});
 }
});

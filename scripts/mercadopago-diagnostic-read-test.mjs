import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readDiagnosticOrder} from '../supabase/functions/food-mercadopago-oauth/diagnostic.ts';
const order={id:'ORDTST01M8BYCYVXZ26HMZVM24B0C8ZD',user_id:'3835760583',country_code:'BRA',integration_data:{application_id:'123'},total_amount:'50.00',status:'processed',transactions:{payments:[{amount:'50.00',payment_method:{id:'pix',type:'bank_transfer'}}]}};
test('consulta apenas a order fixa sem enviar pagamentos nem expor token',async()=>{
 const out=await readDiagnosticOrder('secret','123',async(url,init)=>{assert.equal(url,`https://api.mercadopago.com/v1/orders/${order.id}`);assert.equal(init.method,'GET');assert.equal(init.body,undefined);assert.equal(init.redirect,'error');return Response.json(order)});
 assert.deepEqual(out,{result:'provider_order',status:'processed',category:'other'});assert(!JSON.stringify(out).includes('secret'));
});
test('dados divergentes ou sem aplicação mantêm consulta inconclusiva',async()=>{
 for(const patch of [{id:'OTHER'},{user_id:'3840680792'},{country_code:'ARG'},{integration_data:undefined},{integration_data:{application_id:'456'}},{total_amount:'49.00'},{currency:'USD'},{transactions:{payments:[]}}]){
  const out=await readDiagnosticOrder('secret','123',async()=>Response.json({...order,...patch}));assert.equal(out.result,'unavailable');
 }
});
test('falha de rede e autenticação não produzem confirmação ou nova chamada',async()=>{
 for(const transport of [async()=>{throw Error('secret')},async()=>new Response('',{status:401})]){
  const out=await readDiagnosticOrder('secret','123',transport);assert.notEqual(out.result,'provider_order');assert(!JSON.stringify(out).includes('secret'));
 }
});

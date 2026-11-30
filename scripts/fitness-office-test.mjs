import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const code=ts.transpileModule(readFileSync(new URL('../src/fitness/officeModel.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {fitnessCash,officeArea,isFitnessOffice,accessLabel}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('new office is Fitness-specific and cannot cross limited or professional access',()=>{
 const business={profile:{primary_segment:'fitness'}};
 for(const role of ['owner','admin','manager'])assert.equal(isFitnessOffice(business,role),true);
 for(const role of ['training','nutrition','student',undefined])assert.equal(isFitnessOffice(business,role),false);
 for(const segment of ['food','printing3d','nutrition','personal','rentals','retail','florist'])assert.equal(isFitnessOffice({profile:{primary_segment:segment}},'owner'),false);
 assert.equal(isFitnessOffice(business,'owner',true),false);
});
test('products and legacy detailed tools retain their original routes',()=>{
 assert.equal(officeArea('/admin/pedidos','',''),'contracts');
 assert.equal(officeArea('/admin/pedidos','?workspace=products',''),null);
 assert.equal(officeArea('/admin/financeiro','?workspace=products',''),null);
 assert.equal(officeArea('/admin/operacao','?tab=clients&legacy=1',''),null);
 assert.equal(officeArea('/admin/operacao','?tab=services',''),null);
 assert.equal(officeArea('/admin/fitness','','#treinos'),'training');
 assert.equal(officeArea('/admin/fitness/alimentacao','',''),'nutrition');
 assert.equal(officeArea('/admin/fitness/unknown','',''),null);
});
test('cash aggregates receipts by unique origin, excludes refunds, and distinguishes pending from realized',()=>{
 const orders=[{id:'a',state:'paid',price_cents:10000},{id:'a',state:'paid',price_cents:10000},{id:'b',state:'pending',price_cents:3000},{id:'c',state:'refunded',price_cents:9000},{id:'d',state:'cancelled',price_cents:9000}];
 const ledger=[{id:'a',direction:'income',status:'paid',amount:40},{id:'a',direction:'income',status:'paid',amount:40},{id:'p',direction:'income',status:'pending',amount:20},{id:'e',direction:'expense',status:'paid',amount:15},{id:'f',direction:'expense',status:'pending',amount:30},{id:'c',direction:'income',status:'cancelled',amount:80}];
 assert.deepEqual(fitnessCash(orders,ledger),{received:140,pending:50,expenses:15,result:125});
 assert.deepEqual(fitnessCash([],[]),{received:0,pending:0,expenses:0,result:0});
});
test('payment cannot pretend to be fulfillment or overall student access',()=>{
 assert.equal(accessLabel({state:'pending'}),'Aguardando pagamento');
 assert.equal(accessLabel({state:'paid',fulfillment_state:'review_pending'}),'Direito contratado · entrega pendente');
 assert.equal(accessLabel({state:'refunded',fulfillment_state:'delivered'}),'Sem direito por esta compra');
});

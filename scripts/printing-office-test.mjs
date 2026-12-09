import {test} from 'node:test';
import assert from 'node:assert/strict';
import {officeFinance,orderLane,plannedJobMargin,printingSections} from '../src/printing/officeModel.ts';
test('caixa separa realizado, pendente e cancelado sem somar receita de pedido duas vezes',()=>{
 const entry=(id,direction,status,amount,occurredOn='2026-11-29')=>({id,direction,status,amount,occurredOn});
 const result=officeFinance([entry('sale','income','paid',150),entry('cost','expense','paid',40),entry('receivable','income','pending',80),entry('payable','expense','pending',20),entry('cancel','income','cancelled',999),entry('otherMonth','income','paid',600,'2026-10-01')],'2026-11');
 assert.equal(result.result,110);assert.equal(result.income,150);assert.equal(result.pendingIncome,80);assert.equal(result.pendingExpense,20);assert.equal(result.entries.length,4);
});
test('retirados, entregues e cancelados saem da operação sem mudar recebimento',()=>{
 for(const status of ['picked_up','delivered','cancelled'])assert.equal(orderLane({status,paymentStatus:'pending'}),'history');
 assert.equal(orderLane({status:'ready',paymentStatus:'pending'}),'delivery');
 assert.equal(orderLane({status:'preparing',paymentStatus:'paid'}),'production');
 assert.equal(orderLane({status:'confirmed'}),'new');
});
test('estimativa de lotes exclui uso próprio e nova tentativa da receita',()=>{
 const j=(id,extra={})=>({id,classification:'custom',quantity:3,agreed_total_cents:9000,quote_snapshot:{base_cents:1000},...extra});
 const result=plannedJobMargin([j('a'),j('private',{classification:'private'}),j('retry',{retry_of:'a'}),j('unknown',{quote_snapshot:null})]);
 assert.deepEqual(result,{count:1,revenue:9000,cost:3000});
});
test('áreas operacionais possuem destinos distintos e compatíveis com as rotas existentes',()=>{
 assert.equal(new Set(Object.values(printingSections).map(s=>s.path)).size,9);
 assert.equal(printingSections.orders.path,'/admin/pedidos');
 assert.equal(printingSections.finance.path,'/admin/financeiro');
 assert.equal(printingSections.partnership.path,'/admin/impressao-3d/sociedade');
});

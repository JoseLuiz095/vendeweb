import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCreditInstallments } from '../src/utils/commercialCredit.ts';
import { searchCommercialCustomers } from '../src/utils/commercialCustomerSearch.ts';
import { getCommercialPendingActions } from '../src/utils/commercialPendingActions.ts';

test('parcelamento conserva cada centavo e vencimento no último dia de meses menores', () => {
  const items = buildCreditInstallments(100, 10.01, 3, '2027-01-31');
  assert.deepEqual(items.map(i => i.dueDate), ['2027-01-31','2027-02-28','2027-03-31']);
  assert.deepEqual(items.map(i => i.amount), [30,30,29.99]);
  assert.equal(items.reduce((sum, i) => sum + Math.round(i.amount*100), 0), 8999);
});
test('parcelamento rejeita saldo zero e parcelas inferiores a centavo', () => {
  for (const args of [[10,10,1,'2026-12-16'],[0.01,0,2,'2026-12-16'],[10,0,1,'2026-02-30']]) assert.throws(() => buildCreditInstallments(...args));
});
test('busca por nome sem acento e WhatsApp sem DDI preserva identidades distintas', () => {
  const records = [
    {name:'João Silva',phone:'+55 27 99999-1234',doc:'1111'},
    {name:'João Silva',phone:'27999991234',doc:'2222'},
    {name:'João Silva',phone:'27999991234',doc:'1111'},
    {name:'Maria Silva',phone:'27999990000'}
  ];
  assert.equal(searchCommercialCustomers(records,'joao').length,2);
  assert.equal(searchCommercialCustomers(records,'9999-1234').length,2);
  assert.equal(searchCommercialCustomers(records,'1').length,0);
  assert.equal(searchCommercialCustomers(records,'Maria')[0].name,'Maria Silva');
});
test('fila comercial não conta parcelas pagas, futuras ou O.S. entregues', () => {
  const actions = getCommercialPendingActions({
    creditAccounts: [{installments:[{status:'pending',dueDate:'2026-12-16',amount:10},{status:'paid',dueDate:'2026-12-15',amount:10},{status:'pending',dueDate:'2026-12-17',amount:10}]}],
    serviceOrders: [{status:'ready'},{status:'delivered'}],
    quotes: [{status:'open'},{status:'converted'}]
  }, '2026-12-16');
  assert.deepEqual(actions.map(a => a.count),[1,1,1]);
});

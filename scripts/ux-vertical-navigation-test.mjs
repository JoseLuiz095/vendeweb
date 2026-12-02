import test from 'node:test';
import assert from 'node:assert/strict';
import {localReturnPath} from '../src/modules/navigation.ts';
import {moduleStateLabel,urgencyLabel,moduleOrderNextStep} from '../src/modules/presentation.ts';

const paths=['/admin/fitness/pessoas'],queries=['person','busca','pagina'];
test('retorno da edição preserva pessoa e busca apenas na rota autorizada',()=>{
  assert.equal(localReturnPath('/admin/fitness/pessoas?person=abc&busca=Ana%20Silva&pagina=2',paths,queries),'/admin/fitness/pessoas?person=abc&busca=Ana%20Silva&pagina=2');
  assert.equal(localReturnPath('/admin/fitness/pessoas?person=abc&token=segredo&returnTo=https://example.org#fim',paths,queries),'/admin/fitness/pessoas?person=abc');
});
test('retorno rejeita destinos externos, relativos, barras invertidas e outra área administrativa',()=>{
  for(const value of ['https://evil.example/admin/fitness/pessoas','//evil.example/admin/fitness/pessoas','/\\evil.example/admin/fitness/pessoas','admin/fitness/pessoas','/admin-master','/admin/fitness/agenda','/admin/fitness/pessoas/../agenda','/admin/fitness/pessoas\n',null,{}]){
    assert.equal(localReturnPath(value,paths,queries),undefined,JSON.stringify(value));
  }
});
test('rótulos apresentam estados de aprovação e cobrança sem expor enums técnicos',()=>{
  assert.equal(moduleStateLabel('payment_pending'),'Aguardando conferência do pagamento');
  assert.equal(moduleStateLabel('approved'),'Aprovado');
  assert.equal(moduleStateLabel('rejected'),'Recusado');
  assert.equal(urgencyLabel('pending'),'Aguardando aceite');
  assert.equal(urgencyLabel('accepted'),'Aceita');
  assert.equal(moduleStateLabel('new_state_from_server'),'Situação em conferência');
});
test('próximo passo distingue revisão, conferência manual, expiração e cancelamento',()=>{
  assert.match(moduleOrderNextStep('draft'),/Revise os itens/);
  assert.match(moduleOrderNextStep('payment_pending'),/conferência manual/);
  assert.match(moduleOrderNextStep('expired'),/antes de pagar/);
  assert.match(moduleOrderNextStep('cancelled'),/reembolso/);
  assert.doesNotMatch(moduleOrderNextStep('payment_pending'),/confirmado automaticamente/i);
});

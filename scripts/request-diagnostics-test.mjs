import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requestFailureReporter, setDiagnosticStore, REQUEST_FAILURE_EVENT} from '../src/lib/requestDiagnostics.ts';

const storeA = '00000000-0000-4000-8000-000000000001';
const storeB = '00000000-0000-4000-8000-000000000002';
function harness(run) {
  const previous = globalThis.window;
  const events = [];
  const target = new EventTarget();
  target.location = {pathname:'/admin/produtos'};
  target.addEventListener(REQUEST_FAILURE_EVENT, event => events.push(event.detail));
  globalThis.window = target;
  try { run(events, target); } finally {globalThis.window = previous; setDiagnosticStore();}
}
test('captures original store/route and omits bodies, filters and raw server errors', () => harness((events, target) => {
  setDiagnosticStore(storeA);
  const report = requestFailureReporter('food_products?name=eq.private@example.invalid', 'POST', {description:'private message'});
  target.location.pathname = '/admin/pedidos'; setDiagnosticStore(storeB);
  report({status:400,code:'23505',message:'duplicate private@example.invalid',details:'secret',token:'Bearer secret'});
  assert.deepEqual(events, [{action:'admin_request_failed',storeId:storeA,route:'/admin/produtos',errorCode:'23505',errorMessage:'POST food_products · HTTP 400'}]);
}));
test('uses explicit store scope before current selection', () => harness(events => {
  setDiagnosticStore(storeB);
  requestFailureReporter(`food_products?store_id=eq.${storeA}`, 'GET')({status:403});
  requestFailureReporter('rpc/food_dashboard_metrics_v1', 'POST', {p_store_id:storeA})({status:401,code:'PGRST301'});
  assert.equal(events[0].storeId,storeA); assert.equal(events[1].storeId,storeA);
  assert.equal(events[1].errorCode,'PGRST301');
}));
test('public routes, other namespaces and telemetry failures do not emit events', () => harness((events, target) => {
  for (const path of ['rpc/food_log_platform_event_v1','products?name=secret','food_products/private']) requestFailureReporter(path,'GET')({status:500});
  target.location.pathname='/doce-lua'; requestFailureReporter('food_products','GET')({status:500});
  assert.deepEqual(events,[]);
}));
test('network errors and unavailable diagnostics preserve application behavior', () => harness(events => {
  requestFailureReporter('food_print_jobs','GET')(new TypeError('Failed to fetch secret-url'));
  assert.equal(events[0].errorCode,'NETWORK_ERROR');
  assert.doesNotThrow(()=>requestFailureReporter('food_print_jobs','GET')(null));
}));
test('invalid indicator response is distinct from a network error', () => harness(events => {
  requestFailureReporter('rpc/food_dashboard_metrics_v1','POST',{p_store_id:storeA})({code:'INVALID_RESPONSE',message:'private'});
  assert.equal(events[0].errorCode,'INVALID_RESPONSE');
  assert.equal(events[0].errorMessage,'POST rpc/food_dashboard_metrics_v1 · Resposta incompatível');
}));

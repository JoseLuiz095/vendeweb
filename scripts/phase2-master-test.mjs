import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compile = (filePath) =>
  ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;

const moduleUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;

const themeUrl = moduleUrl(compile('src/utils/storeVisualTheme.ts'));
const segmentUrl = moduleUrl(compile('src/segments/businessSegments.ts').replace('../utils/storeVisualTheme', themeUrl));
const billingStatusUrl = moduleUrl(compile('src/utils/billingStatus.ts'));
const healthUrl = moduleUrl(
  compile('src/utils/storeHealth.ts')
    .replace('../segments/businessSegments', segmentUrl)
    .replace('./billingStatus', billingStatusUrl),
);

const { assessStoreHealth, assessPlatformHealth } = await import(healthUrl);

const futureDate = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
const pastDate = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
const demoSoon = new Date(Date.now() + 2 * 86_400_000).toISOString();

const healthyStore = {
  id: 's1', name: 'Confeitaria Lua', slug: 'lua', city: 'Linhares', state: 'ES',
  active: true, accessStatus: 'online', businessSegment: 'confectionery',
  productCount: 10, activeProductCount: 8, adminUserCount: 1,
  planCode: 'STARTER', subscriptionStatus: 'active', billingMode: 'standard', nextDueDate: futureDate,
};

const fitnessHealthy = {
  id: 's2', name: 'Academia Força', slug: 'forca', city: 'Linhares', state: 'ES',
  active: true, accessStatus: 'online', businessSegment: 'fitness',
  productCount: 0, activeProductCount: 0, adminUserCount: 1,
  planCode: 'PROFESSIONAL', subscriptionStatus: 'active', billingMode: 'standard', nextDueDate: futureDate,
};

const demoExpiring = {
  id: 's3', name: 'Loja Demo', slug: 'demo', city: 'Linhares', state: 'ES',
  active: true, accessStatus: 'online', businessSegment: 'retail',
  productCount: 2, activeProductCount: 2, adminUserCount: 1,
  planCode: 'DEMO', subscriptionStatus: 'trial', expiresAt: demoSoon,
};

const criticalStore = {
  id: 's4', name: 'Loja Crítica', slug: 'critica', city: 'Linhares', state: 'ES',
  active: true, accessStatus: 'suspended', suspensionReason: 'Inadimplência',
  businessSegment: 'food', productCount: 0, activeProductCount: 0, adminUserCount: 0,
  planCode: 'ESSENTIAL', subscriptionStatus: 'active', billingMode: 'standard', nextDueDate: pastDate,
};

const errors = [
  { id: 'e1', createdAt: new Date().toISOString(), kind: 'interaction', action: 'checkout', result: 'error', route: '/finalizar', storeId: 's4' },
  { id: 'e2', createdAt: new Date().toISOString(), kind: 'interaction', action: 'checkout', result: 'error', route: '/finalizar', storeId: 's4' },
  { id: 'e3', createdAt: new Date().toISOString(), kind: 'interaction', action: 'checkout', result: 'error', route: '/finalizar', storeId: 's4' },
  { id: 'e4', createdAt: new Date().toISOString(), kind: 'interaction', action: 'checkout', result: 'error', route: '/finalizar', storeId: 's4' },
  { id: 'e5', createdAt: new Date().toISOString(), kind: 'interaction', action: 'checkout', result: 'error', route: '/finalizar', storeId: 's4' },
];

assert.equal(assessStoreHealth(healthyStore, errors).level, 'healthy');
assert.equal(assessStoreHealth(healthyStore, errors).score, 100);
assert.equal(assessStoreHealth(fitnessHealthy, errors).level, 'healthy');
assert.equal(assessStoreHealth(demoExpiring, errors, 7).level, 'attention');
assert.equal(assessStoreHealth(criticalStore, errors).level, 'critical');
assert.equal(assessStoreHealth(criticalStore, errors).recentErrorCount, 5);

const summary = assessPlatformHealth([healthyStore, fitnessHealthy, demoExpiring, criticalStore], errors, 7);
assert.equal(summary.healthyCount, 2);
assert.equal(summary.attentionCount, 1);
assert.equal(summary.criticalCount, 1);
assert.equal(summary.assessments[0].storeId, 's4');

console.log('OK phase2-master: score e saúde das lojas validados para todos os estados.');

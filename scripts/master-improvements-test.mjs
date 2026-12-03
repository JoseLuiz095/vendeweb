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
const indicatorsUrl = moduleUrl(compile('src/utils/masterIndicators.ts').replace('../segments/businessSegments', segmentUrl));
const diagnosticsUrl = moduleUrl(compile('src/utils/diagnosticsAnalysis.ts'));

const { buildPlatformSegmentOverview, mergeAnalyticsReports } = await import(indicatorsUrl);
const { filterEventsByPeriod, paginateItems, buildRecurringFailures } = await import(diagnosticsUrl);

// 1. Consolidated platform & segment overview
const overview = buildPlatformSegmentOverview(
  [
    { id: '1', name: 'Burger A', slug: 'burger-a', city: 'Linhares', state: 'ES', active: true, accessStatus: 'online', businessSegment: 'food', productCount: 5, activeProductCount: 5, adminUserCount: 1, planCode: 'STARTER', subscriptionStatus: 'active', billingMode: 'standard', billingAmount: 89.9 },
    { id: '2', name: 'Burger B', slug: 'burger-b', city: 'Linhares', state: 'ES', active: true, accessStatus: 'online', businessSegment: 'food', productCount: 0, activeProductCount: 0, adminUserCount: 1, planCode: 'DEMO', subscriptionStatus: 'trial', billingMode: 'standard', billingAmount: 0 },
    { id: '3', name: 'Academia X', slug: 'academia-x', city: 'Linhares', state: 'ES', active: true, accessStatus: 'online', businessSegment: 'fitness', productCount: 0, activeProductCount: 0, adminUserCount: 1, planCode: 'PROFESSIONAL', subscriptionStatus: 'active', billingMode: 'standard', billingAmount: 149.9 },
    { id: '4', name: 'Nutri Y', slug: 'nutri-y', city: 'Linhares', state: 'ES', active: true, accessStatus: 'online', businessSegment: 'nutrition', productCount: 0, activeProductCount: 0, adminUserCount: 0, planCode: 'ESSENTIAL', subscriptionStatus: 'active', billingMode: 'introductory', introFirstChargeOn: '2027-02-01', billingAmount: 49.9 },
  ],
  '2026-12-03',
);

assert.equal(overview.totalStores, 4);
assert.equal(overview.onlineStores, 4);
assert.equal(overview.payingStores, 2);
assert.equal(overview.trialStores, 1);
// Burger B (food with 0 products) + Nutri Y (0 admin users); Academia X (fitness with 0 products & 1 admin) is NOT pending
assert.equal(overview.onboardingPending, 2);
assert.equal(Math.round(overview.mrr * 100), Math.round((89.9 + 149.9) * 100));
assert.equal(overview.bySegment[0].segment, 'food');
assert.equal(overview.bySegment[0].totalStores, 2);
assert.equal(overview.bySegment.find(row => row.segment === 'fitness')?.onboardingPending, 0);
assert.equal(overview.bySegment.find(row => row.segment === 'nutrition')?.onboardingPending, 1);

// 2. Merged analytics reports
const merged = mergeAnalyticsReports(
  [
    { from: '2026-11-01', to: '2026-12-01', storefrontSessions: 100, productViews: 200, productViewSessions: 80, addToCartSessions: 40, checkoutSessions: 20, orderSessions: 10, orders: 10, whatsappClicks: 5, conversionRate: 10, cartAbandonmentRate: 75, checkoutAbandonmentRate: 50, whatsappRate: 5, revenue: 500, averageTicket: 50, topProducts: [{ productId: 'p1', name: 'Item A', views: 50, addToCartSessions: 10, soldUnits: 5 }], viewedNotSold: [] },
    { from: '2026-11-01', to: '2026-12-01', storefrontSessions: 100, productViews: 100, productViewSessions: 50, addToCartSessions: 20, checkoutSessions: 20, orderSessions: 10, orders: 10, whatsappClicks: 15, conversionRate: 10, cartAbandonmentRate: 50, checkoutAbandonmentRate: 50, whatsappRate: 15, revenue: 1500, averageTicket: 150, topProducts: [{ productId: 'p2', name: 'Item B', views: 90, addToCartSessions: 20, soldUnits: 8 }], viewedNotSold: [{ productId: 'p3', name: 'Item C', views: 30, addToCartSessions: 0, soldUnits: 0 }] },
  ],
  '2026-11-01',
  '2026-12-01',
);
assert.equal(merged.orders, 20);
assert.equal(merged.revenue, 2000);
assert.equal(merged.averageTicket, 100);
assert.equal(merged.conversionRate, 10);
assert.equal(merged.topProducts[0].productId, 'p2');
assert.equal(merged.viewedNotSold.length, 1);

// 3. Diagnostics period filtering, pagination, and recurrence
const nowMs = Date.parse('2026-12-03T12:00:00.000Z');
const sampleEvents = [
  { id: 'e1', createdAt: '2026-12-03T11:00:00.000Z', kind: 'interaction', action: 'save_order', result: 'error', route: '/finalizar', storeId: 's1', storeName: 'Loja 1', errorCode: 'E_NET', errorMessage: 'Timeout', correlationId: 'corr-1' },
  { id: 'e2', createdAt: '2026-12-02T10:00:00.000Z', kind: 'interaction', action: 'save_order', result: 'error', route: '/finalizar', storeId: 's2', storeName: 'Loja 2', errorCode: 'E_NET', errorMessage: 'Timeout', correlationId: 'corr-2' },
  { id: 'e3', createdAt: '2026-11-20T10:00:00.000Z', kind: 'interaction', action: 'login', result: 'error', route: '/admin/login', storeId: 's1', storeName: 'Loja 1', errorCode: 'E_AUTH', errorMessage: 'Invalid', correlationId: 'corr-3' },
  { id: 'e4', createdAt: '2026-10-01T10:00:00.000Z', kind: 'audit', action: 'subscription_renewal_confirmed', result: 'success', route: '/admin-master/pagamentos', storeId: 's1', storeName: 'Loja 1' },
];
assert.equal(filterEventsByPeriod(sampleEvents, '24h', nowMs).length, 1);
assert.equal(filterEventsByPeriod(sampleEvents, '7d', nowMs).length, 2);
assert.equal(filterEventsByPeriod(sampleEvents, '30d', nowMs).length, 3);
assert.equal(filterEventsByPeriod(sampleEvents, 'all', nowMs).length, 4);

const page1 = paginateItems([1, 2, 3, 4, 5], 1, 2);
assert.deepEqual(page1.items, [1, 2]);
assert.equal(page1.pageCount, 3);
const pageOut = paginateItems([1, 2, 3, 4, 5], 99, 2);
assert.equal(pageOut.page, 3);
assert.deepEqual(pageOut.items, [5]);

const recurring = buildRecurringFailures(sampleEvents);
assert.equal(recurring.length, 2);
assert.equal(recurring[0].action, 'save_order');
assert.equal(recurring[0].count, 2);
assert.equal(recurring[0].affectedStores, 2);

console.log('OK master-improvements: visão consolidada por ramo, pendências por segmento, funil mesclado e análise de recorrência/paginação no diagnóstico.');

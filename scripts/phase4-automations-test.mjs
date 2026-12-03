import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compile = (filePath) =>
  ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;

const moduleUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;

const automationsUrl = moduleUrl(compile('src/utils/automationRules.ts'));
const { DEFAULT_AUTOMATION_RULES, evaluateStoreAutomations } = await import(automationsUrl);

const nowMs = Date.parse('2026-12-03T15:00:00.000Z');

const sampleOrders = [
  {
    id: 'ord-pay-delay', orderNumber: 101, storeId: 's1', customerName: 'Ana', customerPhone: '27999990001',
    deliveryType: 'delivery', paymentMethod: 'pix', subtotal: 80, total: 80,
    status: 'preparing', paymentStatus: 'pending',
    createdAt: '2026-12-03T11:00:00.000Z', // 4h ago -> triggers payment_reminder (>2h) & delayed_orders (>60m)
  },
  {
    id: 'ord-sched', orderNumber: 102, storeId: 's1', customerName: 'Bruno', customerPhone: '27999990002',
    deliveryType: 'pickup', paymentMethod: 'pix', subtotal: 120, total: 120,
    status: 'confirmed', paymentStatus: 'paid',
    scheduledFor: '2026-12-03T20:00:00.000Z', // 5h ahead -> triggers scheduled_upcoming (<24h)
    createdAt: '2026-12-03T14:30:00.000Z',
  },
  {
    id: 'ord-inactive', orderNumber: 103, storeId: 's1', customerName: 'Carla', customerPhone: '27999990003',
    deliveryType: 'delivery', paymentMethod: 'card', subtotal: 60, total: 60,
    status: 'delivered', paymentStatus: 'paid',
    createdAt: '2026-10-15T12:00:00.000Z', // 49 days ago -> triggers inactive_customers (>30d), not post_sale (>3d)
  },
  {
    id: 'ord-postsale', orderNumber: 104, storeId: 's1', customerName: 'Diego', customerPhone: '27999990004',
    deliveryType: 'pickup', paymentMethod: 'cash', subtotal: 45, total: 45,
    status: 'picked_up', paymentStatus: 'paid',
    createdAt: '2026-12-02T12:00:00.000Z', // 1 day ago -> triggers post_sale (<=3d)
  },
];

const sampleProducts = [
  {
    id: 'p1', storeId: 's1', slug: 'item-1', name: 'Filamento PLA Preto', description: '', categoryId: 'c1',
    price: 90, imageUrl: '', gallery: [], images: [], featured: false, active: true, madeToOrder: false,
    productionDays: 0, stockStatus: 'low_stock', availabilityStatus: 'available', trackStock: true,
    stockQuantity: 4, stockReservedQuantity: 2, preparationTimeMinutes: 0, sortOrder: 1,
    optionGroups: [], variations: [], addons: [],
  },
];

const alerts = evaluateStoreAutomations({
  rules: DEFAULT_AUTOMATION_RULES,
  orders: sampleOrders,
  products: sampleProducts,
  nowMs,
});

assert.ok(alerts.some(a => a.ruleId === 'payment_reminder' && a.id === 'pay:ord-pay-delay'));
assert.ok(alerts.some(a => a.ruleId === 'delayed_orders' && a.id === 'delay:ord-pay-delay'));
assert.ok(alerts.some(a => a.ruleId === 'low_stock' && a.id === 'stock:p1'));
assert.ok(alerts.some(a => a.ruleId === 'scheduled_upcoming' && a.id === 'sched:ord-sched'));
assert.ok(alerts.some(a => a.ruleId === 'inactive_customers' && a.id === 'inactive:ord-inactive'));
assert.ok(alerts.some(a => a.ruleId === 'post_sale' && a.id === 'postsale:ord-postsale'));

const disabledRules = DEFAULT_AUTOMATION_RULES.map(rule => ({ ...rule, enabled: false }));
assert.equal(evaluateStoreAutomations({ rules: disabledRules, orders: sampleOrders, products: sampleProducts, nowMs }).length, 0);

console.log('OK phase4-automations: todas as 6 regras de automação avaliadas e validadas.');

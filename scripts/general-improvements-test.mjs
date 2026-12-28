import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCashSessionSales } from '../src/utils/cashRegisterSummary.ts';
import { buildCustomer360Profiles, filterCustomer360Profiles } from '../src/utils/customer360.ts';
import { buildSegmentStarterEntities, getSegmentStarterTemplate } from '../src/utils/segmentStarterCatalog.ts';

test('summarizeCashSessionSales consolida pedidos pagos e parcelas de crediário na janela do turno', () => {
  const openedAt = '2026-12-28T08:00:00.000Z';
  const closedAt = '2026-12-28T20:00:00.000Z';

  const orders = [
    { status: 'completed', paymentStatus: 'paid', paymentMethod: 'pix', paymentReceivedAt: '2026-12-28T10:00:00.000Z', createdAt: '2026-12-28T09:50:00.000Z', total: 50.5 },
    { status: 'delivered', paymentStatus: 'paid', paymentMethod: 'cash', paymentReceivedAt: '2026-12-28T12:00:00.000Z', createdAt: '2026-12-28T11:50:00.000Z', total: 30 },
    { status: 'cancelled', paymentStatus: 'paid', paymentMethod: 'pix', paymentReceivedAt: '2026-12-28T13:00:00.000Z', createdAt: '2026-12-28T13:00:00.000Z', total: 99 },
    { status: 'completed', paymentStatus: 'pending', paymentMethod: 'card', createdAt: '2026-12-28T14:00:00.000Z', total: 40 },
    { status: 'completed', paymentStatus: 'paid', paymentMethod: 'card', paymentReceivedAt: '2026-12-28T22:00:00.000Z', createdAt: '2026-12-28T21:55:00.000Z', total: 100 },
  ];

  const creditAccounts = [
    {
      installments: [
        { number: 1, dueDate: '2026-12-28', amount: 45.25, status: 'paid', paidAt: '2026-12-28T15:00:00.000Z' },
        { number: 2, dueDate: '2027-01-28', amount: 45.25, status: 'pending' },
        { number: 3, dueDate: '2026-12-27', amount: 20, status: 'paid', paidAt: '2026-12-27T15:00:00.000Z' },
      ],
    },
  ];

  const serviceOrders = [
    { status: 'ready', paid: true, paidAt: '2026-12-28T16:00:00.000Z', total: 80 },
    { status: 'cancelled', paid: true, paidAt: '2026-12-28T16:30:00.000Z', total: 50 },
  ];

  const summary = summarizeCashSessionSales(orders, creditAccounts, openedAt, closedAt, serviceOrders);
  assert.equal(summary.pix, 50.5);
  assert.equal(summary.cash, 30);
  assert.equal(summary.card, 0);
  assert.equal(summary.count, 2);
  assert.equal(summary.creditReceived, 45.25);
  assert.equal(summary.creditCount, 1);
  assert.equal(summary.serviceOrdersReceived, 80);
  assert.equal(summary.serviceOrdersCount, 1);
  assert.equal(summary.total, 205.75);
});

test('buildCustomer360Profiles consolida por telefone/documento sem mesclar homônimos sem identificador', () => {
  const profiles = buildCustomer360Profiles({
    todayIso: '2026-12-28T12:00:00.000Z',
    crmCustomers: [{ name: 'Maria Silva', phone: '5511999990001' }],
    orders: [
      { customerName: 'Maria Silva', customerPhone: '(11) 99999-0001', status: 'completed', total: 120, createdAt: '2026-12-20T10:00:00.000Z' },
      { customerName: 'João Sem Telefone', status: 'completed', total: 50, createdAt: '2026-12-21T10:00:00.000Z' },
      { customerName: 'João Sem Telefone', status: 'completed', total: 75, createdAt: '2026-12-22T10:00:00.000Z' },
    ],
    serviceOrders: [
      { customerName: 'Maria Silva', customerPhone: '11999990001', status: 'ready', total: 200, updatedAt: '2026-12-25T10:00:00.000Z', createdAt: '2026-12-24T10:00:00.000Z' },
    ],
    quotes: [
      { customerName: 'Maria Silva', customerPhone: '11999990001', createdAt: '2026-12-26T10:00:00.000Z' },
    ],
    creditAccounts: [
      {
        customerName: 'Maria Silva',
        customerPhone: '11999990001',
        createdAt: '2026-12-10T10:00:00.000Z',
        installments: [
          { number: 1, dueDate: '2026-12-20', amount: 80, status: 'pending' },
          { number: 2, dueDate: '2027-01-20', amount: 80, status: 'pending' },
        ],
      },
    ],
    agenda: [
      { customerName: 'Maria Silva', customerPhone: '11999990001', scheduledAt: '2026-12-30T14:00:00.000Z', status: 'scheduled' },
    ],
  });

  // Maria + 2 homônimos de João separados
  assert.equal(profiles.length, 3);
  const maria = profiles.find((p) => p.name === 'Maria Silva');
  assert.ok(maria);
  assert.equal(maria.ordersCount, 1);
  assert.equal(maria.totalSpent, 120);
  assert.equal(maria.serviceOrdersCount, 1);
  assert.equal(maria.quotesCount, 1);
  assert.equal(maria.openCreditAmount, 160);
  assert.equal(maria.overdueCreditAmount, 80);
  assert.equal(maria.nextAgendaAt, '2026-12-30T14:00:00.000Z');

  assert.equal(filterCustomer360Profiles(profiles, '999990001').length, 1);
  assert.equal(filterCustomer360Profiles(profiles, 'João').length, 2);
});

test('buildSegmentStarterEntities gera categoria e 3 itens válidos para todos os 12 ramos', () => {
  const segments = ['food', 'confectionery', 'retail', 'printing3d', 'rentals', 'services', 'florist', 'personal', 'fitness', 'nutrition', 'beauty', 'creator'];
  let seq = 0;
  for (const seg of segments) {
    const tpl = getSegmentStarterTemplate(seg);
    assert.equal(tpl.items.length, 3);
    const { category, products } = buildSegmentStarterEntities('store-1', seg, () => `id-${++seq}`);
    assert.equal(category.storeId, 'store-1');
    assert.equal(products.length, 3);
    assert.ok(products.every((p) => p.categoryId === category.id && p.active && p.price > 0));
  }
});

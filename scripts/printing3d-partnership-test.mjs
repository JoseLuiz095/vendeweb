import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPartnershipReport,
  isSharedAccessory,
  itemsForPartner,
  shareTotals,
  splitUnitProfit,
} from '../src/printing/partnership.ts';

const partners = [
  { id: 'p1', name: 'Sócio A', share_bps: 4500, printer_label: 'A1', printer_watts: 200, machine_cents_hour: 150, active: true, sort_order: 0 },
  { id: 'p2', name: 'Sócio B', share_bps: 4500, printer_label: 'P1S', printer_watts: 250, machine_cents_hour: 200, active: true, sort_order: 1 },
];

test('shareTotals valida soma de 100% com reserva da empresa', () => {
  assert.deepEqual(shareTotals(partners, 1000), { partnersBps: 9000, total: 10000, ok: true, over: false });
  assert.equal(shareTotals(partners, 1500).over, true);
});

test('itemsForPartner mantém apenas itens do sócio e compartilhados', () => {
  const items = [
    { id: 'i1', itemType: 'ingredient', unit: 'g' },
    { id: 'i2', itemType: 'ingredient', unit: 'g' },
    { id: 'i3', itemType: 'packaging', unit: 'un' },
  ];
  const owners = { i1: 'p1', i2: 'p2' };
  assert.deepEqual(itemsForPartner(items, owners, 'p1').map((i) => i.id), ['i1', 'i3']);
  assert.equal(isSharedAccessory(items[2], owners), true);
  assert.equal(isSharedAccessory(items[0], owners), false);
});

test('buildPartnershipReport calcula DRE e acerto entre sócios com exemplo à mão', () => {
  const report = buildPartnershipReport({
    month: '2026-12',
    partners,
    reserveBps: 1000,
    owners: { f1: 'p1', f2: 'p2' },
    entries: [
      { id: 'e1', storeId: 's', direction: 'income', source: 'order', description: 'Vendas', amount: 1000, occurredOn: '2026-12-03', status: 'paid', documentType: 'other' },
      { id: 'e2', storeId: 's', direction: 'expense', source: 'purchase', description: 'Compra rolo', amount: 300, occurredOn: '2026-12-02', status: 'paid', documentType: 'other' },
      { id: 'e3', storeId: 's', direction: 'expense', source: 'manual', description: 'Energia', amount: 100, occurredOn: '2026-12-04', status: 'paid', documentType: 'other' },
    ],
    movements: [
      { inventoryItemId: 'f1', quantityDelta: -500, totalCost: -60, createdAt: '2026-12-03T10:00:00Z' },
      { inventoryItemId: 'f2', quantityDelta: -300, totalCost: -40, createdAt: '2026-12-03T11:00:00Z' },
      { inventoryItemId: 'sacola', quantityDelta: -10, totalCost: -20, createdAt: '2026-12-03T12:00:00Z' },
    ],
  });

  // Receita 1000 - (60 + 40 + 20 + 100) = 780 de lucro (78000 centavos)
  assert.equal(report.revenueCents, 100000);
  assert.equal(report.partnerMaterialCents, 10000);
  assert.equal(report.sharedCents, 2000);
  assert.equal(report.otherExpenseCents, 10000);
  assert.equal(report.profitCents, 78000);
  assert.equal(report.reserveCents, 7800); // 10%
  assert.equal(report.partners[0].toReceiveCents, 6000 + 35100); // 60 filamento + 45% de 780
  assert.equal(report.partners[1].toReceiveCents, 4000 + 35100);
});

test('splitUnitProfit divide lucro unitário corretamente', () => {
  const split = splitUnitProfit(1000, partners, 1000);
  assert.equal(split.reserveCents, 100);
  assert.deepEqual(split.partners.map((p) => p.cents), [450, 450]);
});

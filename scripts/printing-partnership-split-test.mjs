import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOrderRevenuePartnershipReport,
  DEFAULT_ORDER_SPLIT_CONFIG,
  shareTotals,
  splitOrderRevenue,
} from '../src/printing/partnership.ts';

const partners = [
  { id: 'p1', name: 'Sócio 1', share_bps: 2500, printer_label: 'Bambu A1', printer_watts: 200, machine_cents_hour: 150, active: true, sort_order: 0 },
  { id: 'p2', name: 'Sócio 2', share_bps: 2500, printer_label: 'Bambu P1S', printer_watts: 250, machine_cents_hour: 200, active: true, sort_order: 1 },
];

test('shareTotals valida fechamento de 100% no modo por pedido (25% + 25% + 30% + 20%)', () => {
  const result = shareTotals(
    partners,
    DEFAULT_ORDER_SPLIT_CONFIG.company_reserve_bps,
    DEFAULT_ORDER_SPLIT_CONFIG.filament_allowance_bps,
    'order_revenue',
  );
  assert.deepEqual(result, {
    partnersBps: 5000,
    total: 10000,
    ok: true,
    over: false,
  });

  const over = shareTotals(partners, 4000, 2000, 'order_revenue');
  assert.equal(over.over, true);
  assert.equal(over.ok, false);
});

test('splitOrderRevenue aplica 25% Sócio 1, 25% Sócio 2, 30% Empresa e 20% filamento para quem imprimiu', () => {
  const byPartner1 = splitOrderRevenue({
    totalCents: 10000,
    partners,
    reserveBps: 3000,
    filamentAllowanceBps: 2000,
    printedByPartnerId: 'p1',
    mode: 'order_revenue',
  });

  assert.equal(byPartner1.total_cents, 10000);
  assert.equal(byPartner1.company_cents, 3000);
  assert.equal(byPartner1.filament_allowance_cents, 2000);
  assert.equal(byPartner1.printed_by_partner_id, 'p1');
  assert.deepEqual(
    byPartner1.partners.map((p) => ({
      id: p.partner_id,
      base: p.base_cents,
      filament: p.filament_cents,
      total: p.total_cents,
      printed: p.printed,
    })),
    [
      { id: 'p1', base: 2500, filament: 2000, total: 4500, printed: true },
      { id: 'p2', base: 2500, filament: 0, total: 2500, printed: false },
    ],
  );

  const byPartner2 = splitOrderRevenue({
    totalCents: 10000,
    partners,
    reserveBps: 3000,
    filamentAllowanceBps: 2000,
    printedByPartnerId: 'p2',
    mode: 'order_revenue',
  });
  assert.equal(byPartner2.partners[0].total_cents, 2500);
  assert.equal(byPartner2.partners[1].total_cents, 4500);
  assert.equal(byPartner2.partners[1].printed, true);
});

test('splitOrderRevenue mantém soma exata em centavos para valores quebrados', () => {
  for (const totalCents of [1, 7, 3333, 1999, 12345]) {
    const split = splitOrderRevenue({
      totalCents,
      partners,
      reserveBps: 3000,
      filamentAllowanceBps: 2000,
      printedByPartnerId: 'p1',
      mode: 'order_revenue',
    });
    const sum = split.company_cents + split.partners.reduce((acc, p) => acc + p.total_cents, 0);
    assert.equal(sum, totalCents, `soma exata para ${totalCents} centavos`);
  }
});

test('splitOrderRevenue rejeita sócio inexistente ou inativo', () => {
  assert.throws(
    () =>
      splitOrderRevenue({
        totalCents: 5000,
        partners: [{ ...partners[0], active: false }, partners[1]],
        reserveBps: 3000,
        filamentAllowanceBps: 2000,
        printedByPartnerId: 'p1',
        mode: 'order_revenue',
      }),
    /Selecione ao menos um sócio ativo/,
  );
});

test('buildOrderRevenuePartnershipReport consolida pedidos recebidos, pendentes e sem sócio no mês', () => {
  const splitP1 = splitOrderRevenue({
    totalCents: 10000,
    partners,
    reserveBps: 3000,
    filamentAllowanceBps: 2000,
    printedByPartnerId: 'p1',
  });
  const splitP2 = splitOrderRevenue({
    totalCents: 20000,
    partners,
    reserveBps: 3000,
    filamentAllowanceBps: 2000,
    printedByPartnerId: 'p2',
  });

  const report = buildOrderRevenuePartnershipReport({
    month: '2026-12',
    partners,
    reserveBps: 3000,
    filamentAllowanceBps: 2000,
    orders: [
      {
        id: 'o1',
        total: 100,
        status: 'delivered',
        paymentStatus: 'paid',
        paymentReceivedAt: '2026-12-10T12:00:00Z',
        createdAt: '2026-12-09T12:00:00Z',
        printedByPartnerId: 'p1',
        partnerSplitSnapshot: splitP1,
      },
      {
        id: 'o2',
        total: 200,
        status: 'ready',
        paymentStatus: 'paid',
        paymentReceivedAt: '2026-12-15T12:00:00Z',
        createdAt: '2026-12-14T12:00:00Z',
        printedByPartnerId: 'p2',
        partnerSplitSnapshot: splitP2,
      },
      {
        id: 'o3',
        total: 50,
        status: 'ready',
        paymentStatus: 'paid',
        paymentReceivedAt: '2026-12-16T12:00:00Z',
        createdAt: '2026-12-16T12:00:00Z',
      },
      {
        id: 'o4',
        total: 80,
        status: 'ready',
        paymentStatus: 'pending',
        createdAt: '2026-12-17T12:00:00Z',
      },
      {
        id: 'o5',
        total: 999,
        status: 'cancelled',
        paymentStatus: 'paid',
        paymentReceivedAt: '2026-12-18T12:00:00Z',
        createdAt: '2026-12-18T12:00:00Z',
      },
      {
        id: 'o6',
        total: 500,
        status: 'delivered',
        paymentStatus: 'paid',
        paymentReceivedAt: '2026-11-28T12:00:00Z',
        createdAt: '2026-11-28T12:00:00Z',
      },
    ],
  });

  assert.equal(report.splitOrdersCount, 2);
  assert.equal(report.splitRevenueCents, 30000);
  assert.equal(report.companyCents, 9000); // 30% de 300
  assert.equal(report.filamentAllowanceCents, 6000); // 20% de 300
  assert.equal(report.unassignedPaidCount, 1);
  assert.equal(report.unassignedPaidCents, 5000);
  assert.equal(report.pendingOrdersCount, 1);
  assert.equal(report.pendingOrdersCents, 8000);
  assert.equal(report.totalReceivedCents, 35000);

  // Sócio 1: 25% de 300 (75) + 20% de 100 (20) = 95
  assert.equal(report.partners[0].printedOrdersCount, 1);
  assert.equal(report.partners[0].baseShareCents, 7500);
  assert.equal(report.partners[0].filamentAllowanceCents, 2000);
  assert.equal(report.partners[0].toReceiveCents, 9500);

  // Sócio 2: 25% de 300 (75) + 20% de 200 (40) = 115
  assert.equal(report.partners[1].printedOrdersCount, 1);
  assert.equal(report.partners[1].baseShareCents, 7500);
  assert.equal(report.partners[1].filamentAllowanceCents, 4000);
  assert.equal(report.partners[1].toReceiveCents, 11500);
});

test('splitOrderRevenue divide ajuda de custo de filamento quando os 2 sócios imprimem (25+10 / 25+10 / 30)', () => {
  const splitBoth = splitOrderRevenue({
    totalCents: 10000,
    partners,
    reserveBps: 3000,
    filamentAllowanceBps: 2000,
    printedByPartnerIds: ['p1', 'p2'],
    mode: 'order_revenue',
  });

  assert.equal(splitBoth.company_cents, 3000);
  assert.equal(splitBoth.filament_allowance_cents, 2000);
  assert.deepEqual(splitBoth.printed_by_partner_ids, ['p1', 'p2']);
  assert.equal(splitBoth.printed_by_partner_name, 'Sócio 1 + Sócio 2');
  assert.deepEqual(
    splitBoth.partners.map((p) => ({
      id: p.partner_id,
      base: p.base_cents,
      filament: p.filament_cents,
      total: p.total_cents,
      printed: p.printed,
    })),
    [
      { id: 'p1', base: 2500, filament: 1000, total: 3500, printed: true },
      { id: 'p2', base: 2500, filament: 1000, total: 3500, printed: true },
    ],
  );

  // Soma exata em centavos mesmo com valor ímpar (ex.: 3333 centavos)
  const oddSplit = splitOrderRevenue({
    totalCents: 3333,
    partners,
    reserveBps: 3000,
    filamentAllowanceBps: 2000,
    printedByPartnerIds: ['p1', 'p2'],
    mode: 'order_revenue',
  });
  const totalAllocated = oddSplit.company_cents + oddSplit.partners.reduce((acc, p) => acc + p.total_cents, 0);
  assert.equal(totalAllocated, 3333);

  // Consolidação mensal considera ambos os sócios no pedido compartilhado
  const report = buildOrderRevenuePartnershipReport({
    month: '2026-12',
    partners,
    reserveBps: 3000,
    filamentAllowanceBps: 2000,
    orders: [
      {
        id: 'o-shared',
        total: 100,
        status: 'delivered',
        paymentStatus: 'paid',
        paymentReceivedAt: '2026-12-20T12:00:00Z',
        createdAt: '2026-12-20T12:00:00Z',
        printedByPartnerIds: ['p1', 'p2'],
        partnerSplitSnapshot: splitBoth,
      },
    ],
  });
  assert.equal(report.partners[0].printedOrdersCount, 1);
  assert.equal(report.partners[0].toReceiveCents, 3500);
  assert.equal(report.partners[1].printedOrdersCount, 1);
  assert.equal(report.partners[1].toReceiveCents, 3500);
  assert.equal(report.companyCents, 3000);
});

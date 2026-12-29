// shared_future / printing3d — regras puras do módulo Sociedade (sem I/O, testáveis com Node).
import type {
  FinancialEntry,
  InventoryItem,
  InventoryMovement,
  Order,
  OrderPartnerSplitLine,
  OrderPartnerSplitSnapshot,
} from '../types';

export type Partner = {
  id: string;
  name: string;
  share_bps: number;
  printer_label: string;
  printer_watts: number;
  machine_cents_hour: number;
  active: boolean;
  sort_order: number;
};

export type PartnershipSplitMode = 'monthly_profit' | 'order_revenue';

export type PartnershipSettings = {
  enabled: boolean;
  company_reserve_bps: number;
  split_mode?: PartnershipSplitMode;
  filament_allowance_bps?: number;
};

export const DEFAULT_ORDER_SPLIT_CONFIG = {
  split_mode: 'order_revenue' as const,
  partner_share_bps: 2500, // 25% Sócio 1 e 25% Sócio 2
  company_reserve_bps: 3000, // 30% Empresa
  filament_allowance_bps: 2000, // 20% Ajuda de custo de filamento para quem imprimiu
};

/** inventory_item_id -> partner_id. Itens ausentes são compartilhados. */
export type MaterialOwners = Record<string, string>;

export function shareTotals(
  partners: Pick<Partner, 'share_bps' | 'active'>[],
  reserveBps: number,
  filamentAllowanceBps = 0,
  splitMode: PartnershipSplitMode = 'monthly_profit',
) {
  const partnersBps = partners.filter((p) => p.active).reduce((n, p) => n + (p.share_bps || 0), 0);
  const effectiveFilamentBps = splitMode === 'order_revenue' ? Math.max(0, filamentAllowanceBps || 0) : 0;
  const total = partnersBps + (reserveBps || 0) + effectiveFilamentBps;
  return {
    partnersBps,
    total,
    ok: total === 10000,
    over: total > 10000,
  };
}

/** Itens visíveis para um sócio: os dele + os compartilhados (sem dono). */
export function itemsForPartner<T extends Pick<InventoryItem, 'id'>>(items: T[], owners: MaterialOwners, partnerId: string) {
  return items.filter((i) => !owners[i.id] || owners[i.id] === partnerId);
}

export function isSharedAccessory(item: Pick<InventoryItem, 'id' | 'itemType' | 'unit'>, owners: MaterialOwners) {
  return !owners[item.id] && (item.itemType === 'packaging' || item.itemType === 'operating' || item.itemType === 'other' || item.unit === 'un' || item.unit === 'pack');
}

const cents = (reais: number) => Math.round((Number(reais) || 0) * 100);

export type DreLine = { key: string; label: string; cents: number; kind: 'revenue' | 'cost' | 'result' | 'split' };
export type PartnerSettlement = {
  partnerId: string;
  name: string;
  shareBps: number;
  materialCents: number;
  profitShareCents: number;
  toReceiveCents: number;
};
export type PartnershipReport = {
  month: string;
  revenueCents: number;
  partnerMaterialCents: number;
  sharedCents: number;
  otherExpenseCents: number;
  purchasesCents: number;
  profitCents: number;
  reserveCents: number;
  partners: PartnerSettlement[];
  dre: DreLine[];
};

/**
 * Competência do mês:
 *  receita = entradas pagas no caixa;
 *  material = consumo de estoque (movimentos negativos) — próprio do sócio ou compartilhado;
 *  outras despesas = saídas pagas que NÃO são compras de estoque (compras viram consumo, evitando contar duas vezes).
 * Lucro positivo é dividido pelos percentuais; a reserva fica na empresa. Prejuízo é dividido na mesma proporção.
 * Cada sócio recebe o reembolso do material próprio consumido + sua parte do lucro.
 */
export function buildPartnershipReport(input: {
  month: string;
  entries: FinancialEntry[];
  movements: Pick<InventoryMovement, 'inventoryItemId' | 'quantityDelta' | 'totalCost' | 'createdAt'>[];
  owners: MaterialOwners;
  partners: Partner[];
  reserveBps: number;
}): PartnershipReport {
  const { month, owners, reserveBps } = input;
  const partners = input.partners.filter((p) => p.active).sort((a, b) => a.sort_order - b.sort_order);
  const entries = input.entries.filter((e) => e.occurredOn.slice(0, 7) === month && e.status === 'paid');
  const revenueCents = entries.filter((e) => e.direction === 'income').reduce((n, e) => n + cents(e.amount), 0);
  const purchasesCents = entries.filter((e) => e.direction === 'expense' && e.source === 'purchase').reduce((n, e) => n + cents(e.amount), 0);
  const otherExpenseCents = entries.filter((e) => e.direction === 'expense' && e.source !== 'purchase').reduce((n, e) => n + cents(e.amount), 0);

  const materialBy: Record<string, number> = {};
  let sharedCents = 0;
  for (const m of input.movements) {
    if (m.quantityDelta >= 0 || (m.createdAt || '').slice(0, 7) !== month) continue;
    const value = Math.abs(cents(m.totalCost));
    const owner = owners[m.inventoryItemId];
    if (owner && partners.some((p) => p.id === owner)) materialBy[owner] = (materialBy[owner] || 0) + value;
    else sharedCents += value;
  }
  const partnerMaterialCents = Object.values(materialBy).reduce((n, v) => n + v, 0);
  const profitCents = revenueCents - partnerMaterialCents - sharedCents - otherExpenseCents;
  const reserveCents = Math.round((profitCents * reserveBps) / 10000);

  const settlements: PartnerSettlement[] = partners.map((p) => {
    const materialCents = materialBy[p.id] || 0;
    const profitShareCents = Math.round((profitCents * p.share_bps) / 10000);
    return { partnerId: p.id, name: p.name, shareBps: p.share_bps, materialCents, profitShareCents, toReceiveCents: materialCents + profitShareCents };
  });

  const dre: DreLine[] = [
    { key: 'revenue', label: 'Receita recebida', cents: revenueCents, kind: 'revenue' },
    ...settlements.map((s) => ({ key: 'mat:' + s.partnerId, label: `(−) Filamento de ${s.name}`, cents: -s.materialCents, kind: 'cost' as const })),
    { key: 'shared', label: '(−) Insumos compartilhados (sacola, argola…)', cents: -sharedCents, kind: 'cost' },
    { key: 'other', label: '(−) Outras despesas pagas', cents: -otherExpenseCents, kind: 'cost' },
    { key: 'profit', label: profitCents >= 0 ? '= Lucro do mês' : '= Prejuízo do mês', cents: profitCents, kind: 'result' },
    { key: 'reserve', label: `Fica na empresa (${reserveBps / 100}%)`, cents: reserveCents, kind: 'split' },
    ...settlements.map((s) => ({ key: 'share:' + s.partnerId, label: `Parte de ${s.name} (${s.shareBps / 100}%)`, cents: s.profitShareCents, kind: 'split' as const })),
  ];

  return { month, revenueCents, partnerMaterialCents, sharedCents, otherExpenseCents, purchasesCents, profitCents, reserveCents, partners: settlements, dre };
}

/**
 * Divisão determinística por pedido (ex.: 25% Sócio 1, 25% Sócio 2, 30% Empresa, 20% filamento p/ quem imprimiu).
 * Quando mais de um sócio imprime o mesmo pedido (ex.: os 2 sócios), a ajuda de custo de filamento
 * é dividida igualmente entre os sócios que imprimiram, mantendo soma exata em centavos.
 */
export function splitOrderRevenue(input: {
  totalCents: number;
  partners: Partner[];
  reserveBps: number;
  filamentAllowanceBps: number;
  printedByPartnerId?: string;
  printedByPartnerIds?: string[];
  mode?: PartnershipSplitMode;
}): OrderPartnerSplitSnapshot {
  const mode = input.mode || 'order_revenue';
  const totalCents = Math.max(0, Math.round(input.totalCents || 0));
  const activePartners = input.partners
    .filter((p) => p.active)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  const requestedIds = new Set(
    (input.printedByPartnerIds && input.printedByPartnerIds.length > 0
      ? input.printedByPartnerIds
      : input.printedByPartnerId
        ? [input.printedByPartnerId]
        : []
    ).filter(Boolean),
  );
  const printers = activePartners.filter((p) => requestedIds.has(p.id));
  if (printers.length === 0 || printers.length !== requestedIds.size) {
    throw new Error('Selecione ao menos um sócio ativo que realizou a impressão do pedido.');
  }

  const reserveBps = Math.max(0, Math.round(input.reserveBps || 0));
  const filamentBps = mode === 'order_revenue' ? Math.max(0, Math.round(input.filamentAllowanceBps || 0)) : 0;
  const sumBps = reserveBps + filamentBps + activePartners.reduce((sum, p) => sum + Math.max(0, p.share_bps || 0), 0);

  type Bucket = {
    type: 'company' | 'filament' | 'partner';
    id: string;
    label: string;
    bps: number;
    priority: number;
    sortOrder: number;
    baseCents: number;
    rem: number;
    finalCents: number;
  };

  const printerNames = printers.map((p) => p.name).join(' + ');
  const buckets: Bucket[] = [
    { type: 'company', id: 'company', label: 'Empresa', bps: reserveBps, priority: 1, sortOrder: -1, baseCents: 0, rem: 0, finalCents: 0 },
    { type: 'filament', id: 'filament', label: printerNames, bps: filamentBps, priority: 2, sortOrder: -1, baseCents: 0, rem: 0, finalCents: 0 },
    ...activePartners.map((p) => ({
      type: 'partner' as const,
      id: p.id,
      label: p.name,
      bps: Math.max(0, p.share_bps || 0),
      priority: 3,
      sortOrder: p.sort_order,
      baseCents: 0,
      rem: 0,
      finalCents: 0,
    })),
  ];

  if (sumBps === 10000) {
    let baseSum = 0;
    for (const b of buckets) {
      const scaled = totalCents * b.bps;
      b.baseCents = Math.floor(scaled / 10000);
      b.rem = scaled % 10000;
      b.finalCents = b.baseCents;
      baseSum += b.baseCents;
    }
    const extra = Math.max(0, totalCents - baseSum);
    const ranked = [...buckets].sort(
      (a, b) => b.rem - a.rem || a.priority - b.priority || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
    );
    for (let i = 0; i < extra && i < ranked.length; i += 1) {
      ranked[i].finalCents += 1;
    }
  } else {
    for (const b of buckets) {
      b.finalCents = Math.round((totalCents * b.bps) / 10000);
    }
  }

  const companyCents = buckets.find((b) => b.type === 'company')?.finalCents ?? 0;
  const filamentAllowanceCents = buckets.find((b) => b.type === 'filament')?.finalCents ?? 0;

  const filamentPerPrinter = new Map<string, number>();
  const baseFil = Math.floor(filamentAllowanceCents / printers.length);
  const remFil = filamentAllowanceCents % printers.length;
  printers.forEach((printer, idx) => {
    filamentPerPrinter.set(printer.id, baseFil + (idx < remFil ? 1 : 0));
  });

  const partnerLines: OrderPartnerSplitLine[] = buckets
    .filter((b) => b.type === 'partner')
    .map((b) => {
      const printed = filamentPerPrinter.has(b.id);
      const filamentCents = filamentPerPrinter.get(b.id) ?? 0;
      return {
        partner_id: b.id,
        name: b.label,
        share_bps: b.bps,
        base_cents: b.finalCents,
        filament_cents: filamentCents,
        total_cents: b.finalCents + filamentCents,
        printed,
      };
    });

  return {
    mode,
    total_cents: totalCents,
    printed_by_partner_id: printers[0].id,
    printed_by_partner_ids: printers.map((p) => p.id),
    printed_by_partner_name: printerNames,
    company_reserve_bps: reserveBps,
    company_cents: companyCents,
    filament_allowance_bps: filamentBps,
    filament_allowance_cents: filamentAllowanceCents,
    partners: partnerLines,
  };
}

export type OrderRevenuePartnerRow = {
  partnerId: string;
  name: string;
  shareBps: number;
  printedOrdersCount: number;
  baseShareCents: number;
  filamentAllowanceCents: number;
  toReceiveCents: number;
};

export type OrderRevenuePartnershipReport = {
  month: string;
  totalReceivedCents: number;
  splitOrdersCount: number;
  splitRevenueCents: number;
  unassignedPaidCount: number;
  unassignedPaidCents: number;
  pendingOrdersCount: number;
  pendingOrdersCents: number;
  companyCents: number;
  filamentAllowanceCents: number;
  partners: OrderRevenuePartnerRow[];
  dre: DreLine[];
};

const orderCompetencyMonth = (order: Pick<Order, 'paymentReceivedAt' | 'printedAt' | 'createdAt'>) =>
  (order.paymentReceivedAt || order.printedAt || order.createdAt || '').slice(0, 7);

export function buildOrderRevenuePartnershipReport(input: {
  month: string;
  orders: Pick<
    Order,
    'id' | 'total' | 'status' | 'paymentStatus' | 'paymentReceivedAt' | 'printedAt' | 'createdAt' | 'printedByPartnerId' | 'printedByPartnerIds' | 'partnerSplitSnapshot'
  >[];
  partners: Partner[];
  reserveBps: number;
  filamentAllowanceBps: number;
}): OrderRevenuePartnershipReport {
  const activePartners = input.partners.filter((p) => p.active).sort((a, b) => a.sort_order - b.sort_order);
  const byPartner = new Map<string, OrderRevenuePartnerRow>(
    activePartners.map((p) => [
      p.id,
      {
        partnerId: p.id,
        name: p.name,
        shareBps: p.share_bps,
        printedOrdersCount: 0,
        baseShareCents: 0,
        filamentAllowanceCents: 0,
        toReceiveCents: 0,
      },
    ]),
  );

  let totalReceivedCents = 0;
  let splitOrdersCount = 0;
  let splitRevenueCents = 0;
  let unassignedPaidCount = 0;
  let unassignedPaidCents = 0;
  let pendingOrdersCount = 0;
  let pendingOrdersCents = 0;
  let companyCents = 0;
  let filamentAllowanceCents = 0;

  for (const order of input.orders) {
    if (order.status === 'cancelled') continue;
    if (orderCompetencyMonth(order) !== input.month) continue;
    const orderCents = cents(order.total);

    if (order.paymentStatus !== 'paid') {
      pendingOrdersCount += 1;
      pendingOrdersCents += orderCents;
      continue;
    }

    totalReceivedCents += orderCents;
    let snapshot = order.partnerSplitSnapshot;
    const fallbackPartnerIds =
      order.printedByPartnerIds && order.printedByPartnerIds.length > 0
        ? order.printedByPartnerIds
        : order.printedByPartnerId
          ? [order.printedByPartnerId]
          : [];
    if (!snapshot && fallbackPartnerIds.length > 0 && fallbackPartnerIds.every((id) => byPartner.has(id))) {
      snapshot = splitOrderRevenue({
        totalCents: orderCents,
        partners: activePartners,
        reserveBps: input.reserveBps,
        filamentAllowanceBps: input.filamentAllowanceBps,
        printedByPartnerIds: fallbackPartnerIds,
        mode: 'order_revenue',
      });
    }

    if (!snapshot) {
      unassignedPaidCount += 1;
      unassignedPaidCents += orderCents;
      continue;
    }

    splitOrdersCount += 1;
    splitRevenueCents += snapshot.total_cents;
    companyCents += snapshot.company_cents;
    filamentAllowanceCents += snapshot.filament_allowance_cents;

    for (const line of snapshot.partners) {
      const existing = byPartner.get(line.partner_id) ?? {
        partnerId: line.partner_id,
        name: line.name,
        shareBps: line.share_bps,
        printedOrdersCount: 0,
        baseShareCents: 0,
        filamentAllowanceCents: 0,
        toReceiveCents: 0,
      };
      if (line.printed) existing.printedOrdersCount += 1;
      existing.baseShareCents += line.base_cents;
      existing.filamentAllowanceCents += line.filament_cents;
      existing.toReceiveCents += line.total_cents;
      byPartner.set(line.partner_id, existing);
    }
  }

  const partners = [...byPartner.values()];
  const dre: DreLine[] = [
    { key: 'revenue', label: 'Faturamento recebido com divisão', cents: splitRevenueCents, kind: 'revenue' },
    {
      key: 'filament',
      label: `Ajuda de custo de filamento (${input.filamentAllowanceBps / 100}% para quem imprimiu)`,
      cents: filamentAllowanceCents,
      kind: 'split',
    },
    {
      key: 'company',
      label: `Reserva da empresa (${input.reserveBps / 100}%)`,
      cents: companyCents,
      kind: 'split',
    },
    ...partners.map((p) => ({
      key: 'partner:' + p.partnerId,
      label: `Total de ${p.name} (cota ${p.shareBps / 100}% + filamento)`,
      cents: p.toReceiveCents,
      kind: 'split' as const,
    })),
  ];

  return {
    month: input.month,
    totalReceivedCents,
    splitOrdersCount,
    splitRevenueCents,
    unassignedPaidCount,
    unassignedPaidCents,
    pendingOrdersCount,
    pendingOrdersCents,
    companyCents,
    filamentAllowanceCents,
    partners,
    dre,
  };
}

/** Prévia por peça: como o lucro unitário se divide. */
export function splitUnitProfit(profitCents: number, partners: Partner[], reserveBps: number) {
  return {
    reserveCents: Math.round((profitCents * reserveBps) / 10000),
    partners: partners.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, cents: Math.round((profitCents * p.share_bps) / 10000) })),
  };
}

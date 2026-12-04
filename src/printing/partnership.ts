// shared_future / printing3d — regras puras do módulo Sociedade (sem I/O, testáveis com Node).
import type { FinancialEntry, InventoryItem, InventoryMovement } from '../types';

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
export type PartnershipSettings = { enabled: boolean; company_reserve_bps: number };
/** inventory_item_id -> partner_id. Itens ausentes são compartilhados. */
export type MaterialOwners = Record<string, string>;

export function shareTotals(partners: Pick<Partner, 'share_bps' | 'active'>[], reserveBps: number) {
  const partnersBps = partners.filter((p) => p.active).reduce((n, p) => n + (p.share_bps || 0), 0);
  const total = partnersBps + (reserveBps || 0);
  return { partnersBps, total, ok: total === 10000, over: total > 10000 };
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

/** Prévia por peça: como o lucro unitário se divide. */
export function splitUnitProfit(profitCents: number, partners: Partner[], reserveBps: number) {
  return {
    reserveCents: Math.round((profitCents * reserveBps) / 10000),
    partners: partners.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, cents: Math.round((profitCents * p.share_bps) / 10000) })),
  };
}

import type { CreditAccount, ServiceOrder } from '../services/commercialSuiteStore';
import type { Order } from '../types';

export type CashRegisterSalesSummary = {
  pix: number;
  cash: number;
  card: number;
  confirm: number;
  creditReceived: number;
  creditCount: number;
  serviceOrdersReceived: number;
  serviceOrdersCount: number;
  total: number;
  count: number;
};

const roundCents = (value: number): number => Math.round((Number(value) || 0) * 100) / 100;

/**
 * Summarizes paid storefront/counter orders, paid service orders and paid crediário installments
 * within an open or closed cash register session window.
 */
export function summarizeCashSessionSales(
  orders: Pick<Order, 'status' | 'paymentStatus' | 'paymentMethod' | 'paymentReceivedAt' | 'createdAt' | 'total'>[],
  creditAccounts: Pick<CreditAccount, 'installments'>[],
  openedAt: string,
  closedAt?: string,
  serviceOrders: Pick<ServiceOrder, 'status' | 'paid' | 'paidAt' | 'total'>[] = [],
): CashRegisterSalesSummary {
  const startMs = new Date(openedAt).getTime();
  const closedMs = closedAt ? new Date(closedAt).getTime() : 0;
  if (!Number.isFinite(startMs)) {
    return { pix: 0, cash: 0, card: 0, confirm: 0, creditReceived: 0, creditCount: 0, serviceOrdersReceived: 0, serviceOrdersCount: 0, total: 0, count: 0 };
  }

  const inWindow = (iso?: string): boolean => {
    if (!iso) return false;
    const ms = new Date(iso).getTime();
    if (!Number.isFinite(ms)) return false;
    return ms >= startMs && (!closedMs || ms <= closedMs);
  };

  const byMethod = { pix: 0, cash: 0, card: 0, confirm: 0 };
  let count = 0;
  for (const o of orders) {
    if (o.status === 'cancelled' || o.paymentStatus !== 'paid') continue;
    if (!inWindow(o.paymentReceivedAt || o.createdAt)) continue;
    byMethod[o.paymentMethod] = roundCents((byMethod[o.paymentMethod] || 0) + Number(o.total || 0));
    count += 1;
  }

  let creditReceived = 0;
  let creditCount = 0;
  for (const acc of creditAccounts) {
    for (const inst of acc.installments || []) {
      if (inst.status !== 'paid' || !inWindow(inst.paidAt)) continue;
      creditReceived = roundCents(creditReceived + Number(inst.amount || 0));
      creditCount += 1;
    }
  }

  let serviceOrdersReceived = 0;
  let serviceOrdersCount = 0;
  for (const os of serviceOrders) {
    if (os.status === 'cancelled' || !os.paid || !inWindow(os.paidAt)) continue;
    serviceOrdersReceived = roundCents(serviceOrdersReceived + Number(os.total || 0));
    serviceOrdersCount += 1;
  }

  const total = roundCents(byMethod.pix + byMethod.cash + byMethod.card + byMethod.confirm + creditReceived + serviceOrdersReceived);
  return {
    ...byMethod,
    creditReceived,
    creditCount,
    serviceOrdersReceived,
    serviceOrdersCount,
    total,
    count,
  };
}

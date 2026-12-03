import { getBusinessSegment, getStoreOnboardingStatus, type BusinessSegment } from '../segments/businessSegments';
import type { AnalyticsReport, PlatformStoreSummary } from '../types';

export type SegmentOverviewRow = {
  segment: BusinessSegment;
  label: string;
  totalStores: number;
  onlineStores: number;
  payingStores: number;
  trialStores: number;
  onboardingPending: number;
  mrr: number;
};

export type PlatformOverviewSummary = {
  totalStores: number;
  onlineStores: number;
  payingStores: number;
  trialStores: number;
  onboardingPending: number;
  mrr: number;
  bySegment: SegmentOverviewRow[];
};

const isPayingStore = (store: PlatformStoreSummary, todayIso: string): boolean =>
  store.planCode !== 'DEMO' &&
  store.subscriptionStatus === 'active' &&
  store.accessStatus === 'online' &&
  store.billingMode !== 'complimentary' &&
  !(store.billingMode === 'introductory' && Boolean(store.introFirstChargeOn) && (store.introFirstChargeOn as string) > todayIso);

export function buildPlatformSegmentOverview(
  stores: PlatformStoreSummary[],
  todayIso = new Date().toISOString().slice(0, 10),
): PlatformOverviewSummary {
  const map = new Map<BusinessSegment, SegmentOverviewRow>();
  let onlineStores = 0;
  let payingStores = 0;
  let trialStores = 0;
  let onboardingPending = 0;
  let mrr = 0;

  for (const store of stores) {
    const profile = getBusinessSegment(store.businessSegment);
    const row = map.get(profile.id) || {
      segment: profile.id,
      label: profile.label,
      totalStores: 0,
      onlineStores: 0,
      payingStores: 0,
      trialStores: 0,
      onboardingPending: 0,
      mrr: 0,
    };

    const online = store.accessStatus === 'online';
    const paying = isPayingStore(store, todayIso);
    const trial = store.subscriptionStatus === 'trial';
    const pending = getStoreOnboardingStatus(store).pending;
    const revenue = paying ? Number(store.billingAmount || 0) : 0;

    row.totalStores += 1;
    if (online) { row.onlineStores += 1; onlineStores += 1; }
    if (paying) { row.payingStores += 1; payingStores += 1; row.mrr += revenue; mrr += revenue; }
    if (trial) { row.trialStores += 1; trialStores += 1; }
    if (pending) { row.onboardingPending += 1; onboardingPending += 1; }

    map.set(profile.id, row);
  }

  const bySegment = [...map.values()].sort(
    (a, b) => b.totalStores - a.totalStores || b.mrr - a.mrr || a.label.localeCompare(b.label, 'pt-BR'),
  );

  return {
    totalStores: stores.length,
    onlineStores,
    payingStores,
    trialStores,
    onboardingPending,
    mrr,
    bySegment,
  };
}

export function mergeAnalyticsReports(reports: AnalyticsReport[], from: string, to: string): AnalyticsReport {
  const totals = reports.reduce(
    (acc, item) => ({
      storefrontSessions: acc.storefrontSessions + item.storefrontSessions,
      productViews: acc.productViews + item.productViews,
      productViewSessions: acc.productViewSessions + item.productViewSessions,
      addToCartSessions: acc.addToCartSessions + item.addToCartSessions,
      checkoutSessions: acc.checkoutSessions + item.checkoutSessions,
      orderSessions: acc.orderSessions + item.orderSessions,
      orders: acc.orders + item.orders,
      whatsappClicks: acc.whatsappClicks + item.whatsappClicks,
      revenue: acc.revenue + item.revenue,
    }),
    {
      storefrontSessions: 0,
      productViews: 0,
      productViewSessions: 0,
      addToCartSessions: 0,
      checkoutSessions: 0,
      orderSessions: 0,
      orders: 0,
      whatsappClicks: 0,
      revenue: 0,
    },
  );

  const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
  const topProducts = reports
    .flatMap((item) => item.topProducts)
    .sort((a, b) => b.views - a.views || b.soldUnits - a.soldUnits)
    .slice(0, 15);
  const viewedNotSold = reports
    .flatMap((item) => item.viewedNotSold)
    .sort((a, b) => b.views - a.views)
    .slice(0, 15);

  return {
    from,
    to,
    ...totals,
    conversionRate: pct(totals.orderSessions, totals.storefrontSessions),
    cartAbandonmentRate: pct(Math.max(0, totals.addToCartSessions - totals.orderSessions), totals.addToCartSessions),
    checkoutAbandonmentRate: pct(Math.max(0, totals.checkoutSessions - totals.orderSessions), totals.checkoutSessions),
    whatsappRate: pct(totals.whatsappClicks, totals.storefrontSessions),
    averageTicket: totals.orders > 0 ? totals.revenue / totals.orders : 0,
    topProducts,
    viewedNotSold,
  };
}

import type { PlatformEventLog } from '../services/interactionTelemetry';

export type DiagnosticPeriod = 'all' | '24h' | '7d' | '30d';

export type RecurringFailure = {
  signature: string;
  action: string;
  errorCode: string;
  errorMessage: string;
  count: number;
  affectedStores: number;
  lastSeenAt: string;
  sampleCorrelationId?: string;
};

const PERIOD_MS: Record<Exclude<DiagnosticPeriod, 'all'>, number> = {
  '24h': 86_400_000,
  '7d': 7 * 86_400_000,
  '30d': 30 * 86_400_000,
};

export function filterEventsByPeriod(
  events: PlatformEventLog[],
  period: DiagnosticPeriod,
  nowMs = Date.now(),
): PlatformEventLog[] {
  if (period === 'all') return events;
  const cutoff = nowMs - PERIOD_MS[period];
  return events.filter((event) => {
    const ts = new Date(event.createdAt).getTime();
    return Number.isFinite(ts) && ts >= cutoff;
  });
}

export function paginateItems<T>(items: T[], page: number, pageSize: number): {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
} {
  const safeSize = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(items.length / safeSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const start = (currentPage - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    page: currentPage,
    pageCount,
    total: items.length,
  };
}

export function buildRecurringFailures(events: PlatformEventLog[]): RecurringFailure[] {
  const groups = new Map<string, {
    action: string;
    errorCode: string;
    errorMessage: string;
    count: number;
    stores: Set<string>;
    lastSeenAt: string;
    sampleCorrelationId?: string;
  }>();

  for (const event of events) {
    if (event.result !== 'error') continue;
    const errorCode = (event.errorCode || '').trim();
    const errorMessage = (event.errorMessage || '').trim();
    const resource = event.action === 'admin_request_failed' ? errorMessage.split(' · ')[0] : '';
    const signature = JSON.stringify([event.action, event.route, errorCode || errorMessage || 'unknown', resource]);
    const existing = groups.get(signature);
    const storeKey = event.storeId;

    if (!existing) {
      groups.set(signature, {
        action: event.action,
        errorCode,
        errorMessage,
        count: 1,
        stores: new Set(storeKey ? [storeKey] : []),
        lastSeenAt: event.createdAt,
        sampleCorrelationId: event.correlationId,
      });
    } else {
      existing.count += 1;
      if (storeKey) existing.stores.add(storeKey);
      if (new Date(event.createdAt).getTime() > new Date(existing.lastSeenAt).getTime()) {
        existing.lastSeenAt = event.createdAt;
      }
      if (!existing.sampleCorrelationId && event.correlationId) {
        existing.sampleCorrelationId = event.correlationId;
      }
    }
  }

  return [...groups.entries()]
    .map(([signature, value]) => ({
      signature,
      action: value.action,
      errorCode: value.errorCode,
      errorMessage: value.errorMessage,
      count: value.count,
      affectedStores: value.stores.size,
      lastSeenAt: value.lastSeenAt,
      sampleCorrelationId: value.sampleCorrelationId,
    }))
    .sort((a, b) => b.count - a.count || b.affectedStores - a.affectedStores || new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime());
}

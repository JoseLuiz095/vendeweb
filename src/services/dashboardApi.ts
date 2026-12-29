import { requestFailureReporter } from '../lib/requestDiagnostics';
import { isDemoMode } from '../lib/config';
import { restFetch } from '../lib/supabaseRest';

// shared_future: a lista de pedidos do painel é limitada; totais vêm do banco.
export type DashboardMetrics = {
  timezone: string;
  asOf: string;
  ordersTotal: number;
  cancelledOrders: number;
  ordersToday: number;
  pendingPayments: number;
  pendingAmount: number;
  processingOrders: number;
  scheduledToday: number;
  paidOrders: number;
  totalReceived: number;
  receivedToday: number;
  receivedTodayCount: number;
  receiptsToReview: number;
  receiptsToReviewAmount: number;
};

const numericFields: Array<keyof Omit<DashboardMetrics, 'timezone' | 'asOf'>> = [
  'ordersTotal', 'cancelledOrders', 'ordersToday', 'pendingPayments', 'pendingAmount',
  'processingOrders', 'scheduledToday', 'paidOrders', 'totalReceived', 'receivedToday', 'receivedTodayCount', 'receiptsToReview', 'receiptsToReviewAmount',
];

const metricsInFlight = new Map<string, Promise<DashboardMetrics>>();

export const dashboardApi = {
  async getMetrics(storeId: string): Promise<DashboardMetrics> {
    if (isDemoMode) throw new Error('Indicadores financeiros exigem dados reais do servidor.');
    const pending = metricsInFlight.get(storeId);
    if (pending) return pending;

    const request = (async () => {
      const reportInvalid = requestFailureReporter('rpc/food_dashboard_metrics_v1', 'POST', {p_store_id: storeId});
      const payload = await restFetch<DashboardMetrics>('rpc/food_dashboard_metrics_v1', {
        method: 'POST', body: { p_store_id: storeId },
      });
      if (!payload || typeof payload.timezone !== 'string' || !payload.timezone ||
          typeof payload.asOf !== 'string' || !Number.isFinite(Date.parse(payload.asOf)) ||
          numericFields.some((field) => typeof payload[field] !== 'number' || !Number.isFinite(payload[field]) || payload[field] < 0)) {
        const error = new Error('O servidor retornou indicadores incompletos; tente atualizar o painel.');
        reportInvalid({code: 'INVALID_RESPONSE'});
        throw error;
      }
      return payload;
    })().finally(() => {
      if (metricsInFlight.get(storeId) === request) metricsInFlight.delete(storeId);
    });

    metricsInFlight.set(storeId, request);
    return request;
  },
};

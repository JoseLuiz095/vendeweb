// core: technical failures only. Never include query values, bodies or server messages.
export const REQUEST_FAILURE_EVENT = 'vendeweb:request-failure';
let selectedStore: string | undefined;
export const setDiagnosticStore = (storeId?: string) => { selectedStore = storeId; };
export const getDiagnosticStore = () => typeof window !== 'undefined' && /^\/admin(?:\/|-master(?:\/|$)|$)/.test(window.location.pathname) ? selectedStore : undefined;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type RequestFailure = { action: string; storeId?: string; route: string; errorCode: string; errorMessage: string };

export function requestFailureReporter(path: string, method: string, body?: unknown) {
  const route = typeof window === 'undefined' ? '' : window.location.pathname;
  const resource = path.split('?')[0];
  if (!/^\/admin(?:\/|-master(?:\/|$)|$)/.test(route) ||
      !/^(?:rpc\/)?food_[a-z0-9_]+$/.test(resource) || resource === 'rpc/food_log_platform_event_v1') return () => {};
  const input = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const filter = new URLSearchParams(path.split('?')[1]).get('store_id')?.replace(/^eq\./, '');
  const explicit = input.p_store_id ?? input.p_store ?? input.store_id ?? filter;
  const storeId = typeof explicit === 'string' && uuid.test(explicit) ? explicit : selectedStore;
  return (error: unknown) => {
    try {
      const info = error as {status?: number; code?: string};
      const status = Number.isInteger(info?.status) ? info.status : undefined;
      const code = /^(?:PGRST\d{3}|INVALID_RESPONSE|[0-9A-Z]{5})$/.test(info?.code || '') ? info.code! : status ? String(status) : 'NETWORK_ERROR';
      const detail: RequestFailure = {action: 'admin_request_failed', route, storeId, errorCode: code,
        errorMessage: `${method} ${resource} · ${code === 'INVALID_RESPONSE' ? 'Resposta incompatível' : status ? `HTTP ${status}` : 'Falha de rede ou sessão'}`};
      window.dispatchEvent(new CustomEvent(REQUEST_FAILURE_EVENT, {detail}));
    } catch { /* Diagnostics must never alter the original operation. */ }
  };
}

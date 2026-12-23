import { REQUEST_FAILURE_EVENT, getDiagnosticStore, type RequestFailure } from '../lib/requestDiagnostics';
import packageJson from '../../package.json';
import { isDemoMode } from '../lib/config';
import { restFetch } from '../lib/supabaseRest';

export type PlatformEventResult = 'started' | 'success' | 'error' | 'warning';
export type PlatformEventKind = 'interaction' | 'audit';

export type PlatformEventLog = {
  id: string;
  createdAt: string;
  kind: PlatformEventKind;
  action: string;
  result: PlatformEventResult;
  route: string;
  storeId?: string;
  storeName?: string;
  durationMs?: number;
  errorCode?: string;
  errorMessage?: string;
  appVersion?: string;
  correlationId?: string;
};

type RecordEventInput = {
  action: string;
  result: PlatformEventResult;
  kind?: PlatformEventKind;
  storeId?: string;
  durationMs?: number;
  errorCode?: string;
  errorMessage?: string;
  correlationId?: string;
  route?: string;
};

const VERSION = packageJson.version;
let globalInstalled = false;

const sanitize = (value?: string) => (value || '')
  .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
  .replace(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/g, '[token-redacted]')
  .slice(0, 500);

const correlationId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

export const recordPlatformEvent = async (input: RecordEventInput): Promise<void> => {
  if (isDemoMode) return;
  try {
    await restFetch<unknown>('rpc/food_log_platform_event_v1', {
      method: 'POST',
      body: {
        p_store_id: input.storeId || null,
        p_kind: input.kind || 'interaction',
        p_action: input.action.slice(0, 120),
        p_result: input.result,
        p_route: (input.route ?? (typeof window !== 'undefined' ? window.location.pathname : '')).split(/[?#]/)[0].slice(0, 240),
        p_duration_ms: input.durationMs == null ? null : Math.max(0, Math.round(input.durationMs)),
        p_error_code: sanitize(input.errorCode),
        p_error_message: sanitize(input.errorMessage),
        p_app_version: VERSION,
        p_correlation_id: input.correlationId || null,
      },
      keepalive: true,
    });
  } catch {
    // Telemetria nunca deve bloquear a operação principal.
  }
};

export const trackInteraction = async <T>(
  action: string,
  operation: () => Promise<T>,
  options: { storeId?: string; successKind?: PlatformEventKind } = {},
): Promise<T> => {
  const startedAt = performance.now();
  const id = correlationId();
  void recordPlatformEvent({ action, result: 'started', storeId: options.storeId, correlationId: id });
  try {
    const result = await operation();
    void recordPlatformEvent({
      action,
      result: 'success',
      kind: options.successKind || 'interaction',
      storeId: options.storeId,
      correlationId: id,
      durationMs: performance.now() - startedAt,
    });
    return result;
  } catch (error) {
    void recordPlatformEvent({
      action,
      result: 'error',
      storeId: options.storeId,
      correlationId: id,
      durationMs: performance.now() - startedAt,
      errorCode: error instanceof Error ? error.name : 'UNKNOWN_ERROR',
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};

const isStaleChunkMessage = (msg: string) =>
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg);

const classifyGlobalError = (error: unknown, fallbackCode: string, fallbackMessage: string) => {
  const message = error instanceof Error ? error.message : fallbackMessage;
  if (isStaleChunkMessage(message)) {
    return {
      errorCode: 'CHUNK_LOAD_STALE',
      errorMessage: 'Versão desatualizada no navegador ao abrir tela; recarregue a página.',
    };
  }
  return {
    errorCode: error instanceof Error ? error.name : fallbackCode,
    errorMessage: message,
  };
};

export const installGlobalInteractionTelemetry = () => {
  if (globalInstalled || typeof window === 'undefined') return;
  globalInstalled = true;

  const recent = new Map<string, number>();
  window.addEventListener(REQUEST_FAILURE_EVENT, (event) => {
    const failure = (event as CustomEvent<RequestFailure>).detail;
    const key = JSON.stringify([failure.storeId, failure.route, failure.errorCode, failure.errorMessage]);
    const now = Date.now();
    const previous = recent.get(key);
    if (previous !== undefined && now - previous < 30_000) return;
    for (const [id, at] of recent) if (now - at >= 30_000) recent.delete(id);
    if (recent.size >= 100) return;
    recent.set(key, now);
    void recordPlatformEvent({...failure, result: 'error'});
  });

  window.addEventListener('error', (event) => {
    const classified = classifyGlobalError(event.error, 'WINDOW_ERROR', event.message);
    void recordPlatformEvent({
      action: 'window_error',
      storeId: getDiagnosticStore(),
      result: 'error',
      ...classified,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const classified = classifyGlobalError(reason, 'UNHANDLED_REJECTION', String(reason));
    void recordPlatformEvent({
      action: 'unhandled_promise_rejection',
      storeId: getDiagnosticStore(),
      result: 'error',
      ...classified,
    });
  });
};

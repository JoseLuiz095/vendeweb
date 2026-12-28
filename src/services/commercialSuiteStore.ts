import { useEffect, useState } from 'react';
import { isDemoMode, isSupabaseConfigured } from '../lib/config';
import { restFetch, SupabaseHttpError } from '../lib/supabaseRest';
import { createId } from '../utils/id';

export type CashMovement = {
  id: string;
  kind: 'opening' | 'supply' | 'bleed';
  amount: number;
  note: string;
  createdAt: string;
};

export type CashRegisterSession = {
  id: string;
  status: 'open' | 'closed';
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  movements: CashMovement[];
  expectedByMethod?: Record<string, number>;
  countedCash?: number;
  difference?: number;
  closingNote?: string;
};

export type ExchangeVoucher = {
  id: string;
  code: string;
  customerName: string;
  customerPhone?: string;
  originalOrderNumber?: number;
  returnedItems: string[];
  newItems: string[];
  creditAmount: number;
  remainingAmount: number;
  status: 'active' | 'used';
  createdAt: string;
};

export type ServiceOrderStatus =
  | 'received'
  | 'analyzing'
  | 'awaiting_part'
  | 'repairing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export type ServiceOrderItem = {
  productId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
};

export type ServiceOrder = {
  id: string;
  number: string;
  status: ServiceOrderStatus;
  customerName: string;
  customerPhone?: string;
  customerDoc?: string;
  equipment: string;
  brand?: string;
  imeiOrSerial?: string;
  devicePassword?: string;
  accessoriesLeft?: string;
  defect: string;
  diagnosis?: string;
  items: ServiceOrderItem[];
  laborCost: number;
  discount: number;
  total: number;
  warrantyDays: number;
  acceptedQuoteId?: string;
  responsible?: string;
  serviceDueDate?: string;
  checklist?: Record<'scope' | 'execution' | 'delivery', boolean>;
  paid?: boolean;
  paidAt?: string;
  paymentMethod?: 'pix' | 'cash' | 'card';
  deliveredAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type CommercialQuote = {
  id: string;
  number: string;
  segmentKind: 'general' | 'vidracaria' | 'serralheria';
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  validUntil?: string;
  serviceDueDate?: string;
  serviceAcceptedAt?: string;
  revisesQuoteId?: string;
  items: Array<{ productId?: string; name: string; details?: string; quantity: number; unitPrice: number; total: number }>;
  discount: number;
  total: number;
  paymentTerms?: string;
  notes?: string;
  status: 'open' | 'approved' | 'converted';
  convertedOrderId?: string;
  convertedServiceOrderNumber?: string;
  createdAt: string;
};

export type CreditInstallment = {
  number: number;
  dueDate: string;
  amount: number;
  status: 'pending' | 'paid';
  paidAt?: string;
  paymentMethod?: 'pix' | 'cash' | 'card';
};

export type CreditAccount = {
  id: string;
  contractNumber: string;
  customerName: string;
  customerPhone?: string;
  customerDoc?: string;
  creditLimit?: number;
  totalAmount: number;
  downPayment: number;
  installments: CreditInstallment[];
  notes?: string;
  createdAt: string;
  importBatchId?: string;
};

export type WorkAgendaItem = {
  id: string;
  kind: 'medicao' | 'instalacao' | 'manutencao' | 'visita' | 'entrega';
  title: string;
  customerName: string;
  customerPhone?: string;
  address: string;
  scheduledAt: string;
  assignee?: string;
  status: 'scheduled' | 'done' | 'cancelled';
  notes?: string;
};

export type ProductCatalogMeta = {
  productId: string;
  sku?: string;
  ean?: string;
  location?: string;
  application?: string;
  gradeSummary?: string;
};

export type NfeImportHistoryEntry = {
  id: string;
  chaveAcesso: string;
  numero: string;
  fornecedorNome: string;
  fornecedorCnpj: string;
  importedAt: string;
  undone?: boolean;
  partial?: boolean;
  items: Array<{ nItem?: number; productId: string; productName: string; addedUnits: number; unitCost: number; reversed?: boolean }>;
};

export type SellerProfile = {
  id: string;
  name: string;
  commissionPercent: number;
  active: boolean;
};

export type SellerSaleRecord = {
  id: string;
  sellerId: string;
  orderNumber: number;
  total: number;
  commissionAmount: number;
  createdAt: string;
};

export type CustomerExtraProfile = {
  id: string;
  name: string;
  phone?: string;
  doc?: string;
  birthDate?: string;
  creditLimit?: number;
  importBatchId?: string;
};

export type FixedExpenseTemplate = {
  id: string;
  description: string;
  amount: number;
  dueDay: number;
  categoryName?: string;
  active: boolean;
};

export type StoreNote = {
  id: string;
  author: string;
  text: string;
  createdAt: string;
};

export type CommercialSuiteData = {
  tablesCount: number;
  cashSession: CashRegisterSession | null;
  cashHistory: CashRegisterSession[];
  vouchers: ExchangeVoucher[];
  serviceOrders: ServiceOrder[];
  quotes: CommercialQuote[];
  creditAccounts: CreditAccount[];
  agenda: WorkAgendaItem[];
  productMeta: Record<string, ProductCatalogMeta>;
  nfeSupplierLinks: Record<string, string>;
  nfeHistory: NfeImportHistoryEntry[];
  sellers: SellerProfile[];
  sellerSales: SellerSaleRecord[];
  customers: CustomerExtraProfile[];
  fixedExpenses: FixedExpenseTemplate[];
  notes: StoreNote[];
  tableClosedAt: Record<string, string>;
  /** Regras de automação sincronizadas entre aparelhos (somente enabled/threshold/template). */
  automationRules: Record<string, { enabled?: boolean; threshold?: number; template?: string }>;
};

const emptySuite = (): CommercialSuiteData => ({
  tablesCount: 15,
  cashSession: null,
  cashHistory: [],
  vouchers: [],
  serviceOrders: [],
  quotes: [],
  creditAccounts: [],
  agenda: [],
  productMeta: {},
  nfeSupplierLinks: {},
  nfeHistory: [],
  sellers: [],
  sellerSales: [],
  customers: [],
  fixedExpenses: [],
  notes: [],
  tableClosedAt: {},
  automationRules: {},
});

const storageKey = (storeId: string) => `vendeweb_commercial_suite_v1:${storeId}`;
const revKey = (storeId: string) => `vendeweb_commercial_suite_rev_v1:${storeId}`;
const baseKey = (storeId: string) => `vendeweb_commercial_suite_base_v1:${storeId}`;
const SUITE_EVENT = 'vendeweb:commercial-suite-updated';
const syncTimers = new Map<string, number>();

const eqJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function mergeById<T extends { id: string; updatedAt?: string }>(base: T[], remote: T[], local: T[]): T[] {
  const baseMap = new Map(base.map((i) => [i.id, i]));
  const remoteMap = new Map(remote.map((i) => [i.id, i]));
  const localMap = new Map(local.map((i) => [i.id, i]));
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const item of [...local, ...remote]) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      ids.push(item.id);
    }
  }
  const result: T[] = [];
  for (const id of ids) {
    const b = baseMap.get(id);
    const r = remoteMap.get(id);
    const l = localMap.get(id);
    if (l && r) {
      if (!b || eqJson(b, r)) result.push(l);
      else if (eqJson(b, l)) result.push(r);
      else if (l.updatedAt && r.updatedAt) result.push(l.updatedAt >= r.updatedAt ? l : r);
      else result.push(l);
    } else if (l && !r) {
      if (!b) result.push(l); // criado localmente
    } else if (r && !l) {
      if (!b) result.push(r); // criado remotamente
    }
  }
  return result;
}

function mergeRecord<T>(base: Record<string, T>, remote: Record<string, T>, local: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = { ...remote };
  for (const [k, v] of Object.entries(local)) {
    if (!(k in base) || !eqJson(base[k], v)) out[k] = v;
  }
  for (const k of Object.keys(base)) {
    if (!(k in local) && eqJson(base[k], remote[k])) delete out[k];
  }
  return out;
}

export function mergeCommercialSuites(
  base: CommercialSuiteData,
  remote: CommercialSuiteData,
  local: CommercialSuiteData,
): CommercialSuiteData {
  return {
    tablesCount: local.tablesCount !== base.tablesCount ? local.tablesCount : remote.tablesCount,
    cashSession: !eqJson(local.cashSession, base.cashSession) ? local.cashSession : remote.cashSession,
    cashHistory: mergeById(base.cashHistory, remote.cashHistory, local.cashHistory),
    vouchers: mergeById(base.vouchers, remote.vouchers, local.vouchers),
    serviceOrders: mergeById(base.serviceOrders, remote.serviceOrders, local.serviceOrders).map((order) => {
      const accepted = remote.serviceOrders.find((entry) => entry.id === order.id && entry.acceptedQuoteId);
      return accepted && accepted.acceptedQuoteId !== order.acceptedQuoteId ? accepted : order;
    }),
    quotes: mergeById(base.quotes, remote.quotes, local.quotes).map((quote) =>
      remote.quotes.find((entry) => entry.id === quote.id && entry.serviceAcceptedAt) ?? quote),
    creditAccounts: mergeById(base.creditAccounts, remote.creditAccounts, local.creditAccounts),
    agenda: mergeById(base.agenda, remote.agenda, local.agenda),
    productMeta: mergeRecord(base.productMeta, remote.productMeta, local.productMeta),
    nfeSupplierLinks: mergeRecord(base.nfeSupplierLinks, remote.nfeSupplierLinks, local.nfeSupplierLinks),
    nfeHistory: mergeById(base.nfeHistory, remote.nfeHistory, local.nfeHistory),
    sellers: mergeById(base.sellers, remote.sellers, local.sellers),
    sellerSales: mergeById(base.sellerSales, remote.sellerSales, local.sellerSales),
    customers: mergeById(base.customers, remote.customers, local.customers),
    fixedExpenses: mergeById(base.fixedExpenses, remote.fixedExpenses, local.fixedExpenses),
    notes: mergeById(base.notes, remote.notes, local.notes),
    tableClosedAt: mergeRecord(base.tableClosedAt || {}, remote.tableClosedAt || {}, local.tableClosedAt || {}),
    automationRules: mergeRecord(base.automationRules || {}, remote.automationRules || {}, local.automationRules || {}),
  };
}

const getKnownRevision = (storeId: string): number => {
  try {
    const raw = window.localStorage.getItem(revKey(storeId));
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
  } catch {
    return 0;
  }
};

const loadBaseSuite = (storeId: string): CommercialSuiteData => {
  try {
    const raw = window.localStorage.getItem(baseKey(storeId));
    if (!raw) return emptySuite();
    return { ...emptySuite(), ...(JSON.parse(raw) as Partial<CommercialSuiteData>) };
  } catch {
    return emptySuite();
  }
};

const saveSyncMeta = (storeId: string, revision: number, baseData: CommercialSuiteData) => {
  try {
    window.localStorage.setItem(revKey(storeId), String(revision));
    window.localStorage.setItem(baseKey(storeId), JSON.stringify(baseData));
  } catch {
    /* storage indisponível */
  }
};

const notifySuiteListeners = (storeId: string) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SUITE_EVENT, { detail: { storeId } }));
};

const hasMeaningfulData = (data: CommercialSuiteData): boolean => {
  const base = emptySuite();
  return (
    data.tablesCount !== base.tablesCount ||
    data.cashSession !== null ||
    data.cashHistory.length > 0 ||
    data.vouchers.length > 0 ||
    data.serviceOrders.length > 0 ||
    data.quotes.length > 0 ||
    data.creditAccounts.length > 0 ||
    data.agenda.length > 0 ||
    Object.keys(data.productMeta).length > 0 ||
    Object.keys(data.nfeSupplierLinks).length > 0 ||
    data.nfeHistory.length > 0 ||
    data.sellers.length > 0 ||
    data.sellerSales.length > 0 ||
    data.customers.length > 0 ||
    data.fixedExpenses.length > 0 ||
    data.notes.length > 0 ||
    Object.keys(data.automationRules || {}).length > 0
  );
};

export function loadCommercialSuite(storeId: string): CommercialSuiteData {
  if (!storeId || typeof window === 'undefined') return emptySuite();
  try {
    const raw = window.localStorage.getItem(storageKey(storeId));
    if (!raw) return emptySuite();
    const parsed = JSON.parse(raw) as Partial<CommercialSuiteData>;
    return { ...emptySuite(), ...parsed };
  } catch {
    return emptySuite();
  }
}

const pushCommercialSuiteToServer = (storeId: string, data: CommercialSuiteData): void => {
  if (!storeId || typeof window === 'undefined' || isDemoMode || !isSupabaseConfigured) return;
  const prev = syncTimers.get(storeId);
  if (prev) window.clearTimeout(prev);
  const timer = window.setTimeout(() => {
    syncTimers.delete(storeId);
    const isMissingSuiteRpc = (err: unknown) => err instanceof SupabaseHttpError && (err.status === 404 || err.details === 'PGRST202');
    const expectedRev = getKnownRevision(storeId);
    void restFetch<{ revision?: number }>('rpc/food_commercial_suite_save_v2', {
      method: 'POST',
      body: { p_store: storeId, p_payload: data, p_expected_revision: expectedRev },
      ignoreDiagnostics: isMissingSuiteRpc,
    })
      .then((res) => {
        if (res && typeof res === 'object' && !Array.isArray(res) && typeof res.revision === 'number') {
          saveSyncMeta(storeId, res.revision, data);
        }
      })
      .catch(async (err) => {
        const isConflict = err instanceof SupabaseHttpError && (err.details === '40001' || /Conflito de revisão/i.test(err.message));
        if (isConflict) {
          try {
            const remoteRes = await restFetch<{ revision?: number; payload?: Partial<CommercialSuiteData> }>(
              'rpc/food_commercial_suite_get_v1',
              { method: 'POST', body: { p_store: storeId } },
            );
            if (remoteRes && typeof remoteRes === 'object' && !Array.isArray(remoteRes)) {
              const remoteSuite = { ...emptySuite(), ...(remoteRes.payload || {}) };
              const remoteRev = typeof remoteRes.revision === 'number' ? remoteRes.revision : 0;
              const merged = mergeCommercialSuites(loadBaseSuite(storeId), remoteSuite, loadCommercialSuite(storeId));
              window.localStorage.setItem(storageKey(storeId), JSON.stringify(merged));
              saveSyncMeta(storeId, remoteRev, remoteSuite);
              notifySuiteListeners(storeId);
              const retryRes = await restFetch<{ revision?: number }>('rpc/food_commercial_suite_save_v2', {
                method: 'POST',
                body: { p_store: storeId, p_payload: merged, p_expected_revision: remoteRev },
              });
              if (retryRes && typeof retryRes === 'object' && typeof retryRes.revision === 'number') {
                saveSyncMeta(storeId, retryRes.revision, merged);
              }
            }
          } catch {
            /* mantém cache local */
          }
          return;
        }
        const missingV2 = err instanceof SupabaseHttpError && (err.status === 404 || err.details === 'PGRST202');
        if (missingV2) {
          void restFetch('rpc/food_commercial_suite_save_v1', {
            method: 'POST',
            body: { p_store: storeId, p_payload: data },
          }).catch(() => {});
        }
      });
  }, 350);
  syncTimers.set(storeId, timer);
};

export async function syncCommercialSuiteFromServer(storeId: string): Promise<CommercialSuiteData> {
  let local = loadCommercialSuite(storeId);
  if (!storeId || typeof window === 'undefined' || isDemoMode || !isSupabaseConfigured) return local;
  try {
    const res = await restFetch<{ revision?: number; payload?: Partial<CommercialSuiteData> }>(
      'rpc/food_commercial_suite_get_v1',
      {
        method: 'POST',
        body: { p_store: storeId },
        ignoreDiagnostics: (err) => err instanceof SupabaseHttpError && (err.status === 404 || err.details === 'PGRST202'),
      },
    );
    if (!res || typeof res !== 'object' || Array.isArray(res)) return local;
    local = loadCommercialSuite(storeId);
    if ((res.revision ?? 0) < getKnownRevision(storeId)) return local;
    const serverPayload = res.payload && typeof res.payload === 'object' && !Array.isArray(res.payload)
      ? res.payload
      : {};
    const remoteRev = typeof res.revision === 'number' ? res.revision : 0;
    if (Object.keys(serverPayload).length > 0) {
      const remoteSuite = { ...emptySuite(), ...serverPayload };
      const merged = mergeCommercialSuites(loadBaseSuite(storeId), remoteSuite, local);
      window.localStorage.setItem(storageKey(storeId), JSON.stringify(merged));
      saveSyncMeta(storeId, remoteRev, remoteSuite);
      notifySuiteListeners(storeId);
      if (!eqJson(merged, remoteSuite)) {
        pushCommercialSuiteToServer(storeId, merged);
      }
      return merged;
    }
    saveSyncMeta(storeId, remoteRev, emptySuite());
    if (remoteRev === 0 && hasMeaningfulData(local)) {
      pushCommercialSuiteToServer(storeId, local);
    }
  } catch {
    /* Mantém cache local se RPC ainda não estiver disponível no ambiente */
  }
  return local;
}

export async function acceptServiceQuote(storeId: string, quote: CommercialQuote, responsible: string) {
  const result = await restFetch<{ number: string; payload: Partial<CommercialSuiteData>; revision: number }>(
    'rpc/food_service_accept_quote_v1', {
      method: 'POST',
      body: { p_store: storeId, p_quote: quote, p_responsible: responsible },
    },
  );
  if (!result || Array.isArray(result) || !result.payload || !result.number) {
    throw new Error('Não foi possível conferir o aceite. Tente novamente.');
  }
  const server = { ...emptySuite(), ...result.payload };
  const merged = mergeCommercialSuites(loadBaseSuite(storeId), server, loadCommercialSuite(storeId));
  saveSyncMeta(storeId, result.revision, server);
  const pending = syncTimers.get(storeId);
  if (pending) window.clearTimeout(pending);
  syncTimers.delete(storeId);
  window.localStorage.setItem(storageKey(storeId), JSON.stringify(merged));
  notifySuiteListeners(storeId);
  if (!eqJson(merged, server)) pushCommercialSuiteToServer(storeId, merged);
  return result.number;
}

export function saveCommercialSuite(storeId: string, data: CommercialSuiteData): void {
  if (!storeId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(storeId), JSON.stringify(data));
    notifySuiteListeners(storeId);
    pushCommercialSuiteToServer(storeId, data);
  } catch {
    /* storage indisponível */
  }
}

export function updateCommercialSuite(
  storeId: string,
  updater: (current: CommercialSuiteData) => CommercialSuiteData,
): CommercialSuiteData {
  const next = updater(loadCommercialSuite(storeId));
  saveCommercialSuite(storeId, next);
  return next;
}

export function useCommercialSuite(storeId: string) {
  const [suite, setSuite] = useState<CommercialSuiteData>(() => loadCommercialSuite(storeId));

  useEffect(() => {
    setSuite(loadCommercialSuite(storeId));
    let active = true;
    void syncCommercialSuiteFromServer(storeId).then((synced) => { if (active) setSuite(synced); });
    const onUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ storeId?: string }>).detail;
      if (!detail?.storeId || detail.storeId === storeId) {
        setSuite(loadCommercialSuite(storeId));
      }
    };
    window.addEventListener(SUITE_EVENT, onUpdate);
    return () => { active = false; window.removeEventListener(SUITE_EVENT, onUpdate); };
  }, [storeId]);

  const update = (updater: (current: CommercialSuiteData) => CommercialSuiteData) => {
    const next = updateCommercialSuite(storeId, updater);
    setSuite(next);
    return next;
  };

  return [suite, update] as const;
}

export function nextSequentialCode(prefix: string, existingCount: number): string {
  return `${prefix}${String(existingCount + 1).padStart(4, '0')}`;
}

export function createVoucherCode(): string {
  return `VT-${createId().slice(0, 6).toUpperCase()}`;
}

export type CommercialReceiveInput = {
  originKind: 'service_order' | 'credit_installment';
  originId: string;
  installmentNumber?: number;
  amount: number;
  method: 'pix' | 'cash' | 'card';
  day?: string;
};

/**
 * Atomically marks a Service Order or Credit Installment as paid and creates
 * the corresponding income entry in `food_financial_entries` via `food_commercial_receive_v1`.
 */
export async function receiveCommercialOrigin(
  storeId: string,
  input: CommercialReceiveInput,
): Promise<{ suite: CommercialSuiteData; idempotent: boolean; financialEntryId?: string }> {
  const paidAt = new Date().toISOString();
  const day = input.day || paidAt.slice(0, 10);
  if (isDemoMode || !isSupabaseConfigured) {
    const suite = updateCommercialSuite(storeId, (cur) => {
      if (input.originKind === 'service_order') {
        return {
          ...cur,
          serviceOrders: cur.serviceOrders.map((os) =>
            os.id === input.originId
              ? { ...os, paid: true, paidAt, paymentMethod: input.method, updatedAt: paidAt }
              : os,
          ),
        };
      }
      return {
        ...cur,
        creditAccounts: cur.creditAccounts.map((acc) =>
          acc.id === input.originId
            ? {
                ...acc,
                installments: acc.installments.map((inst) =>
                  inst.number === input.installmentNumber && inst.status === 'pending'
                    ? { ...inst, status: 'paid', paidAt, paymentMethod: input.method }
                    : inst,
                ),
              }
            : acc,
        ),
      };
    });
    return { suite, idempotent: false };
  }

  const expectedRevision = getKnownRevision(storeId);
  const res = await restFetch<{
    idempotent?: boolean;
    financial_entry_id?: string;
    revision?: number;
  }>('rpc/food_commercial_receive_v1', {
    method: 'POST',
    body: {
      p_store: storeId,
      p_origin_kind: input.originKind,
      p_origin_id: input.originId,
      p_installment_number: input.installmentNumber ?? 0,
      p_amount: Math.round(input.amount * 100) / 100,
      p_method: input.method,
      p_day: day,
      p_expected_revision: expectedRevision,
    },
  });

  const suite = await syncCommercialSuiteFromServer(storeId);
  return {
    suite,
    idempotent: Boolean(res?.idempotent),
    financialEntryId: res?.financial_entry_id,
  };
}

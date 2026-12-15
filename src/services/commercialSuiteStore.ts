import { useEffect, useState } from 'react';
import { isDemoMode, isSupabaseConfigured } from '../lib/config';
import { restFetch } from '../lib/supabaseRest';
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
  items: Array<{ name: string; details?: string; quantity: number; unitPrice: number; total: number }>;
  discount: number;
  total: number;
  paymentTerms?: string;
  notes?: string;
  status: 'open' | 'approved' | 'converted';
  convertedOrderId?: string;
  createdAt: string;
};

export type CreditInstallment = {
  number: number;
  dueDate: string;
  amount: number;
  status: 'pending' | 'paid';
  paidAt?: string;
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
  items: Array<{ productId: string; productName: string; addedUnits: number; unitCost: number }>;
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
});

const storageKey = (storeId: string) => `vendeweb_commercial_suite_v1:${storeId}`;
const SUITE_EVENT = 'vendeweb:commercial-suite-updated';
const syncTimers = new Map<string, number>();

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
    data.notes.length > 0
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
    void restFetch('rpc/food_commercial_suite_save_v1', {
      method: 'POST',
      body: { p_store: storeId, p_payload: data },
    }).catch(() => {
      /* Fallback silencioso para cache local caso a migration ainda não tenha sido aplicada no remoto */
    });
  }, 350);
  syncTimers.set(storeId, timer);
};

export async function syncCommercialSuiteFromServer(storeId: string): Promise<CommercialSuiteData> {
  const local = loadCommercialSuite(storeId);
  if (!storeId || typeof window === 'undefined' || isDemoMode || !isSupabaseConfigured) return local;
  try {
    const res = await restFetch<{ revision?: number; payload?: Partial<CommercialSuiteData> }>(
      'rpc/food_commercial_suite_get_v1',
      { method: 'POST', body: { p_store: storeId } },
    );
    if (!res || typeof res !== 'object' || Array.isArray(res)) return local;
    const serverPayload = res.payload && typeof res.payload === 'object' && !Array.isArray(res.payload)
      ? res.payload
      : {};
    if (Object.keys(serverPayload).length > 0) {
      const merged = { ...emptySuite(), ...serverPayload };
      window.localStorage.setItem(storageKey(storeId), JSON.stringify(merged));
      notifySuiteListeners(storeId);
      return merged;
    }
    if ((res.revision ?? 0) === 0 && hasMeaningfulData(local)) {
      pushCommercialSuiteToServer(storeId, local);
    }
  } catch {
    /* Mantém cache local se RPC ainda não estiver disponível no ambiente */
  }
  return local;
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
    void syncCommercialSuiteFromServer(storeId).then((synced) => setSuite(synced));
    const onUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ storeId?: string }>).detail;
      if (!detail?.storeId || detail.storeId === storeId) {
        setSuite(loadCommercialSuite(storeId));
      }
    };
    window.addEventListener(SUITE_EVENT, onUpdate);
    return () => window.removeEventListener(SUITE_EVENT, onUpdate);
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

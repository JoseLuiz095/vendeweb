import type { BusinessSegment } from '../segments/businessSegments';
import type { AdminShortcutAccess } from '../segments/adminShortcutPolicy';

export type AdminAccessMode = 'simplified' | 'detailed';

export const ADMIN_ACCESS_MODE_KEY = 'vendeweb:admin-access-mode:v1';
export const ADMIN_ACCESS_MODE_CONFIRMED_KEY = 'vendeweb:admin-access-mode-confirmed:v1';
export const ADMIN_ACCESS_MODE_EVENT = 'vendeweb:admin-access-mode-changed';

type StorageReader = Pick<Storage, 'getItem'> | null | undefined;
type StorageWriter = Pick<Storage, 'setItem'> | null | undefined;
type StorageRemover = Pick<Storage, 'removeItem'> | null | undefined;

export function normalizeAdminAccessMode(value: unknown): AdminAccessMode {
  return value === 'simplified' ? 'simplified' : 'detailed';
}

export function readAdminAccessMode(storage?: StorageReader): AdminAccessMode {
  const target = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  try {
    return normalizeAdminAccessMode(target?.getItem(ADMIN_ACCESS_MODE_KEY));
  } catch {
    return 'detailed';
  }
}

export function writeAdminAccessMode(mode: AdminAccessMode, storage?: StorageWriter): AdminAccessMode {
  const normalized = normalizeAdminAccessMode(mode);
  const target = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  try {
    target?.setItem(ADMIN_ACCESS_MODE_KEY, normalized);
  } catch {
    // Mantém preferência em memória caso o armazenamento esteja bloqueado.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AdminAccessMode>(ADMIN_ACCESS_MODE_EVENT, { detail: normalized }));
  }
  return normalized;
}

export function isAdminAccessModeConfirmed(scope = '1', storage?: StorageReader): boolean {
  const target = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  try {
    return target?.getItem(ADMIN_ACCESS_MODE_CONFIRMED_KEY) === (scope || '1');
  } catch {
    return false;
  }
}

export function confirmAdminAccessMode(scope = '1', storage?: StorageWriter): void {
  const target = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  try {
    target?.setItem(ADMIN_ACCESS_MODE_CONFIRMED_KEY, scope || '1');
  } catch {
    // Ignora caso o armazenamento esteja bloqueado.
  }
}

export function clearAdminAccessModeConfirmation(storage?: StorageRemover): void {
  const target = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  try {
    target?.removeItem(ADMIN_ACCESS_MODE_CONFIRMED_KEY);
  } catch {
    // Ignora caso o armazenamento esteja bloqueado.
  }
}

export function toggleAdminAccessMode(current: AdminAccessMode): AdminAccessMode {
  return current === 'simplified' ? 'detailed' : 'simplified';
}

export type ParsedAdminRoute = {
  path: string;
  search: string;
  hash: string;
  tab: string;
  queue: string;
};

export function parseAdminRouteTarget(to: string): ParsedAdminRoute {
  const [withoutHash, rawHash = ''] = to.split('#');
  const [rawPath, rawSearch = ''] = withoutHash.split('?');
  const params = new URLSearchParams(rawSearch);
  return {
    path: rawPath || '/admin',
    search: rawSearch,
    hash: rawHash ? `#${rawHash}` : '',
    tab: params.get('tab') || '',
    queue: params.get('queue') || '',
  };
}

const SIMPLIFIED_CORE_PATHS_BY_SEGMENT: Record<BusinessSegment, ReadonlySet<string>> = {
  food: new Set(['/admin', '/admin/pedidos', '/admin/vendas-presenciais', '/admin/mesas', '/admin/produtos', '/admin/produtos/novo', '/admin/estoque', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
  confectionery: new Set(['/admin', '/admin/pedidos', '/admin/vendas-presenciais', '/admin/produtos', '/admin/produtos/novo', '/admin/estoque', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
  retail: new Set(['/admin', '/admin/pedidos', '/admin/vendas-presenciais', '/admin/produtos', '/admin/produtos/novo', '/admin/estoque', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
  florist: new Set(['/admin', '/admin/pedidos', '/admin/vendas-presenciais', '/admin/produtos', '/admin/produtos/novo', '/admin/estoque', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
  beauty: new Set(['/admin', '/admin/beleza', '/admin/configuracoes', '/admin/atendimento']),
  fitness: new Set([
    '/admin', '/admin/pedidos', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento',
    '/admin/fitness', '/admin/fitness/pessoas', '/admin/fitness/agenda', '/admin/fitness/treinos',
    '/admin/fitness/atendimentos', '/admin/fitness/ajustes',
  ]),
  printing3d: new Set([
    '/admin', '/admin/produtos', '/admin/produtos/novo', '/admin/pedidos', '/admin/configuracoes', '/admin/atendimento',
    '/admin/impressao-3d/orcamentos', '/admin/impressao-3d/producao', '/admin/impressao-3d/custos',
  ]),
  rentals: new Set(['/admin', '/admin/pedidos', '/admin/produtos', '/admin/produtos/novo', '/admin/estoque', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
  services: new Set(['/admin', '/admin/pedidos', '/admin/produtos', '/admin/produtos/novo', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
  personal: new Set(['/admin', '/admin/pedidos', '/admin/automacoes', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
  nutrition: new Set(['/admin', '/admin/pedidos', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
  creator: new Set(['/admin', '/admin/produtos', '/admin/produtos/novo', '/admin/analytics', '/admin/pedidos', '/admin/financeiro', '/admin/configuracoes', '/admin/atendimento']),
};

const SIMPLIFIED_BEAUTY_TABS = new Set(['', 'agenda', 'clientes', 'caixa', 'servicos']);
const SIMPLIFIED_OPERACAO_TABS_BY_SEGMENT: Partial<Record<BusinessSegment, ReadonlySet<string>>> = {
  services: new Set(['appointments', 'clients', 'services']),
  personal: new Set(['clients', 'appointments']),
  nutrition: new Set(['appointments', 'clients']),
  fitness: new Set(['clients']),
  creator: new Set(['campaigns', 'links']),
};

export function isRouteVisibleInAccessMode(
  to: string,
  mode: AdminAccessMode,
  access: Pick<AdminShortcutAccess, 'segment' | 'limited' | 'printingOffice'>,
): boolean {
  if (mode === 'detailed' || access.limited) return true;

  const { path, hash, tab } = parseAdminRouteTarget(to);

  // Evita duplicidade do atalho com âncora #settings-pix na barra lateral simplificada;
  // a rota principal /admin/configuracoes continua visível.
  if (path === '/admin/configuracoes' && hash === '#settings-pix') return false;

  if (path === '/admin/beleza') {
    return access.segment === 'beauty' && SIMPLIFIED_BEAUTY_TABS.has(tab);
  }

  if (path === '/admin/operacao') {
    if (!tab) return false;
    return Boolean(SIMPLIFIED_OPERACAO_TABS_BY_SEGMENT[access.segment]?.has(tab));
  }

  if (path === '/admin/modulos') {
    if (access.segment === 'rentals' && tab === 'rentals') return true;
    if (access.segment === 'printing3d' && !access.printingOffice && tab === 'custom') return true;
    return false;
  }

  if (path === '/admin/fitness') {
    if (access.segment !== 'fitness') return false;
    return !hash || hash === '#treinos';
  }

  const allowedPaths = SIMPLIFIED_CORE_PATHS_BY_SEGMENT[access.segment] || SIMPLIFIED_CORE_PATHS_BY_SEGMENT.food;
  return allowedPaths.has(path);
}

export type SimplifiedPrefetchKey =
  | 'admin-layout'
  | 'dashboard'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'finance'
  | 'counter-sales'
  | 'tables'
  | 'settings'
  | 'beauty'
  | 'fitness'
  | 'fitness-office'
  | 'operations'
  | 'modules'
  | 'printing-route'
  | 'printing-office'
  | 'automations'
  | 'analytics'
  | 'support';

export type SimplifiedPrefetchOptions = {
  fitnessOffice?: boolean;
  printingOffice?: boolean;
  finance?: boolean;
  analytics?: boolean;
  counterSales?: boolean;
  support?: boolean;
  limited?: boolean;
  loaders?: Partial<Record<SimplifiedPrefetchKey, () => Promise<unknown>>>;
};

export function getSimplifiedPrefetchKeys(
  segment: BusinessSegment,
  options: Omit<SimplifiedPrefetchOptions, 'loaders'> = {},
): SimplifiedPrefetchKey[] {
  if (options.limited) {
    return ['dashboard', 'products', 'settings'];
  }

  const keys = new Set<SimplifiedPrefetchKey>(['dashboard']);

  switch (segment) {
    case 'food':
      keys.add('orders');
      keys.add('products');
      keys.add('inventory');
      keys.add('tables');
      keys.add('settings');
      if (options.counterSales) keys.add('counter-sales');
      if (options.finance) keys.add('finance');
      break;
    case 'confectionery':
    case 'retail':
    case 'florist':
      keys.add('orders');
      keys.add('products');
      keys.add('inventory');
      keys.add('settings');
      if (options.counterSales) keys.add('counter-sales');
      if (options.finance) keys.add('finance');
      break;
    case 'beauty':
      keys.add('beauty');
      keys.add('settings');
      break;
    case 'fitness':
      if (options.fitnessOffice) {
        keys.add('fitness-office');
      } else {
        keys.add('fitness');
        keys.add('operations');
      }
      keys.add('orders');
      keys.add('settings');
      if (options.finance) keys.add('finance');
      break;
    case 'printing3d':
      if (options.printingOffice) {
        keys.add('printing-route');
        keys.add('printing-office');
      } else {
        keys.add('modules');
      }
      keys.add('orders');
      keys.add('products');
      keys.add('settings');
      break;
    case 'rentals':
      keys.add('modules');
      keys.add('orders');
      keys.add('products');
      keys.add('inventory');
      keys.add('settings');
      if (options.finance) keys.add('finance');
      break;
    case 'services':
      keys.add('operations');
      keys.add('orders');
      keys.add('products');
      keys.add('settings');
      if (options.finance) keys.add('finance');
      break;
    case 'personal':
      keys.add('operations');
      keys.add('automations');
      keys.add('orders');
      keys.add('settings');
      if (options.finance) keys.add('finance');
      break;
    case 'nutrition':
      keys.add('operations');
      keys.add('orders');
      keys.add('settings');
      if (options.finance) keys.add('finance');
      break;
    case 'creator':
      keys.add('operations');
      keys.add('products');
      keys.add('orders');
      keys.add('settings');
      if (options.analytics) keys.add('analytics');
      if (options.finance) keys.add('finance');
      break;
  }

  if (options.support) keys.add('support');
  return [...keys];
}

const DEFAULT_ROUTE_LOADERS: Record<SimplifiedPrefetchKey, () => Promise<unknown>> = {
  'admin-layout': () => import('../layouts/AdminLayout'),
  dashboard: () => import('../pages/admin/Dashboard'),
  orders: () => import('../pages/admin/Orders'),
  products: () => import('../pages/admin/Products'),
  inventory: () => import('../pages/admin/InventoryWorkspace'),
  finance: () => import('../pages/admin/Finance'),
  'counter-sales': () => import('../pages/admin/CounterSales'),
  tables: () => import('../pages/admin/TablesAndWaiter'),
  settings: () => import('../pages/admin/Settings'),
  beauty: () => import('../beauty/BeautyAdmin'),
  fitness: () => import('../platform/FitnessAdminPage'),
  'fitness-office': () => import('../fitness/FitnessOffice'),
  operations: () => import('../platform/OperationsPage'),
  modules: () => import('../modules/ModulesPage'),
  'printing-route': () => import('../printing/PrintingAdminRoute'),
  'printing-office': () => import('../printing/PrintingOffice'),
  automations: () => import('../pages/admin/Automations'),
  analytics: () => import('../pages/admin/Analytics'),
  support: () => import('../support/SupportInbox'),
};

const prefetchedRouteKeys = new Set<SimplifiedPrefetchKey>();

function shouldSkipPrefetchForNetwork(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } }).connection;
  if (conn && (conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g' || (typeof conn.downlink === 'number' && conn.downlink < 1.5))) {
    return true;
  }
  if (typeof window !== 'undefined' && (window.innerWidth <= 820 || window.matchMedia?.('(pointer: coarse)')?.matches)) {
    return true;
  }
  return false;
}

export function resetPrefetchedSimplifiedRoutesForTest(): void {
  prefetchedRouteKeys.clear();
}

export function prefetchAdminEntry(loaders?: Partial<Record<SimplifiedPrefetchKey, () => Promise<unknown>>>): void {
  if (typeof window === 'undefined' || shouldSkipPrefetchForNetwork()) return;
  const map = loaders ? { ...DEFAULT_ROUTE_LOADERS, ...loaders } : DEFAULT_ROUTE_LOADERS;
  for (const key of ['admin-layout', 'dashboard'] as const) {
    if (prefetchedRouteKeys.has(key)) continue;
    prefetchedRouteKeys.add(key);
    void Promise.resolve().then(() => map[key]?.()).catch(() => {
      prefetchedRouteKeys.delete(key);
    });
  }
}

export function prefetchSimplifiedRoutes(
  segment: BusinessSegment,
  options: SimplifiedPrefetchOptions = {},
): SimplifiedPrefetchKey[] {
  const keys = getSimplifiedPrefetchKeys(segment, options);
  if (typeof window === 'undefined' && !options.loaders) return keys;
  if (shouldSkipPrefetchForNetwork()) return [];

  const map = options.loaders ? { ...DEFAULT_ROUTE_LOADERS, ...options.loaders } : DEFAULT_ROUTE_LOADERS;
  const pending = keys.filter((key) => !prefetchedRouteKeys.has(key));
  if (!pending.length) return keys;

  const run = () => {
    for (const key of pending) {
      if (prefetchedRouteKeys.has(key)) continue;
      prefetchedRouteKeys.add(key);
      void Promise.resolve().then(() => map[key]?.()).catch(() => {
        prefetchedRouteKeys.delete(key);
      });
    }
  };

  if (options.loaders) {
    run();
    return keys;
  }

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run, { timeout: 2500 });
  } else {
    window.setTimeout(run, 600);
  }

  return keys;
}

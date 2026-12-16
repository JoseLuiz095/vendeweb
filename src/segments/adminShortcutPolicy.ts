import type { BusinessSegment } from './businessSegments';
import type { ModuleCode } from '../platform/api';

/** Presentation only. Route guards and server permissions remain authoritative. */
export type AdminShortcutAccess = {
  segment: BusinessSegment;
  role?: string;
  limited: boolean;
  finance: boolean;
  analytics: boolean;
  counterSales: boolean;
  support: boolean;
  tracksStock: boolean;
  printingOffice: boolean;
  modules: readonly ModuleCode[];
};
const managers = ['owner', 'admin', 'manager'];
const stockSegments: BusinessSegment[] = ['food','confectionery','retail','printing3d','rentals','florist'];
const preparationRoutes = ['/admin','/admin/primeiros-passos','/admin/produtos','/admin/produtos/novo','/admin/estoque','/admin/categorias','/admin/entregas','/admin/configuracoes','/admin/negocio'];
/** Ramos em que cada ferramenta aparece no menu. Apenas apresentação: a rota continua acessível por link direto. */
const tableServiceSegments: BusinessSegment[] = ['food'];
const commercialSuiteHiddenSegments: BusinessSegment[] = ['personal', 'fitness', 'nutrition', 'creator', 'beauty'];
const operationModules: Record<string, ModuleCode> = {
  clients:'clients', followups:'clients', appointments:'appointments', services:'appointments', campaigns:'creator', links:'creator',
};

export function isAdminShortcutAvailable(to: string, access: AdminShortcutAccess): boolean {
  const [path, query = ''] = to.split('#')[0].split('?');
  const tab = new URLSearchParams(query).get('tab') || '';
  const has = (code: ModuleCode) => access.modules.includes(code);
  const manager = managers.includes(access.role || '');
  if (access.limited && !preparationRoutes.includes(path)) return false;
  if (path === '/admin/mesas') return tableServiceSegments.includes(access.segment) && (manager || access.role === 'attendant');
  if (path === '/admin/gestao-comercial') return !commercialSuiteHiddenSegments.includes(access.segment) && manager;
  if (path === '/admin/financeiro') return access.finance;
  if (path === '/admin/analytics') return access.analytics;
  if (path === '/admin/vendas-presenciais') return manager && access.counterSales;
  if (path === '/admin/atendimento') return manager && access.support;
  if (path === '/admin/ia') return ['owner','admin'].includes(access.role || '');
  if (path === '/admin/estoque') return stockSegments.includes(access.segment) || access.tracksStock;
  if (path === '/admin/entregas') return stockSegments.includes(access.segment);
  if (path === '/admin/modulos' && tab === 'rentals') return manager && has('rentals');
  if (path === '/admin/modulos' && tab === 'custom') return manager && has('custom');
  if (path === '/admin/operacao' && access.segment==='beauty' && (!tab || ['appointments','services','clients'].includes(tab))) return false;
  if (path === '/admin/operacao') return tab ? Boolean(operationModules[tab] && has(operationModules[tab])) : Object.values(operationModules).some(has);
  if (path.startsWith('/admin/impressao-3d/')) return access.printingOffice;
  if (path === '/admin/beleza') return manager && access.segment==='beauty' && has('clients') && has('appointments');
  if (path === '/admin/fitness') return access.segment === 'fitness' && (to.endsWith('#treinos') ? has('training') : ['clients','appointments','training'].some(code => has(code as ModuleCode)));
  return true;
}

export function isAdminShortcutCurrent(to: string, pathname: string, search: string, hash = ''): boolean {
  const [url, targetHash] = to.split('#');
  const [targetPath, targetSearch = ''] = url.split('?');
  if (targetPath !== pathname) return false;
  const target = new URLSearchParams(targetSearch);
  const current = new URLSearchParams(search);
  if (targetHash && '#' + targetHash !== hash) return false;
  if (targetPath === '/admin/beleza') return (target.get('tab')||'agenda') === (current.get('tab')||'agenda');
  if (targetPath === '/admin/operacao' && target.get('tab') !== current.get('tab')) return false;
  if (targetPath === '/admin/modulos' && (target.has('tab') ? target.get('tab') !== current.get('tab') : ['rentals','custom'].includes(current.get('tab') || ''))) return false;
  return [...target.entries()].every(([key, value]) => current.get(key) === value);
}

export function visibleAdminShortcuts<T extends {to: string}>(items: readonly T[], access: AdminShortcutAccess): T[] {
  return items.filter(item => isAdminShortcutAvailable(item.to, access));
}

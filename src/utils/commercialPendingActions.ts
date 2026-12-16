import type { CommercialSuiteData } from '../services/commercialSuiteStore';

export function getCommercialPendingActions(suite: Pick<CommercialSuiteData, 'creditAccounts' | 'serviceOrders' | 'quotes'>, today: string) {
  const installments = suite.creditAccounts.reduce((total, account) => total + (account.installments || []).filter(i => i.status === 'pending' && i.dueDate <= today && i.amount > 0).length, 0);
  return [
    { label: 'Parcelas vencendo ou atrasadas', count: installments, to: '/admin/gestao-comercial?aba=crediario' },
    { label: 'Ordens de serviço prontas', count: suite.serviceOrders.filter(o => o.status === 'ready').length, to: '/admin/gestao-comercial?aba=os' },
    { label: 'Orçamentos em aberto', count: suite.quotes.filter(q => q.status === 'open').length, to: '/admin/gestao-comercial?aba=orcamentos' },
  ].filter(item => item.count > 0);
}

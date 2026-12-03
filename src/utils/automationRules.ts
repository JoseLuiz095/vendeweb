import type { Order, Product } from '../types';

export type AutomationRuleId =
  | 'payment_reminder'
  | 'low_stock'
  | 'delayed_orders'
  | 'scheduled_upcoming'
  | 'inactive_customers'
  | 'post_sale';

export type AutomationRuleConfig = {
  id: AutomationRuleId;
  label: string;
  description: string;
  unitLabel: string;
  enabled: boolean;
  threshold: number;
  template: string;
};

export type AutomationAlert = {
  id: string;
  ruleId: AutomationRuleId;
  title: string;
  detail: string;
  actionTo: string;
  actionLabel: string;
  customerPhone?: string;
  message?: string;
};

export const DEFAULT_AUTOMATION_RULES: AutomationRuleConfig[] = [
  {
    id: 'payment_reminder',
    label: 'Lembrete de pagamento pendente',
    description: 'Sinaliza pedidos com pagamento pendente após o prazo definido.',
    unitLabel: 'horas após pedido',
    enabled: true,
    threshold: 2,
    template: 'Olá {cliente}! Passando para lembrar do pedido #{pedido} no valor de {valor}. Se já pagou, pode nos enviar o comprovante por aqui.',
  },
  {
    id: 'low_stock',
    label: 'Alerta de estoque baixo',
    description: 'Monitora produtos com controle de estoque abaixo do limite.',
    unitLabel: 'unidades mínimas',
    enabled: true,
    threshold: 3,
    template: 'Revisar reposição do item {produto} ({disponivel} unidade(s) disponível(is)).',
  },
  {
    id: 'delayed_orders',
    label: 'Pedidos atrasados em operação',
    description: 'Detecta pedidos em andamento além do tempo limite.',
    unitLabel: 'minutos sem concluir',
    enabled: true,
    threshold: 60,
    template: 'Olá {cliente}! Estamos acompanhando seu pedido #{pedido} e já já atualizamos o andamento por aqui.',
  },
  {
    id: 'scheduled_upcoming',
    label: 'Compromissos / entregas próximas',
    description: 'Lista pedidos programados dentro da janela configurada.',
    unitLabel: 'horas antes do horário',
    enabled: true,
    threshold: 24,
    template: 'Olá {cliente}! Confirmando seu agendamento/encomenda #{pedido} para {horario}. Qualquer dúvida estamos à disposição!',
  },
  {
    id: 'inactive_customers',
    label: 'Clientes inativos para reativação',
    description: 'Identifica clientes cujo último pedido ocorreu há mais dias que o limite.',
    unitLabel: 'dias sem comprar',
    enabled: true,
    threshold: 30,
    template: 'Olá {cliente}! Sentimos sua falta por aqui. Confira as novidades da loja e aproveite para fazer um novo pedido!',
  },
  {
    id: 'post_sale',
    label: 'Acompanhamento pós-venda',
    description: 'Sugere contato amigável após entrega ou retirada recente.',
    unitLabel: 'dias após entrega',
    enabled: true,
    threshold: 3,
    template: 'Olá {cliente}! Tudo certo com seu pedido #{pedido}? Seu feedback ajuda muito nosso negócio!',
  },
];

const storageKey = (storeId: string) => `vendeweb_automations_v1:${storeId}`;

export function loadStoreAutomationRules(storeId: string): AutomationRuleConfig[] {
  if (!storeId || typeof window === 'undefined') return DEFAULT_AUTOMATION_RULES.map((item) => ({ ...item }));
  try {
    const raw = window.localStorage.getItem(storageKey(storeId));
    if (!raw) return DEFAULT_AUTOMATION_RULES.map((item) => ({ ...item }));
    const saved = JSON.parse(raw) as Partial<Record<AutomationRuleId, Partial<AutomationRuleConfig>>>;
    return DEFAULT_AUTOMATION_RULES.map((base) => {
      const override = saved?.[base.id];
      if (!override) return { ...base };
      const threshold = Number(override.threshold);
      return {
        ...base,
        enabled: typeof override.enabled === 'boolean' ? override.enabled : base.enabled,
        threshold: Number.isFinite(threshold) && threshold >= 1 ? Math.round(threshold) : base.threshold,
        template: typeof override.template === 'string' && override.template.trim() ? override.template.slice(0, 500) : base.template,
      };
    });
  } catch {
    return DEFAULT_AUTOMATION_RULES.map((item) => ({ ...item }));
  }
}

export function saveStoreAutomationRules(storeId: string, rules: AutomationRuleConfig[]): void {
  if (!storeId || typeof window === 'undefined') return;
  try {
    const map = Object.fromEntries(rules.map((item) => [item.id, { enabled: item.enabled, threshold: item.threshold, template: item.template }]));
    window.localStorage.setItem(storageKey(storeId), JSON.stringify(map));
  } catch {
    /* localStorage indisponível */
  }
}

const formatMoney = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

const applyTemplate = (template: string, vars: Record<string, string>) =>
  Object.entries(vars).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, value), template);

export function evaluateStoreAutomations({
  rules,
  orders,
  products,
  nowMs = Date.now(),
}: {
  rules: AutomationRuleConfig[];
  orders: Order[];
  products: Product[];
  nowMs?: number;
}): AutomationAlert[] {
  const byId = new Map(rules.map((item) => [item.id, item]));
  const alerts: AutomationAlert[] = [];

  const paymentRule = byId.get('payment_reminder');
  if (paymentRule?.enabled) {
    const minAgeMs = paymentRule.threshold * 3_600_000;
    for (const order of orders) {
      if (order.status === 'cancelled' || order.paymentStatus === 'paid') continue;
      const age = nowMs - new Date(order.createdAt).getTime();
      if (!Number.isFinite(age) || age < minAgeMs) continue;
      alerts.push({
        id: `pay:${order.id}`,
        ruleId: 'payment_reminder',
        title: `Pagamento pendente · Pedido #${order.orderNumber}`,
        detail: `${order.customerName} · ${formatMoney(order.total)}`,
        actionTo: `/admin/pedidos?highlight=${order.id}`,
        actionLabel: 'Ver pedido',
        customerPhone: order.customerPhone,
        message: applyTemplate(paymentRule.template, {
          cliente: order.customerName,
          pedido: String(order.orderNumber),
          valor: formatMoney(order.total),
        }),
      });
    }
  }

  const stockRule = byId.get('low_stock');
  if (stockRule?.enabled) {
    for (const product of products) {
      if (!product.active || !product.trackStock) continue;
      const available = Math.max(0, Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0));
      if (product.stockStatus !== 'low_stock' && available > stockRule.threshold) continue;
      alerts.push({
        id: `stock:${product.id}`,
        ruleId: 'low_stock',
        title: `Estoque baixo · ${product.name}`,
        detail: `${available} unidade(s) disponível(is)`,
        actionTo: '/admin/estoque',
        actionLabel: 'Revisar estoque',
        message: applyTemplate(stockRule.template, {
          produto: product.name,
          disponivel: String(available),
        }),
      });
    }
  }

  const delayedRule = byId.get('delayed_orders');
  if (delayedRule?.enabled) {
    const minAgeMs = delayedRule.threshold * 60_000;
    for (const order of orders) {
      if (!['received', 'confirmed', 'preparing'].includes(order.status)) continue;
      const age = nowMs - new Date(order.createdAt).getTime();
      if (!Number.isFinite(age) || age < minAgeMs) continue;
      alerts.push({
        id: `delay:${order.id}`,
        ruleId: 'delayed_orders',
        title: `Pedido #${order.orderNumber} há ${Math.round(age / 60_000)} min em aberto`,
        detail: `${order.customerName} · status ${order.status}`,
        actionTo: `/admin/pedidos?highlight=${order.id}`,
        actionLabel: 'Atualizar status',
        customerPhone: order.customerPhone,
        message: applyTemplate(delayedRule.template, {
          cliente: order.customerName,
          pedido: String(order.orderNumber),
        }),
      });
    }
  }

  const scheduledRule = byId.get('scheduled_upcoming');
  if (scheduledRule?.enabled) {
    const maxAheadMs = scheduledRule.threshold * 3_600_000;
    for (const order of orders) {
      if (!order.scheduledFor || order.status === 'cancelled' || order.status === 'delivered' || order.status === 'picked_up') continue;
      const diff = new Date(order.scheduledFor).getTime() - nowMs;
      if (!Number.isFinite(diff) || diff < 0 || diff > maxAheadMs) continue;
      const when = new Date(order.scheduledFor).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      alerts.push({
        id: `sched:${order.id}`,
        ruleId: 'scheduled_upcoming',
        title: `Agendado próximo · Pedido #${order.orderNumber}`,
        detail: `${order.customerName} · ${when}`,
        actionTo: `/admin/pedidos?highlight=${order.id}`,
        actionLabel: 'Abrir agenda',
        customerPhone: order.customerPhone,
        message: applyTemplate(scheduledRule.template, {
          cliente: order.customerName,
          pedido: String(order.orderNumber),
          horario: when,
        }),
      });
    }
  }

  const inactiveRule = byId.get('inactive_customers');
  if (inactiveRule?.enabled) {
    const minInactiveMs = inactiveRule.threshold * 86_400_000;
    const latestByCustomer = new Map<string, Order>();
    for (const order of orders) {
      if (order.status === 'cancelled') continue;
      const key = (order.customerPhone || order.customerName || '').trim().toLowerCase();
      if (!key) continue;
      const prev = latestByCustomer.get(key);
      if (!prev || new Date(order.createdAt).getTime() > new Date(prev.createdAt).getTime()) {
        latestByCustomer.set(key, order);
      }
    }
    for (const order of latestByCustomer.values()) {
      const age = nowMs - new Date(order.createdAt).getTime();
      if (!Number.isFinite(age) || age < minInactiveMs) continue;
      const daysAgo = Math.floor(age / 86_400_000);
      alerts.push({
        id: `inactive:${order.id}`,
        ruleId: 'inactive_customers',
        title: `Cliente inativo há ${daysAgo} dias · ${order.customerName}`,
        detail: `Último pedido #${order.orderNumber}`,
        actionTo: `/admin/pedidos?highlight=${order.id}`,
        actionLabel: 'Ver histórico',
        customerPhone: order.customerPhone,
        message: applyTemplate(inactiveRule.template, {
          cliente: order.customerName,
          pedido: String(order.orderNumber),
        }),
      });
    }
  }

  const postSaleRule = byId.get('post_sale');
  if (postSaleRule?.enabled) {
    const maxAgeMs = postSaleRule.threshold * 86_400_000;
    for (const order of orders) {
      if (order.status !== 'delivered' && order.status !== 'picked_up') continue;
      const age = nowMs - new Date(order.createdAt).getTime();
      if (!Number.isFinite(age) || age < 0 || age > maxAgeMs) continue;
      alerts.push({
        id: `postsale:${order.id}`,
        ruleId: 'post_sale',
        title: `Pós-venda · Pedido #${order.orderNumber}`,
        detail: `${order.customerName} · concluído recentemente`,
        actionTo: `/admin/pedidos?highlight=${order.id}`,
        actionLabel: 'Abrir pedido',
        customerPhone: order.customerPhone,
        message: applyTemplate(postSaleRule.template, {
          cliente: order.customerName,
          pedido: String(order.orderNumber),
        }),
      });
    }
  }

  return alerts;
}

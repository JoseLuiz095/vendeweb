import type { CommercialQuote, CreditAccount, CustomerExtraProfile, ServiceOrder, WorkAgendaItem } from '../services/commercialSuiteStore';
import type { Order } from '../types';

export type Customer360Profile = {
  key: string;
  name: string;
  phone?: string;
  doc?: string;
  ordersCount: number;
  totalSpent: number;
  serviceOrdersCount: number;
  quotesCount: number;
  openCreditAmount: number;
  overdueCreditAmount: number;
  nextAgendaAt?: string;
  lastActivityAt?: string;
};

const digits = (value?: string): string => String(value || '').replace(/\D/g, '');

const normalizePhone = (value?: string): string => {
  const d = digits(value);
  return d.startsWith('55') && (d.length === 12 || d.length === 13) ? d.slice(2) : d;
};

const normalizeName = (value?: string): string =>
  String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

const roundCents = (value: number): number => Math.round((Number(value) || 0) * 100) / 100;

const pickLatestIso = (a?: string, b?: string): string | undefined => {
  if (!a) return b;
  if (!b) return a;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
};

/**
 * Consolidates customer activity across Orders, CRM, Service Orders, Quotes,
 * Credit Accounts and Work Agenda. Never merges homonyms without a matching
 * normalized phone or document.
 */
export function buildCustomer360Profiles(input: {
  orders: Pick<Order, 'customerName' | 'customerPhone' | 'status' | 'total' | 'createdAt'>[];
  crmCustomers: Pick<CustomerExtraProfile, 'name' | 'phone'>[];
  serviceOrders: Pick<ServiceOrder, 'customerName' | 'customerPhone' | 'customerDoc' | 'status' | 'total' | 'updatedAt' | 'createdAt'>[];
  quotes: Pick<CommercialQuote, 'customerName' | 'customerPhone' | 'createdAt'>[];
  creditAccounts: Pick<CreditAccount, 'customerName' | 'customerPhone' | 'customerDoc' | 'installments' | 'createdAt'>[];
  agenda: Pick<WorkAgendaItem, 'customerName' | 'customerPhone' | 'scheduledAt' | 'status'>[];
  todayIso?: string;
}): Customer360Profile[] {
  const today = (input.todayIso || new Date().toISOString()).slice(0, 10);
  const map = new Map<string, Customer360Profile>();
  let anonymousSeq = 0;

  const resolveProfile = (name?: string, phone?: string, doc?: string): Customer360Profile | null => {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;
    const normPhone = normalizePhone(phone);
    const normDoc = digits(doc);
    // Security invariant: never merge ambiguous records by name alone.
    const key = normPhone
      ? `p:${normPhone}`
      : normDoc
        ? `d:${normDoc}`
        : `anon:${normalizeName(cleanName)}:${++anonymousSeq}`;

    let existing = map.get(key);
    if (!existing) {
      existing = {
        key,
        name: cleanName,
        phone: phone?.trim() || undefined,
        doc: doc?.trim() || undefined,
        ordersCount: 0,
        totalSpent: 0,
        serviceOrdersCount: 0,
        quotesCount: 0,
        openCreditAmount: 0,
        overdueCreditAmount: 0,
      };
      map.set(key, existing);
    } else {
      if (!existing.phone && phone?.trim()) existing.phone = phone.trim();
      if (!existing.doc && doc?.trim()) existing.doc = doc.trim();
    }
    return existing;
  };

  for (const c of input.crmCustomers) {
    resolveProfile(c.name, c.phone);
  }

  for (const o of input.orders) {
    const p = resolveProfile(o.customerName, o.customerPhone);
    if (!p) continue;
    if (o.status !== 'cancelled') {
      p.ordersCount += 1;
      p.totalSpent = roundCents(p.totalSpent + Number(o.total || 0));
    }
    p.lastActivityAt = pickLatestIso(p.lastActivityAt, o.createdAt);
  }

  for (const os of input.serviceOrders) {
    const p = resolveProfile(os.customerName, os.customerPhone, os.customerDoc);
    if (!p) continue;
    if (os.status !== 'cancelled') {
      p.serviceOrdersCount += 1;
    }
    p.lastActivityAt = pickLatestIso(p.lastActivityAt, os.updatedAt || os.createdAt);
  }

  for (const q of input.quotes) {
    const p = resolveProfile(q.customerName, q.customerPhone);
    if (!p) continue;
    p.quotesCount += 1;
    p.lastActivityAt = pickLatestIso(p.lastActivityAt, q.createdAt);
  }

  for (const acc of input.creditAccounts) {
    const p = resolveProfile(acc.customerName, acc.customerPhone, acc.customerDoc);
    if (!p) continue;
    for (const inst of acc.installments || []) {
      if (inst.status === 'pending') {
        const amt = Number(inst.amount || 0);
        p.openCreditAmount = roundCents(p.openCreditAmount + amt);
        if (inst.dueDate && inst.dueDate < today) {
          p.overdueCreditAmount = roundCents(p.overdueCreditAmount + amt);
        }
      }
    }
    p.lastActivityAt = pickLatestIso(p.lastActivityAt, acc.createdAt);
  }

  for (const item of input.agenda) {
    if (item.status !== 'scheduled') continue;
    const p = resolveProfile(item.customerName, item.customerPhone);
    if (!p) continue;
    if (!p.nextAgendaAt || new Date(item.scheduledAt).getTime() < new Date(p.nextAgendaAt).getTime()) {
      p.nextAgendaAt = item.scheduledAt;
    }
  }

  return [...map.values()].sort((a, b) => {
    const msA = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
    const msB = b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0;
    return msB - msA || b.totalSpent - a.totalSpent;
  });
}

export function filterCustomer360Profiles(profiles: Customer360Profile[], query: string): Customer360Profile[] {
  const text = normalizeName(query);
  const phoneQuery = /\d/.test(query) && !/[a-z]/i.test(text) ? normalizePhone(query) : '';
  if (!text && !phoneQuery) return profiles;
  return profiles.filter((p) => {
    if (phoneQuery) return normalizePhone(p.phone).includes(phoneQuery) || digits(p.doc).includes(phoneQuery);
    return normalizeName(p.name).includes(text) || normalizePhone(p.phone).includes(text);
  });
}

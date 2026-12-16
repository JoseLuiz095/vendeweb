export type CommercialCustomer = { name: string; phone?: string; doc?: string; address?: string };

const normalizeName = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const digits = (value: string) => value.replace(/\D/g, '');
const normalizePhone = (value: string) => {
  const number = digits(value);
  return number.startsWith('55') && (number.length === 12 || number.length === 13) ? number.slice(2) : number;
};

/** Search only explicitly provided records, without joining people by name alone. */
export function searchCommercialCustomers(records: CommercialCustomer[], query: string): CommercialCustomer[] {
  const text = normalizeName(query);
  const phoneQuery = /\d/.test(query) && !/[a-z]/i.test(text) ? normalizePhone(query) : '';
  if (phoneQuery ? phoneQuery.length < 4 : text.length < 2) return [];
  const found = new Map<string, CommercialCustomer>();
  for (const record of records) {
    const name = record.name?.trim();
    if (!name) continue;
    const phone = normalizePhone(record.phone || '');
    if (phoneQuery ? !phone.includes(phoneQuery) : !normalizeName(name).includes(text)) continue;
    const doc = digits(record.doc || '');
    // Keep separate records if identity is ambiguous; do not silently attach a CPF/address.
    const key = JSON.stringify([normalizeName(name), phone, doc, record.address?.trim() || '']);
    if (!found.has(key)) found.set(key, { ...record, name });
  }
  return [...found.values()].slice(0, 8);
}

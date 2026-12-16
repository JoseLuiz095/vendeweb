export type ScheduledInstallment = { number: number; dueDate: string; amount: number; status: 'pending' };

export function buildCreditInstallments(total: number, down: number, count: number, firstDate: string): ScheduledInstallment[] {
  const cents = Math.round(total * 100);
  const downCents = Math.round(down * 100);
  if (!Number.isSafeInteger(cents) || !Number.isSafeInteger(downCents) || cents <= 0 || downCents < 0 || downCents >= cents) throw new Error('A entrada deve ser menor que o total do crediário.');
  const financed = cents - downCents;
  if (!Number.isInteger(count) || count < 1 || count > 36 || count > financed) throw new Error('Confira a quantidade de parcelas: cada parcela deve ter pelo menos R$ 0,01.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDate)) throw new Error('Confira o primeiro vencimento.');
  const date = new Date(firstDate + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== firstDate) throw new Error('Confira o primeiro vencimento.');
  const day = date.getUTCDate();
  const base = Math.floor(financed / count);
  const extra = financed % count;
  return Array.from({ length: count }, (_, index) => {
    const month = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + index, 1));
    const lastDay = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
    month.setUTCDate(Math.min(day, lastDay));
    return { number: index + 1, dueDate: month.toISOString().slice(0, 10), amount: (base + (index < extra ? 1 : 0)) / 100, status: 'pending' };
  });
}

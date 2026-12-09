import type { PrintCosts } from './types';

/** Valores em centavos; margem sobre venda, antes da taxa de urgência. Por unidade. */
export function calculatePrintPrice(costs: PrintCosts, urgencyBps = 0) {
  for (const value of Object.values(costs)) {
    if (!Number.isFinite(value) || value < 0 || value > 100_000_000) throw new Error('Informe custos válidos e não negativos.');
  }
  if (!Number.isFinite(urgencyBps) || urgencyBps < 0 || urgencyBps > 10_000) throw new Error('Urgência deve ficar entre 0 e 100%.');
  const feesBps = (costs.payment_fee_bps || 0) + (costs.tax_bps || 0);
  if (costs.margin_bps + feesBps >= 10_000) throw new Error('Margem, taxas e impostos devem somar menos de 100%.');
  if ((costs.loss_bps || 0) > 10_000) throw new Error('Perdas devem ficar entre 0 e 100%.');
  const filamentCents = costs.grams * costs.cents_per_gram;
  const energyCents = costs.hours * costs.watts / 1000 * costs.energy_cents_kwh;
  const machineCents = costs.hours * costs.machine_cents_hour;
  const lossCents = (filamentCents + energyCents + machineCents) * (costs.loss_bps || 0) / 10_000;
  const packagingCents=costs.packaging_cents || 0, otherCents=costs.other_cents || 0, fixedFeeCents=costs.fixed_fee_cents || 0;
  const baseCents = Math.round(filamentCents + energyCents + machineCents + lossCents + costs.labor_cents + costs.finishing_cents + packagingCents + otherCents + fixedFeeCents);
  const suggestedCents = Math.round(baseCents * 10_000 / (10_000 - costs.margin_bps - feesBps) * (10_000 + urgencyBps) / 10_000);
  if (!Number.isSafeInteger(suggestedCents)) throw new Error('O preço excede o limite de cálculo.');
  return { filamentCents, energyCents, machineCents, lossCents, packagingCents, otherCents, fixedFeeCents, baseCents, suggestedCents, feesBps };
}

export function printProfit(costs: PrintCosts, saleCents: number) {
  if (!Number.isSafeInteger(saleCents) || saleCents < 0) throw new Error('Preço de venda inválido.');
  const result=calculatePrintPrice(costs), feesCents=Math.round(saleCents*result.feesBps/10_000);
  const profitCents=saleCents-result.baseCents-feesCents;
  return {feesCents,profitCents,marginBps:saleCents ? profitCents/saleCents*10_000 : null};
}

export const defaultPrintCosts: PrintCosts = { grams: 20, cents_per_gram: 12, watts: 200, energy_cents_kwh: 100,
  hours: 2, machine_cents_hour: 200, labor_cents: 500, finishing_cents: 100, margin_bps: 3000 };
export const moduleMoney = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Inputs stay in their original basis; only the derived quote is per piece. */
export const printQuantityFields = ['grams', 'hours', 'labor_cents', 'finishing_cents', 'packaging_cents', 'other_cents', 'fixed_fee_cents'] as const;
export type PrintQuantityField = typeof printQuantityFields[number];
export type PrintCostBasis = Partial<Record<PrintQuantityField, 'piece' | 'batch' | 'cycle'>>;

export function allocatePrintCosts(input: PrintCosts, quantity: number, basis: PrintCostBasis = {}, cycles = 1, target: 'piece' | 'batch' = 'piece'): PrintCosts {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000 ||
      !Number.isInteger(cycles) || cycles < 1 || cycles > quantity) {
    throw new Error('Informe uma quantidade válida de peças e ciclos de impressão.');
  }
  const result = { ...input };
  for (const field of printQuantityFields) {
    const value = input[field];
    if (value === undefined) continue;
    const multiplier = basis[field] === 'batch' ? 1 : basis[field] === 'cycle' ? cycles : quantity;
    result[field] = value * (target === 'batch' ? multiplier : multiplier / quantity);
  }
  return result;
}

/** Round the original total once, not an already rounded unit cost N times. */
export function calculatePrintBatch(input: PrintCosts, quantity: number, saleCents: number, basis: PrintCostBasis = {}, cycles = 1) {
  if (!Number.isSafeInteger(saleCents) || saleCents < 0) throw new Error('Preço de venda inválido.');
  const unitCosts = allocatePrintCosts(input, quantity, basis, cycles);
  const unit = calculatePrintPrice(unitCosts);
  const total = allocatePrintCosts(input, quantity, basis, cycles, 'batch');
  // Unit cost validation stays unchanged. Totals may exceed the per-input limit,
  // so sum the unrounded unit components before rounding the batch.
  const operating = total.grams * total.cents_per_gram
    + total.hours * total.watts / 1000 * total.energy_cents_kwh
    + total.hours * total.machine_cents_hour;
  const costTotalCents = Math.round(operating * (1 + (total.loss_bps || 0) / 10000)
    + total.labor_cents + total.finishing_cents + (total.packaging_cents || 0) + (total.other_cents || 0) + (total.fixed_fee_cents || 0));
  const revenueTotalCents = saleCents * quantity;
  const feesTotalCents = Math.round(revenueTotalCents * unit.feesBps / 10000);
  const profitTotalCents = revenueTotalCents - costTotalCents - feesTotalCents;
  if (![costTotalCents, revenueTotalCents, feesTotalCents, profitTotalCents].every(Number.isSafeInteger)) throw new Error('O total excede o limite de cálculo.');
  return { quantity, gramsTotal: total.grams, hoursTotal: total.hours, costTotalCents, revenueTotalCents, profitTotalCents, feesTotalCents };
}

/** Shared costs can be fractions of a cent per piece. Price from the original
 * batch total and round up to the next sellable cent, not from a rounded share. */
export function calculateAllocatedPrintPrice(input: PrintCosts, quantity: number, basis: PrintCostBasis = {}, cycles = 1, urgencyBps = 0) {
  calculatePrintPrice(input, urgencyBps); // validate raw inputs before allocation
  const price = calculatePrintPrice(allocatePrintCosts(input, quantity, basis, cycles), urgencyBps);
  if (!Object.values(basis).some(value => value !== 'piece')) return price;
  const batch = calculatePrintBatch(input, quantity, 0, basis, cycles);
  const suggestedCents = Math.ceil(batch.costTotalCents / quantity * 10000
    / (10000 - input.margin_bps - price.feesBps) * (10000 + urgencyBps) / 10000);
  if (!Number.isSafeInteger(suggestedCents)) throw new Error('O preço excede o limite de cálculo.');
  return { ...price, suggestedCents };
}

import type { PrintCosts } from './types';

export type PrintCalibration = { filament_bps: number; time_bps: number };

export const noPrintCalibration: Readonly<PrintCalibration> = { filament_bps: 0, time_bps: 0 };

export function applyPrintCalibration(costs: PrintCosts, calibration: PrintCalibration): PrintCosts {
  if (calibration.filament_bps === 0 && calibration.time_bps === 0) return costs;
  return {
    ...costs,
    grams: costs.grams * (1 + calibration.filament_bps / 10_000),
    hours: costs.hours * (1 + calibration.time_bps / 10_000),
  };
}

export function machineHourlyCosts(costs: Pick<PrintCosts, 'watts' | 'energy_cents_kwh' | 'machine_cents_hour'>) {
  const energyCents = costs.watts / 1000 * costs.energy_cents_kwh;
  return { energyCents, machineCents: costs.machine_cents_hour, totalCents: energyCents + costs.machine_cents_hour };
}

/** Store an all-inclusive rate in the existing numeric cost contract, with no separate energy charge. */
export function withCombinedMachineRate(costs: PrintCosts, centsHour: number): PrintCosts {
  return { ...costs, watts: 0, energy_cents_kwh: 0, machine_cents_hour: centsHour };
}

export function depreciationCentsHour(purchaseCents: number, usefulHours: number) {
  if (!Number.isFinite(purchaseCents) || purchaseCents < 0 || !Number.isFinite(usefulHours) || usefulHours <= 0) {
    throw new Error('Informe o valor da impressora e uma vida útil maior que zero.');
  }
  return purchaseCents / usefulHours;
}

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
  const hourly = machineHourlyCosts(costs);
  const energyCents = costs.hours * hourly.energyCents;
  const machineCents = costs.hours * hourly.machineCents;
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
  calculatePrintPrice(input); // validate before allocation can dilute invalid raw values
  const unitCosts = allocatePrintCosts(input, quantity, basis, cycles);
  const unit = calculatePrintPrice(unitCosts);
  const total = allocatePrintCosts(input, quantity, basis, cycles, 'batch');
  // Unit cost validation stays unchanged. Totals may exceed the per-input limit,
  // so sum the unrounded unit components before rounding the batch.
  const operating = total.grams * total.cents_per_gram
    + total.hours * machineHourlyCosts(total).totalCents;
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
  return { ...price, baseCents: batch.costTotalCents / quantity, suggestedCents };
}

/** Per-piece averages reconcile with the actual rounded batch, including percentage fees. */
export function averagePrintBatch(batch: ReturnType<typeof calculatePrintBatch>) {
  return {
    baseCents: batch.costTotalCents / batch.quantity,
    feesCents: batch.feesTotalCents / batch.quantity,
    profitCents: batch.profitTotalCents / batch.quantity,
    markupBps: batch.costTotalCents ? batch.profitTotalCents / batch.costTotalCents * 10_000 : null,
    marginBps: batch.revenueTotalCents ? batch.profitTotalCents / batch.revenueTotalCents * 10_000 : null,
  };
}

/** Store reusable rates, not project measurements or shared costs allocated for this quote. */
export function reusablePrintDefaults(input: PrintCosts, initial: Partial<PrintCosts> = {}, basis: PrintCostBasis = {}): PrintCosts {
  const previous = { ...defaultPrintCosts, ...initial };
  const result = { ...input, grams: previous.grams, hours: previous.hours };
  for (const field of printQuantityFields) {
    if (field === 'grams' || field === 'hours') continue;
    if (basis[field] && basis[field] !== 'piece') {
      const value = previous[field];
      if (value === undefined) delete (result as Partial<PrintCosts>)[field];
      else result[field] = value;
    }
  }
  return result;
}

export const MAX_PRINT_SCENARIOS = 16;
export const MAX_SCENARIO_QUANTITY = 1000;

export type PrintBatchScenario = { quantity: number; totals: PrintCosts };

const batchBasis: PrintCostBasis = {
  grams: 'batch', hours: 'batch', labor_cents: 'batch', finishing_cents: 'batch',
  packaging_cents: 'batch', other_cents: 'batch', fixed_fee_cents: 'batch',
};

export function captureBatchScenario(
  costs: PrintCosts, quantity: number, basis: PrintCostBasis,
): PrintBatchScenario {
  if (!validScenarioQuantity(quantity) || costs.grams <= 0 || costs.hours <= 0) {
    throw new Error('Informe peças, peso e tempo válidos para uma mesa.');
  }
  const totals = allocatePrintCosts(costs, quantity, { ...basis, grams: 'batch', hours: 'batch' }, 1, 'batch');
  calculatePrintBatch(totals, quantity, 0, batchBasis);
  return { quantity, totals };
}

export function validScenarioQuantity(quantity: number) {
  return Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_SCENARIO_QUANTITY;
}

export function compareBatchScenarios(scenarios: PrintBatchScenario[], price: number) {
  const options = scenarios.map(({ quantity, totals }) => {
    const batch = calculatePrintBatch(totals, quantity, price, batchBasis);
    return {
      ...batch, costPerUnit: batch.costTotalCents / quantity,
      feesBps: (totals.payment_fee_bps ?? 0) + (totals.tax_bps ?? 0),
      margin: batch.revenueTotalCents > 0 ? batch.profitTotalCents / batch.revenueTotalCents * 100 : null,
    };
  }).sort((a, b) => a.quantity - b.quantity);
  const recommended = options.reduce<typeof options[number] | undefined>((best, option) => {
    if (!best) return option;
    if (option.profitTotalCents / option.quantity > best.profitTotalCents / best.quantity) return option;
    return best;
  }, undefined);
  return { options, recommended };
}

export function simulateBatchSales(
  options: ReturnType<typeof compareBatchScenarios>['options'], quantity: number, price: number,
) {
  if (!validScenarioQuantity(quantity)) return undefined;
  const sameFees = options.every(option => option.feesBps === options[0]?.feesBps);
  // Prices and payment fee percentages describe a single sale. Use the exact
  // saved option when fees differ and a mixed plan would lack a single rate.
  const candidates = sameFees ? options : options.filter(option => option.quantity === quantity);
  type Plan = { cost: number; hours: number; tables: number; previous?: Plan; size: number };
  const plans: (Plan | undefined)[] = Array(quantity + 1);
  plans[0] = { cost: 0, hours: 0, tables: 0, size: 0 };
  for (let units = 1; units <= quantity; units++) {
    for (const option of candidates) {
      const previous = plans[units - option.quantity];
      if (!previous) continue;
      const plan: Plan = {
        cost: previous.cost + option.costTotalCents, hours: previous.hours + option.hoursTotal,
        tables: previous.tables + 1, previous, size: option.quantity,
      };
      if (!Number.isSafeInteger(plan.cost)) continue;
      const current = plans[units];
      if (!current || plan.cost < current.cost ||
          (plan.cost === current.cost && (plan.hours < current.hours ||
            (plan.hours === current.hours && plan.tables < current.tables)))) plans[units] = plan;
    }
  }
  const plan = plans[quantity];
  if (!plan) return undefined;
  const runs = new Map<number, number>();
  for (let step: Plan | undefined = plan; step?.size; step = step.previous) {
    runs.set(step.size, (runs.get(step.size) ?? 0) + 1);
  }
  const revenue = quantity * price;
  const profit = revenue - Math.round(revenue * (candidates[0]?.feesBps ?? 0) / 10_000) - plan.cost;
  return { runs, cost: plan.cost, hours: plan.hours, profit, margin: revenue > 0 ? profit / revenue * 100 : null };
}

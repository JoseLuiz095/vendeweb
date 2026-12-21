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
  const bestUnitMargin = options.reduce<typeof options[number] | undefined>((best, option) => {
    if (!best) return option;
    if (option.profitTotalCents / option.quantity > best.profitTotalCents / best.quantity) return option;
    return best;
  }, undefined);
  return { options, bestUnitMargin };
}

type BatchOption = ReturnType<typeof compareBatchScenarios>['options'][number];
type ProductionStep = {
  cost: number; seconds: number; tables: number; previous?: ProductionStep; size: number;
};
const initialStep: ProductionStep = { cost: 0, seconds: 0, tables: 0, size: 0 };

function productionFrontiers(options: BatchOption[], maximum: number, secondsAvailable: number) {
  const frontiers: ProductionStep[][] = [[initialStep]];
  for (let units = 1; units <= maximum; units++) {
    const candidates: ProductionStep[] = [];
    for (const option of options) {
      const runSeconds = Math.max(1, Math.ceil(option.hoursTotal * 3600 - 1e-8));
      for (const previous of frontiers[units - option.quantity] ?? []) {
        const seconds = previous.seconds + runSeconds;
        const cost = previous.cost + option.costTotalCents;
        if (seconds <= secondsAvailable && Number.isSafeInteger(cost)) {
          candidates.push({ cost, seconds, tables: previous.tables + 1, previous, size: option.quantity });
        }
      }
    }
    candidates.sort((a, b) => a.seconds - b.seconds || a.cost - b.cost || a.tables - b.tables);
    // Keep the cost/time alternatives that can still improve a larger plan.
    const frontier: ProductionStep[] = [];
    let cheapest = Infinity;
    for (const candidate of candidates) {
      if (candidate.cost >= cheapest) continue;
      frontier.push(candidate);
      cheapest = candidate.cost;
    }
    // With unrestricted time only the fastest and cheapest paths can improve either result.
    frontiers.push(secondsAvailable === Infinity && frontier.length > 2
      ? [frontier[0], frontier[frontier.length - 1]] : frontier);
  }
  return frontiers;
}

function proceeds(revenue: number, feesBps: number) {
  return revenue - Math.round(revenue * feesBps / 10_000);
}

function firstCovering(maximum: number, covers: (value: number) => boolean): number | null {
  if (!covers(maximum)) return null;
  let low = 0, high = maximum;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (covers(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

export type PrintProductionPlan = {
  produced: number; sold: number; surplus: number; cost: number; hours: number; revenue: number;
  profit: number; margin: number | null; profitPerHour: number; breakEvenPrice: number | null;
  breakEvenSales: number | null; runs: Map<number, number>;
};

export function planPrintProduction(options: BatchOption[], input: {
  demand: number; price: number; availableStock?: number; surplusLimit?: number; availableHours?: number;
}) {
  const { demand, price, availableStock = 0, surplusLimit = 0, availableHours } = input;
  if (!validScenarioQuantity(demand) || !Number.isSafeInteger(price) || price < 0 || price > 100_000_000 ||
      !Number.isSafeInteger(availableStock) || availableStock < 0 || !Number.isInteger(surplusLimit) ||
      surplusLimit < 0 || surplusLimit > MAX_SCENARIO_QUANTITY ||
      (availableHours !== undefined && (!Number.isFinite(availableHours) || availableHours < 0))) return undefined;
  const stockUsed = Math.min(availableStock, demand);
  const needed = demand - stockUsed;
  if (!needed) return { stockUsed, needed, best: undefined, fastest: undefined, partial: undefined };
  const maximum = needed + surplusLimit;
  const secondsAvailable = availableHours === undefined ? Infinity : Math.floor(availableHours * 3600 + 1e-8);
  const groups = new Map<number, BatchOption[]>();
  for (const option of options) {
    const current = groups.get(option.feesBps) ?? [];
    current.push(option);
    groups.set(option.feesBps, current);
  }

  type Choice = { step: ProductionStep; produced: number; fees: number; profit: number };
  let best: Choice | undefined;
  let fastest: Choice | undefined;
  let partial: Choice | undefined;
  for (const [fees, group] of groups) {
    const frontiers = productionFrontiers(group, maximum, secondsAvailable);
    for (let produced = 1; produced <= maximum; produced++) {
      const frontier = frontiers[produced];
      const cheapest = frontier.at(-1);
      if (!cheapest) continue;
      const revenue = Math.min(produced, needed) * price;
      const net = proceeds(revenue, fees);
      const choice = { step: cheapest, produced, fees, profit: net - cheapest.cost };
      if (produced < needed) {
        if (!partial || choice.profit > partial.profit ||
            (choice.profit === partial.profit && produced > partial.produced)) partial = choice;
        continue;
      }
      // Surplus has no revenue in this plan. Ties prefer fewer leftover units, then less machine time.
      if (!best || choice.profit > best.profit || (choice.profit === best.profit &&
          (produced < best.produced || (produced === best.produced && cheapest.seconds < best.step.seconds)))) best = choice;
      const quick = frontier[0];
      const alternative = { step: quick, produced, fees, profit: net - quick.cost };
      if (!fastest || quick.seconds < fastest.step.seconds || (quick.seconds === fastest.step.seconds &&
          (alternative.profit > fastest.profit || (alternative.profit === fastest.profit && produced < fastest.produced)))) fastest = alternative;
    }
  }

  const result = (choice?: Choice): PrintProductionPlan | undefined => {
    if (!choice) return undefined;
    const { step, produced, fees, profit } = choice;
    const sold = Math.min(produced, needed);
    const revenue = sold * price;
    const hours = step.seconds / 3600;
    const runs = new Map<number, number>();
    for (let current: ProductionStep | undefined = step; current?.size; current = current.previous) {
      runs.set(current.size, (runs.get(current.size) ?? 0) + 1);
    }
    return {
      produced, sold, surplus: produced - sold, cost: step.cost, hours, revenue, profit, runs,
      margin: revenue ? profit / revenue * 100 : null, profitPerHour: profit / hours,
      breakEvenPrice: firstCovering(100_000_000, cents => proceeds(cents * sold, fees) >= step.cost),
      breakEvenSales: firstCovering(produced, units => proceeds(units * price, fees) >= step.cost),
    };
  };
  return { stockUsed, needed, best: result(best), fastest: result(fastest), partial: result(partial) };
}

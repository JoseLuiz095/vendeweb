import test from 'node:test';
import assert from 'node:assert/strict';
import { captureBatchScenario, compareBatchScenarios, planPrintProduction, applyPrintCalibration, allocatePrintCosts, calculatePrintBatch, calculateAllocatedPrintPrice, defaultPrintCosts, machineHourlyCosts, withCombinedMachineRate, depreciationCentsHour, averagePrintBatch, reusablePrintDefaults } from '../src/modules/calculator.ts';

const defaults = Object.freeze({...defaultPrintCosts});
const calc = (input, quantity, basis={}, cycles=1) => {
  const costs = allocatePrintCosts(input, quantity, basis, cycles);
  const price = calculateAllocatedPrintPrice(input, quantity, basis, cycles);
  return { costs, price, ...calculatePrintBatch(input, quantity, price.suggestedCents, basis, cycles) };
};

test('legacy individual and serial printing preserve original business rules', () => {
  const single = calc(defaults, 1);
  assert.equal(single.price.baseCents, 1280);
  assert.equal(single.price.suggestedCents, 1829);
  for (const quantity of [2, 5, 10, 100]) {
    const batch = calc(defaults, quantity);
    assert.equal(batch.costTotalCents, 1280 * quantity);
    assert.equal(batch.gramsTotal, 20 * quantity);
    assert.equal(batch.hoursTotal, 2 * quantity);
    assert.equal(batch.price.baseCents, single.price.baseCents);
  }
});

test('whole sliced plate stays fixed and per-piece labor scales without double multiplication', () => {
  const input = Object.freeze({...defaults, grams: 100, hours: 3, labor_cents: 300, finishing_cents: 100, packaging_cents: 50});
  const basis = {grams:'batch', hours:'batch'};
  const batch = calc(input, 5, basis);
  assert.equal(batch.gramsTotal, 100);
  assert.equal(batch.hoursTotal, 3);
  assert.equal(batch.costTotalCents, 4110);
  assert.equal(batch.price.baseCents, 822);
  const next = calc(input, 10, basis);
  assert.equal(next.gramsTotal, 100);
  assert.equal(next.hoursTotal, 3);
  assert.equal(next.costTotalCents, 6360);
  assert.deepEqual(calc(input, 5, basis), batch);
  assert.deepEqual(input, {...defaults, grams:100,hours:3,labor_cents:300,finishing_cents:100,packaging_cents:50});
});

test('mixed cycle, batch and unit costs; repeated edits are reversible', () => {
  const input = Object.freeze({...defaults, grams:20, hours:3, labor_cents:300, finishing_cents:100, packaging_cents:50, other_cents:200, fixed_fee_cents:75, loss_bps:1000, payment_fee_bps:500, tax_bps:500});
  const basis = {hours:'cycle', labor_cents:'cycle', other_cents:'batch', fixed_fee_cents:'batch'};
  const original = calc(input, 6, basis, 2);
  assert.equal(original.hoursTotal, 6);
  assert.equal(original.gramsTotal, 120);
  assert.equal(original.costTotalCents, 4811);
  assert.equal(original.revenueTotalCents, original.price.suggestedCents * 6);
  assert.equal(original.profitTotalCents, original.revenueTotalCents-original.costTotalCents-original.feesTotalCents);
  for (const changed of [{...input,watts:130}, {...input,hours:4}, {...input,grams:10}, {...input,margin_bps:4000}]) {
    assert.notDeepEqual(calc(changed, 6, basis, 2), original);
  }
  assert.notDeepEqual(calc(input, 9, basis, 3), original);
  assert.deepEqual(calc(input, 6, basis, 2), original);
});

test('round total once and reject invalid quantity or cycles', () => {
  const input = {...defaults, grams:1, cents_per_gram:100, hours:0, labor_cents:0, finishing_cents:0};
  const basis = {grams:'batch'};
  for (const count of [3, 7, 1000]) {
    const batch = calc(input,count,basis);
    assert.equal(batch.costTotalCents,100);
    assert.ok(batch.price.suggestedCents > 0);
    assert.ok(batch.profitTotalCents >= 0);
  }
  for (const quantity of [0, -1, 1.5, NaN, 100001]) assert.throws(()=>calc(input,quantity,basis));
  assert.throws(()=>calc(input,2,{hours:'cycle'},3));
  assert.throws(()=>calc(input,2,{hours:'cycle'},0));
});

test('Kobra X: energia e depreciação separadas ou custo completo produzem o mesmo total', () => {
  const input = {...defaults, grams: 100, cents_per_gram: 10, hours: 3, watts: 150,
    energy_cents_kwh: 100, machine_cents_hour: depreciationCentsHour(310000, 5000),
    labor_cents: 0, finishing_cents: 0, margin_bps: 3000};
  assert.deepEqual(machineHourlyCosts(input), {energyCents: 15, machineCents: 62, totalCents: 77});
  const direct = withCombinedMachineRate(input, 77);
  assert.deepEqual(machineHourlyCosts(direct), {energyCents: 0, machineCents: 77, totalCents: 77});
  assert.equal(input.watts, 150);
  assert.throws(() => depreciationCentsHour(310000, 0));
  for (const [quantity, basis, cycles, expected] of [
    [1, {}, 1, 1231],
    [5, {}, 1, 6155],
    [5, {grams:'batch', hours:'batch'}, 1, 1231],
    [10, {grams:'cycle', hours:'cycle'}, 2, 2462],
  ]) {
    const a = calc(input, quantity, basis, cycles);
    const b = calc(direct, quantity, basis, cycles);
    assert.equal(a.costTotalCents, expected);
    assert.equal(b.costTotalCents, expected);
    assert.equal(a.price.suggestedCents, b.price.suggestedCents);
    assert.equal(a.profitTotalCents, b.profitTotalCents);
    assert.ok(Math.abs(a.price.energyCents + a.price.machineCents - b.price.machineCents) < 1e-9);
  }
});

test('averages reconcile exactly with batch totals, including fractional cents and fees', () => {
  const costs = {...defaults, grams: 1, cents_per_gram: 100, hours: 0,
    labor_cents: 0, finishing_cents: 0, margin_bps: 3000, payment_fee_bps: 499};
  const basis = {grams:'batch'};
  const total = calculatePrintBatch(costs, 3, 51, basis);
  const average = averagePrintBatch(total);
  assert.equal(total.costTotalCents, 100);
  assert.equal(average.baseCents, 100/3);
  assert.equal(average.feesCents, total.feesTotalCents/3);
  assert.equal(average.profitCents, total.profitTotalCents/3);
  assert.ok(Math.abs(average.baseCents + average.feesCents + average.profitCents - 51) < 1e-10);
  assert.throws(() => calculatePrintBatch({...costs, grams:-1}, 3, 51, basis));
});

test('store defaults preserve reusable rates without saving current plate quantities', () => {
  const input = withCombinedMachineRate({...defaults, grams:100, hours:3, labor_cents:5000, packaging_cents:200}, 77);
  const saved = reusablePrintDefaults(input, defaults, {grams:'batch', hours:'batch', labor_cents:'batch'});
  assert.equal(saved.grams, defaults.grams);
  assert.equal(saved.hours, defaults.hours);
  assert.equal(saved.labor_cents, defaults.labor_cents);
  assert.equal(saved.packaging_cents, 200);
  assert.equal(machineHourlyCosts(saved).totalCents, 77);
  assert.equal(saved.watts, 0);
});

import { PRINTER_POWER, powerMaterialFor, printerPowerReference, resolvePrinterPower } from '../src/printing/printerPower.ts';
test('matrix includes all 15 printer categories and explicit reference provenance', () => {
  assert.equal(Object.keys(PRINTER_POWER).length,15);
  for(const [id, matrix] of Object.entries(PRINTER_POWER)){
    for(const material of ['pla','petg','abs-asa','tpu','resin']){
      const ref=printerPowerReference(id,material);
      assert.ok(ref.note);
      assert.ok(ref.watts===null||Number.isFinite(ref.watts)&&ref.watts>0);
      assert.equal(ref.watts===null,ref.kind==='unavailable');
    }
  }
  assert.equal(printerPowerReference('bambu-a1','pla').watts,95);
  assert.equal(printerPowerReference('bambu-a1','petg').watts,140);
  assert.equal(printerPowerReference('bambu-a1','petg').kind,'estimate');
  assert.equal(printerPowerReference('bambu-a1-mini','petg').watts,75);
  assert.equal(printerPowerReference('bambu-h2d','petg').watts,150);
  assert.equal(printerPowerReference('msla-resin','petg').watts,null);
  assert.equal(powerMaterialFor('PETG / PLA'),'unknown');
  assert.equal(powerMaterialFor('pla-silk'),'pla');
  assert.equal(powerMaterialFor('PETG preto 1kg'),'petg');
});
test('power follows material, legacy reference migrates safely, measured power only applies to its combination',()=>{
  const base={printerId:'bambu-a1',baseline:95,material:'petg',legacyMaterial:'petg',legacyWatts:95};
  assert.equal(resolvePrinterPower(base).watts,140);
  assert.equal(resolvePrinterPower({...base,legacyWatts:165}).watts,165);
  const saved={material:'petg',mode:'manual',watts:165};
  assert.equal(resolvePrinterPower({...base,saved}).watts,165);
  assert.equal(resolvePrinterPower({...base,saved,material:'pla'}).watts,95);
  assert.equal(resolvePrinterPower({...base,saved,sessionWatts:null}).watts,140);
  assert.equal(resolvePrinterPower({...base,saved:{...saved,mode:'auto'},material:'pla'}).watts,95);
});

test('machine calibration uses the original estimate once and respects batch and cycle bases', () => {
  const raw = Object.freeze({...defaults, grams:100, hours:2});
  const adjustment = {filament_bps:800, time_bps:2500};
  const basis = {grams:'batch', hours:'cycle'};
  const calibrated = applyPrintCalibration(raw, adjustment);
  const batch = calculatePrintBatch(calibrated, 4, 1500, basis, 2);
  assert.equal(batch.gramsTotal, 108);
  assert.equal(batch.hoursTotal, 5);
  assert.equal(batch.costTotalCents, 4796);
  assert.equal(averagePrintBatch(batch).marginBps, 1204 / 6000 * 10_000);
  assert.equal(averagePrintBatch(batch).markupBps, 1204 / 4796 * 10_000);
  assert.deepEqual(applyPrintCalibration(raw, adjustment), calibrated);
  assert.equal(raw.grams, 100);
  assert.equal(raw.hours, 2);
  assert.equal(applyPrintCalibration(raw, {filament_bps:0,time_bps:0}), raw);
});

test('Santa: independently sliced plates support fixed-price comparisons and actual combinations', () => {
  const rates = {...defaults, cents_per_gram:6, watts:0, energy_cents_kwh:0, machine_cents_hour:77, labor_cents:0, finishing_cents:0};
  const single = captureBatchScenario({...rates, grams:82, hours:6.8}, 1, {});
  const twelve = captureBatchScenario({...rates, grams:114.48, hours:9+14/60}, 12, {});
  const {options, bestUnitMargin} = compareBatchScenarios([single,twelve], 800);
  assert.equal(options[0].profitTotalCents, -216);
  assert.equal(bestUnitMargin.quantity, 12);
  assert.equal(bestUnitMargin.gramsTotal, 114.48);
  assert.equal(bestUnitMargin.hoursTotal, 9+14/60);
  assert.equal(bestUnitMargin.costTotalCents, 1398);
  assert.equal(bestUnitMargin.profitTotalCents, 8202);
  const ten = planPrintProduction(options, {demand:10,price:800}).best;
  assert.deepEqual([...ten.runs], [[1,10]]);
  assert.equal(ten.profit, -2160);
  const twentyFour = planPrintProduction(options, {demand:24,price:800}).best;
  assert.deepEqual([...twentyFour.runs], [[12,2]]);
  assert.equal(twentyFour.cost, 2796);
  assert.equal(planPrintProduction([options[1]], {demand:10,price:800}).best, undefined);
  assert.deepEqual([...planPrintProduction(options, {demand:13,price:800}).best.runs].sort(), [[1,1],[12,1]].sort());
});

test('scenario keeps per-unit packaging and whole-table costs independently of time and material', () => {
  const costs = {...defaults, grams:100, hours:8, packaging_cents:50, finishing_cents:200, fixed_fee_cents:51, payment_fee_bps:250};
  const twelve = captureBatchScenario(costs, 12, {finishing_cents:'batch', fixed_fee_cents:'batch'});
  assert.equal(twelve.totals.grams, 100);
  assert.equal(twelve.totals.packaging_cents, 600);
  assert.equal(twelve.totals.finishing_cents, 200);
  assert.equal(twelve.totals.fixed_fee_cents, 51);
  const {options} = compareBatchScenarios([twelve], 801);
  const plan = planPrintProduction(options, {demand:24,price:801}).best;
  assert.equal(plan.profit, 24 * 801 - Math.round(24 * 801 * .025) - options[0].costTotalCents * 2);
});


test('production plan uses demand, deadline and stock before selecting mesas', () => {
  const rates = {...defaults, cents_per_gram:1, watts:0, machine_cents_hour:0, labor_cents:0, finishing_cents:0};
  const options = compareBatchScenarios([
    captureBatchScenario({...rates, grams:350, hours:1}, 1, {}),
    captureBatchScenario({...rates, grams:1000, hours:5}, 4, {}),
    captureBatchScenario({...rates, grams:1100, hours:7}, 6, {}),
  ], 500).options;
  const unconstrained = planPrintProduction(options, {demand:8,price:500});
  assert.equal(unconstrained.best.profit, 2200);
  assert.equal(unconstrained.best.hours, 9);
  assert.deepEqual([...unconstrained.best.runs].sort(), [[1,2],[6,1]]);
  assert.deepEqual([...unconstrained.fastest.runs], [[1,8]]);
  assert.equal(unconstrained.fastest.profit, 1200);
  const limited = planPrintProduction(options, {demand:8,price:500,availableHours:8.5});
  assert.deepEqual([...limited.best.runs], [[1,8]]);
  assert.equal(planPrintProduction(options, {demand:8,price:500,availableHours:7}).best, undefined);
  const stock = planPrintProduction(options, {demand:8,price:500,availableStock:2});
  assert.equal(stock.stockUsed, 2);
  assert.equal(stock.best.sold, 6);
  assert.deepEqual([...stock.best.runs], [[6,1]]);
  assert.equal(planPrintProduction(options, {demand:8,price:500,availableStock:9}).needed, 0);
});

test('leftovers incur costs without adding revenue; break-even reflects fees and unsold pieces', () => {
  const rates = {...defaults, cents_per_gram:1, watts:0, machine_cents_hour:0, labor_cents:0, finishing_cents:0, payment_fee_bps:1000};
  const options = compareBatchScenarios([
    captureBatchScenario({...rates, grams:350, hours:1}, 1, {}),
    captureBatchScenario({...rates, grams:1000, hours:5}, 4, {}),
    captureBatchScenario({...rates, grams:1100, hours:7}, 6, {}),
  ], 500).options;
  const exact = planPrintProduction(options, {demand:5,price:500});
  assert.equal(exact.best.cost, 1350);
  const surplus = planPrintProduction(options, {demand:5,price:500,surplusLimit:1});
  assert.equal(surplus.best.produced, 6);
  assert.equal(surplus.best.sold, 5);
  assert.equal(surplus.best.profit, 1150);
  assert.equal(surplus.best.breakEvenPrice, 245);
  assert.equal(surplus.best.breakEvenSales, 3);
  const loss = planPrintProduction(options, {demand:5,price:100,surplusLimit:1});
  assert.equal(loss.best.profit, -650);
  assert.equal(loss.best.breakEvenSales, null);
});

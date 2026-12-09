import test from 'node:test';
import assert from 'node:assert/strict';
import { allocatePrintCosts, calculatePrintBatch, calculateAllocatedPrintPrice, defaultPrintCosts } from '../src/modules/calculator.ts';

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

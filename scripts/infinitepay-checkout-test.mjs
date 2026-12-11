import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import {
  onlinePaymentToken, readOnlinePaymentToken, readInfinitePayLink, sealInfinitePayKey, openInfinitePayKey,
} from '../supabase/functions/_shared/infinitePay.ts';

test('credentials and order capabilities are scoped', async () => {
  globalThis.Deno = { env: { get: () => 'test-secret-for-infinitepay-at-least-32-bytes' } };
  const store = randomUUID(), order = randomUUID();
  const key = await sealInfinitePayKey(store, 'test credential');
  assert.equal(await openInfinitePayKey(store, key), 'test credential');
  await assert.rejects(openInfinitePayKey(randomUUID(), key));
  const token = await onlinePaymentToken(order, store, 19.99);
  assert.equal((await readOnlinePaymentToken(token)).orderId, order);
  await assert.rejects(readOnlinePaymentToken(token + 'zz'));
});

test('only links for the connected InfiniteTag are accepted', () => {
  const url = 'https://checkout.infinitepay.io/sualoja/abc';
  assert.deepEqual(readInfinitePayLink({ checkout_url: url }, 'sualoja'), { url, slug: 'abc' });
  assert.throws(() => readInfinitePayLink({ checkout_url: url }, 'outraloja'));
  assert.throws(() => readInfinitePayLink({ checkout_url: 'https://example.test/sualoja/abc' }, 'sualoja'));
  assert.throws(() => readInfinitePayLink({ link: url, slug: 'another' }, 'sualoja'));
});

test('verified Pix and card payments apply once, with tenant and accounting checks', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create table food_stores(id uuid primary key);
      create table food_orders(id uuid primary key, store_id uuid references food_stores(id), total numeric, status text,
        payment_method text, payment_status text, payment_received_at timestamptz, unique(id, store_id));
      create table food_financial_entries(order_id uuid, store_id uuid, amount numeric, source text, status text, notes text);
      grant all on food_orders to service_role;`);
    await db.exec(readFileSync('supabase/migrations/20261210170000_food_infinitepay_checkout.sql', 'utf8'));
    const store = randomUUID(), anotherStore = randomUUID();
    await db.query('insert into food_stores values ($1),($2)', [store, anotherStore]);
    const order = async (status = 'received', discount = 0) => {
      const id = randomUUID(), reference = randomUUID();
      await db.query("insert into food_orders values ($1,$2,20,$3,'pix','pending',null)", [id, store, status]);
      const statement = `insert into food_infinitepay_attempts
        (order_id,store_id,reference,base_cents,pix_discount,handle,sealed_key,expires_at,provider_slug)
        values ($1,$2,$3,2000,$4,'loja','sealed',now(),'slug')`;
      await assert.rejects(db.query(statement, [id, anotherStore, reference, discount]));
      await db.query(statement, [id, store, reference, discount]);
      return { id, reference };
    };
    const apply = async (target, { slug = 'slug', amount = 2000, paid = 2000, method = 'pix' } = {}) =>
      (await db.query('select food_infinitepay_apply_v1($1,$2,$3,$4,$5,$6) status',
        [target.reference, slug, randomUUID(), amount, paid, method])).rows[0].status;
    const pix = await order('received', 5), card = await order(), cancelled = await order('cancelled'), wrongAmount = await order();
    await db.exec('set role anon');
    await assert.rejects(apply(pix));
    await assert.rejects(db.query('select * from food_infinitepay_connections'));
    await db.exec('reset role');
    await db.exec('set role service_role');
    assert.equal(await apply(pix, { slug: 'different', paid: 1900 }), 'unknown');
    assert.equal(await apply(pix, { paid: 1900 }), 'paid');
    assert.equal(await apply(pix, { paid: 1900 }), 'paid');
    assert.equal(await apply(card, { paid: 2300, method: 'card' }), 'paid');
    assert.equal(await apply(cancelled), 'review');
    assert.equal(await apply(wrongAmount, { paid: 1500 }), 'review');
    await db.exec('reset role');
    for (const current of [pix, card]) {
      const response = await db.query("insert into food_financial_entries values ($1,$2,20,'order','paid',null) returning amount",
        [current.id, store]);
      assert.equal(Number(response.rows[0].amount), current === pix ? 19 : 20);
    }
    const result = await db.query('select payment_status,status,payment_method from food_orders where id=$1', [card.id]);
    assert.deepEqual(result.rows[0], { payment_status: 'paid', status: 'received', payment_method: 'card' });
    const pending = await db.query('select payment_status from food_orders where id=$1', [cancelled.id]);
    assert.equal(pending.rows[0].payment_status, 'pending');
  } finally {
    await db.close();
  }
});

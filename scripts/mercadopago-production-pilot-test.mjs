import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  allowed,
  paymentState,
  random,
  STORE,
  vault,
  verifiedSeller,
} from "../supabase/functions/food-mp-pix-pilot/pilot.ts";

test("only active DuoForma managers with a valid membership", () => {
  const m = {
    store_id: STORE,
    role: "owner",
    active: true,
    food_stores: { active: true, access_status: "online" },
  };
  assert.ok(allowed(STORE, m));
  assert.ok(allowed(STORE, { ...m, role: "admin" }));
  assert.ok(!allowed(crypto.randomUUID(), m));
  for (
    const change of [
      { store_id: crypto.randomUUID() },
      { active: false },
      { role: "staff" },
      { must_change_password: true },
      { food_stores: { active: false } },
    ]
  ) assert.ok(!allowed(STORE, { ...m, ...change }));
});
test("reject test or unrelated sellers and altered ciphertext", async () => {
  const user = { id: 42, site_id: "MLB", tags: [] };
  assert.ok(verifiedSeller(user, "42"));
  assert.ok(!verifiedSeller(user, "43"));
  assert.ok(!verifiedSeller({ ...user, tags: ["test_user"] }, "42"));
  const key = random(),
    v = await vault(key, "token:42"),
    other = await vault(key, "token:43");
  const box = await v.seal("synthetic");
  assert.equal(await v.open(box), "synthetic");
  await assert.rejects(other.open(box));
  await assert.rejects(v.open(box + "A"));
});
test("only matching production Pix can confirm", () => {
  const row = {
    seller: "42",
    cents: 100,
    reference: crypto.randomUUID(),
    payment_id: "24",
  };
  const p = {
    id: 24,
    external_reference: row.reference,
    live_mode: true,
    transaction_amount: 1,
    transaction_amount_refunded: 0,
    currency_id: "BRL",
    payment_method_id: "pix",
    status: "approved",
    status_detail: "accredited",
    collector_id: 42,
  };
  assert.equal(paymentState(p, row), "confirmed");
  for (
    const patch of [
      { id: 23 },
      { live_mode: false },
      { collector_id: 1 },
      { currency_id: "USD" },
      { payment_method_id: "card" },
      { external_reference: "other" },
      { transaction_amount: 1.01 },
    ]
  ) assert.throws(() => paymentState({ ...p, ...patch }, row));
  for (
    const patch of [{ transaction_amount_refunded: 1 }, { status: "pending" }, {
      status: "refunded",
    }, { status_detail: "other" }]
  ) assert.equal(paymentState({ ...p, ...patch }, row), "review");
  assert.equal(
    paymentState({
      ...p,
      status: "pending",
      date_of_expiration: new Date(Date.now() + 60000).toISOString(),
    }, row),
    "pending",
  );
});
test("isolated table, no client access, one reservation wins", async () => {
  const db = new PGlite();
  try {
    const other = crypto.randomUUID();
    await db.exec(
      `create role anon; create role authenticated; create role service_role bypassrls;
 create table food_stores(id uuid primary key);insert into food_stores values ('${STORE}'),('${other}');`,
    );
    await db.exec(
      readFileSync(
        new URL(
          "../supabase/migrations/20261211124901_food_mp_pix_pilot.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(
        db.query("select * from food_mp_pix_pilot"),
        /permission denied/,
      );
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const insert = (id) =>
      db.query(
        "insert into food_mp_pix_pilot(store_id,actor,seller,token_box) values($1,gen_random_uuid(),'42','synthetic') returning revision",
        [id],
      );
    await assert.rejects(insert(other), /check constraint/);
    const { rows: [{ revision }] } = await insert(STORE);
    await assert.rejects(insert(STORE), /duplicate key/);
    const reserve = () =>
      db.query(
        "update food_mp_pix_pilot set reference=gen_random_uuid(),cents=100,revision=gen_random_uuid() where revision=$1 returning reference",
        [revision],
      );
    assert.equal((await reserve()).rows.length, 1);
    assert.equal((await reserve()).rows.length, 0);
  } finally {
    await db.close();
  }
});

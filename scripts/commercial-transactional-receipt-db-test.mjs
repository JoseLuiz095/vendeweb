import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const db = new PGlite();
let checks = 0;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const ok = (cond, label) => {
  assert.ok(cond, label);
  checks++;
  console.log('OK ' + label);
};
const reject = async (fn, label) => {
  await assert.rejects(fn);
  checks++;
  console.log('OK ' + label);
};

const storeA = randomUUID();
const storeB = randomUUID();
const ownerA = randomUUID();
const ownerB = randomUUID();
const kitchenA = randomUUID();

const claim = async (userId, role = 'authenticated') => {
  await db.exec('reset role');
  await q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: userId, role })]);
  await db.exec('set role ' + role);
};

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
    $$;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(auth.jwt()->>'sub', '')::uuid
    $$;
    create table auth.users (id uuid primary key);
    create table public.food_stores (id uuid primary key, active boolean default true, visual_theme jsonb);
    create table public.food_orders (id uuid primary key, store_id uuid references public.food_stores(id), delivery_type text, status text);
    create table public.food_store_users (store_id uuid, user_id uuid, role text, active bool default true, must_change_password bool default false);
    create table public.food_financial_entries (
      id uuid primary key default gen_random_uuid(),
      store_id uuid not null references public.food_stores(id),
      direction text not null,
      source text not null,
      order_id uuid,
      category_id uuid,
      description text not null,
      amount numeric(12,2) not null,
      occurred_on date not null default current_date,
      due_on date,
      paid_at timestamptz,
      status text not null default 'paid',
      payment_method text,
      counterparty text,
      document_type text not null default 'none',
      document_number text,
      notes text,
      created_by uuid,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      inventory_purchase_id uuid
    );
    create function public.food_is_platform_admin() returns boolean language sql stable as $$ select false $$;
    create function public.food_can_manage_finance(p_store uuid) returns boolean language sql stable as $$
      select exists (
        select 1 from public.food_store_users u
        where u.store_id = p_store and u.user_id = auth.uid()
          and coalesce(u.active, true) = true and u.role in ('owner', 'admin', 'manager', 'finance')
      );
    $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant select on public.food_stores, public.food_store_users to authenticated, service_role;
    grant select, insert on public.food_financial_entries to authenticated, service_role;
  `);

  await db.exec(readFileSync('supabase/migrations/20261215190000_food_commercial_suite.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261216080000_food_commercial_suite_concurrency.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261228143000_food_commercial_transactional_receipts.sql', 'utf8'));

  await q('insert into auth.users(id) values($1),($2),($3)', [ownerA, ownerB, kitchenA]);
  await q('insert into public.food_stores(id) values($1),($2)', [storeA, storeB]);
  await q(
    "insert into public.food_store_users(store_id, user_id, role, active) values ($1,$3,'owner',true),($2,$4,'owner',true),($1,$5,'kitchen',true)",
    [storeA, storeB, ownerA, ownerB, kitchenA],
  );

  await claim(ownerA);
  const initialPayload = {
    serviceOrders: [
      { id: 'os-1', number: 'OS-101', status: 'ready', customerName: 'Carlos', total: 180.5 },
      { id: 'os-cancelled', number: 'OS-102', status: 'cancelled', customerName: 'Ana', total: 90 },
    ],
    creditAccounts: [
      {
        id: 'cr-1',
        contractNumber: 'CR-2026',
        customerName: 'Maria',
        installments: [
          { number: 1, dueDate: '2026-12-28', amount: 120.25, status: 'pending' },
          { number: 2, dueDate: '2027-01-28', amount: 120.25, status: 'pending' },
        ],
      },
    ],
  };
  await one('select public.food_commercial_suite_save_v2($1, $2::jsonb, 0) as res', [storeA, JSON.stringify(initialPayload)]);

  // 1. Recebimento transacional de O.S.
  const r1 = (await one("select public.food_commercial_receive_v1($1, 'service_order', 'os-1', 0, 180.50, 'pix', '2026-12-28', 1) as res", [storeA])).res;
  ok(r1.idempotent === false && r1.revision === 2 && Boolean(r1.financial_entry_id), 'recebe O.S. atomicamente e incrementa revisão para 2');

  // 2. Idempotência no reenvio
  const r1Retry = (await one("select public.food_commercial_receive_v1($1, 'service_order', 'os-1', 0, 180.50, 'pix', '2026-12-28', 1) as res", [storeA])).res;
  ok(r1Retry.idempotent === true && r1Retry.financial_entry_id === r1.financial_entry_id && r1Retry.revision === 2, 'reenvio de O.S. é idempotente sem duplicar financeiro');

  // 3. Recebimento de parcela de crediário
  const r2 = (await one("select public.food_commercial_receive_v1($1, 'credit_installment', 'cr-1', 1, 120.25, 'cash', '2026-12-28', 2) as res", [storeA])).res;
  ok(r2.idempotent === false && r2.revision === 3 && Boolean(r2.financial_entry_id), 'recebe parcela de crediário atomicamente e incrementa revisão para 3');

  // 4. Conflito de revisão obsoleta na parcela 2
  await reject(
    () => one("select public.food_commercial_receive_v1($1, 'credit_installment', 'cr-1', 2, 120.25, 'card', '2026-12-28', 1)", [storeA]),
    'rejeita revisão obsoleta (stale revision)',
  );

  // 5. Rejeita O.S. cancelada
  await reject(
    () => one("select public.food_commercial_receive_v1($1, 'service_order', 'os-cancelled', 0, 90.00, 'pix', '2026-12-28', 3)", [storeA]),
    'rejeita recebimento de O.S. cancelada',
  );

  // 6. Confere entradas no financeiro
  await db.exec('reset role');
  const finRows = await q('select description, amount, payment_method, status, document_number from public.food_financial_entries where store_id = $1 order by created_at asc', [storeA]);
  ok(finRows.length === 2 && Number(finRows[0].amount) === 180.5 && Number(finRows[1].amount) === 120.25, 'exatamente 2 lançamentos pagos criados no financeiro');

  // 7. Isolamento multi-tenant e papel sem permissão
  await claim(ownerB);
  await reject(
    () => one("select public.food_commercial_receive_v1($1, 'credit_installment', 'cr-1', 2, 120.25, 'pix', '2026-12-28', 3)", [storeA]),
    'owner de outra loja bloqueado',
  );

  await claim(kitchenA);
  await reject(
    () => one("select public.food_commercial_receive_v1($1, 'credit_installment', 'cr-1', 2, 120.25, 'pix', '2026-12-28', 3)", [storeA]),
    'papel kitchen bloqueado no recebimento financeiro',
  );

  console.log(`commercial-transactional-receipt-db-test.mjs: ${checks} verificações aprovadas.`);
} finally {
  await db.close();
}

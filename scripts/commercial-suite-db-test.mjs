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
const inactiveA = randomUUID();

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
    create table public.food_stores (id uuid primary key, active boolean default true);
    create table public.food_store_users (store_id uuid, user_id uuid, role text, active bool default true);
    create function public.food_is_platform_admin() returns boolean language sql stable as $$ select false $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant select on public.food_stores, public.food_store_users to authenticated, service_role;
  `);

  await db.exec(readFileSync('supabase/migrations/20261215190000_food_commercial_suite.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261216080000_food_commercial_suite_concurrency.sql', 'utf8'));

  await q('insert into auth.users(id) values($1),($2),($3),($4)', [ownerA, ownerB, kitchenA, inactiveA]);
  await q('insert into public.food_stores(id) values($1),($2)', [storeA, storeB]);
  await q(
    "insert into public.food_store_users(store_id, user_id, role, active) values ($1,$3,'owner',true),($2,$4,'owner',true),($1,$5,'kitchen',true),($1,$6,'manager',false)",
    [storeA, storeB, ownerA, ownerB, kitchenA, inactiveA],
  );

  // 1. Anon bloqueado
  await claim(null, 'anon');
  await reject(() => one('select public.food_commercial_suite_get_v1($1)', [storeA]), 'anon bloqueado no GET');
  await reject(() => one('select public.food_commercial_suite_save_v1($1, $2::jsonb)', [storeA, '{}']), 'anon bloqueado no SAVE');

  // 2. Acesso direto à tabela privada bloqueado
  await claim(ownerA);
  await reject(() => q('select * from food_commercial_private.store_suite'), 'leitura direta na tabela privada bloqueada');

  // 3. Leitura inicial da Loja A
  const initial = (await one('select public.food_commercial_suite_get_v1($1) as res', [storeA])).res;
  ok(initial.revision === 0 && Object.keys(initial.payload).length === 0, 'leitura inicial retorna revision 0 e payload vazio');

  // 4. Gravação e incremento de revisão + auditoria
  const payload1 = {
    tablesCount: 20,
    serviceOrders: [{ id: 'os1', number: 'OS-0001', status: 'received', total: 150 }],
    quotes: [{ id: 'q1', number: 'ORC-0001', total: 420 }],
    creditAccounts: [{ id: 'c1', contractNumber: 'CR-0001', totalAmount: 300 }],
    nfeHistory: [{ id: 'n1', numero: '12345' }],
  };
  const saved1 = (await one('select public.food_commercial_suite_save_v1($1, $2::jsonb) as res', [storeA, JSON.stringify(payload1)])).res;
  ok(saved1.revision === 1, 'primeira gravação define revision = 1');

  const saved2 = (await one('select public.food_commercial_suite_save_v1($1, $2::jsonb) as res', [storeA, JSON.stringify({ ...payload1, tablesCount: 24 })])).res;
  ok(saved2.revision === 2, 'segunda gravação incrementa revision = 2');

  const loadedA = (await one('select public.food_commercial_suite_get_v1($1) as res', [storeA])).res;
  ok(loadedA.revision === 2 && loadedA.payload.tablesCount === 24 && loadedA.payload.serviceOrders.length === 1, 'dados persistidos retornam corretamente na Loja A');

  // 5. Isolamento multi-tenant
  await claim(ownerB);
  await reject(() => one('select public.food_commercial_suite_get_v1($1)', [storeA]), 'owner da Loja B não lê dados da Loja A');
  await reject(() => one('select public.food_commercial_suite_save_v1($1, $2::jsonb)', [storeA, '{"tablesCount":1}']), 'owner da Loja B não sobrescreve Loja A');

  // 6. Papel kitchen e membro inativo bloqueados
  await claim(kitchenA);
  await reject(() => one('select public.food_commercial_suite_save_v1($1, $2::jsonb)', [storeA, '{}']), 'papel kitchen bloqueado na escrita');
  await claim(inactiveA);
  await reject(() => one('select public.food_commercial_suite_get_v1($1)', [storeA]), 'membro inativo bloqueado');

  // 7. Payload inválido (array JSON) rejeitado
  await claim(ownerA);
  await reject(() => one('select public.food_commercial_suite_save_v1($1, $2::jsonb)', [storeA, '[]']), 'array JSON rejeitado no payload');

  await db.exec('reset role');
  const auditCount = (await one('select count(*)::int as c from food_commercial_private.audit where store_id = $1', [storeA])).c;
  ok(auditCount === 2, 'trilha de auditoria registrou exatamente 2 revisões');

  // 8. Controle otimista de concorrência (save_v2)
  await claim(ownerA);
  const v2ok = (await one('select public.food_commercial_suite_save_v2($1, $2::jsonb, $3) as res', [storeA, JSON.stringify({ ...payload1, tablesCount: 28 }), 2])).res;
  ok(v2ok.revision === 3, 'save_v2 aceita revisão esperada atual (2 -> 3)');

  await reject(
    () => one('select public.food_commercial_suite_save_v2($1, $2::jsonb, $3)', [storeA, JSON.stringify({ ...payload1, tablesCount: 99 }), 2]),
    'save_v2 rejeita revisão obsoleta (stale revision) sem sobrescrever',
  );
  const afterConflict = (await one('select public.food_commercial_suite_get_v1($1) as res', [storeA])).res;
  ok(afterConflict.revision === 3 && afterConflict.payload.tablesCount === 28, 'dados da revisão 3 preservados após conflito');

  console.log(`commercial-suite-db-test.mjs: ${checks} verificações aprovadas.`);
} finally {
  await db.close();
}

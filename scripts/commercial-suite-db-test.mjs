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
    create table public.food_stores (id uuid primary key, active boolean default true, visual_theme jsonb);
    create table public.food_orders (
      id uuid primary key, store_id uuid references public.food_stores(id), delivery_type text, status text
    );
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

  await db.exec('reset role');
  await db.exec(readFileSync('supabase/migrations/20261221130000_food_service_quote_acceptance.sql', 'utf8'));
  await q("update public.food_stores set visual_theme = $2::jsonb where id=$1", [storeA, JSON.stringify({ businessSegment: "services" })]);
  await claim(ownerA);
  const proposal = {
    id: randomUUID(), number: 'ORC-0002', status: 'open', customerName: 'Cliente fictício',
    total: 300, discount: 0, serviceDueDate: '2027-01-12', createdAt: '2026-12-20T15:00:00Z',
    items: [{ name: 'Instalação', quantity: 1, unitPrice: 300, total: 300 }],
  };
  const accept = (quote, responsible = 'Ana') => one(
    'select public.food_service_accept_quote_v1($1, $2::jsonb, $3) as res',
    [storeA, JSON.stringify(quote), responsible],
  ).then(({ res }) => res);
  const save = (payload, revision) => one(
    'select public.food_commercial_suite_save_v2($1, $2::jsonb, $3) as res',
    [storeA, JSON.stringify(payload), revision],
  );
  await save({ ...afterConflict.payload, quotes: [proposal] }, 3);
  await reject(() => accept({ ...proposal, total: 200 }), 'recusa versão desatualizada');
  await reject(() => accept(proposal, ''), 'falha de validação deixa o orçamento em aberto');
  await db.exec(`reset role;
    create function food_commercial_private.test_fail_suite_update() returns trigger
      language plpgsql as $$begin raise exception 'Falha de gravação simulada'; end$$;
    create trigger test_fail_suite_update before update on food_commercial_private.store_suite
      for each row execute function food_commercial_private.test_fail_suite_update();
  `);
  await claim(ownerA);
  await reject(() => accept(proposal), 'falha após registrar o aceite reverte a transação');
  await db.exec('reset role');
  const failedWrites = await one('select count(*)::int count from food_commercial_private.service_quote_acceptances');
  ok(failedWrites.count === 0, 'falha não deixa aceite órfão');
  await db.exec('drop trigger test_fail_suite_update on food_commercial_private.store_suite');
  await claim(ownerA);
  const accepted = await accept(proposal);
  const replay = await accept(proposal);
  ok(accepted.revision === replay.revision && accepted.number === replay.number, 'reenvio recupera a mesma OS');
  ok(accepted.payload.serviceOrders.length === 2 && accepted.payload.serviceOrders[0].total === 300,
    'criação preserva OS legada e copia o preço aceito');
  await reject(() => save(afterConflict.payload, accepted.revision), 'salvamento genérico preserva o aceite');
  const amendment = {
    ...proposal, id: randomUUID(), revisesQuoteId: proposal.id, total: 400,
    createdAt: '2026-12-20T16:00:00Z',
    items: [{ name: 'Instalação com reforço', quantity: 1, unitPrice: 400, total: 400 }],
  };
  const latest = { ...amendment, id: randomUUID(), createdAt: '2026-12-20T17:00:00Z' };
  await save({ ...accepted.payload, quotes: [...accepted.payload.quotes, amendment, latest] }, accepted.revision);
  await reject(() => accept(amendment), 'recusa aditivo substituído');
  const revised = await accept(latest);
  ok(revised.number === accepted.number && revised.payload.serviceOrders.length === 2 &&
    revised.payload.serviceOrders[0].total === 400 &&
    revised.payload.quotes.find((quote) => quote.id === proposal.id).total === 300,
  'aditivo atualiza a mesma OS e preserva o aceite inicial');
  await claim(ownerB);
  await reject(() => accept(latest), 'aceite de outra loja é bloqueado');
  await db.exec('reset role');
  await db.exec(readFileSync('supabase/migrations/20261221131000_food_florist_delivery_attempts.sql', 'utf8'));
  await q("update public.food_stores set visual_theme=jsonb_build_object('businessSegment', 'florist') where id=$1", [storeA]);
  const delivery = randomUUID();
  const pickup = randomUUID();
  await q("insert into public.food_orders values ($1,$3,'delivery','confirmed'), ($2,$3,'pickup','confirmed')",
    [delivery, pickup, storeA]);
  const attempt = randomUUID();
  const record = (id, token = attempt) => q(
    'select public.food_florist_delivery_attempt_v1($1, $2, $3, $4)',
    [storeA, id, token, 'Destinatária ausente'],
  );
  await claim(ownerB);
  await reject(() => record(delivery), 'tentativa de entrega de outra loja é bloqueada');
  await claim(ownerA);
  await reject(() => record(pickup), 'retirada fica fora das tentativas de entrega');
  await record(delivery);
  await record(delivery);
  await record(delivery, randomUUID());
  await db.exec('reset role');
  const { florist_delivery_attempts: attempts } = await one(
    'select florist_delivery_attempts from public.food_orders where id=$1', [delivery],
  );
  ok(attempts.length === 2 && attempts[0].reason === 'Destinatária ausente', 'reenvio deduplicado e nova tentativa preservada');
  console.log(`commercial-suite-db-test.mjs: ${checks} verificações aprovadas.`);
} finally {
  await db.close();
}

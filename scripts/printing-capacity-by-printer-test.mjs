import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
const store = id(1);
const other = id(2);
const day = '2026-12-20';
const migration = name => readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
const capacity = async (action, hours = null, job = null, printer = null, target = store) =>
  (await db.query('select public.food_print_capacity_v2($1,$2,$3,$4,$5,$6) as result', [target, action, day, hours, job, printer])).rows[0].result;

try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth; create schema food_modules_private;
    create function auth.uid() returns uuid language sql as 'select ''${id(9)}''::uuid';
    create function public.food_is_store_admin(uuid) returns boolean language sql as 'select $1 = ''${store}''::uuid';
    create function food_modules_private.food_modules_enabled(uuid,text) returns boolean language sql as 'select true';
    create table public.food_stores(id uuid primary key);
    create table public.food_business_profiles(store_id uuid, primary_segment text);
    create table public.food_print_jobs(id uuid primary key, store_id uuid, status text, quantity int, plan jsonb);
    create table public.food_print_external_models(id uuid primary key);
    create table public.food_print_records(id uuid primary key);
    insert into public.food_stores values ('${store}'), ('${other}');
    insert into public.food_business_profiles values ('${store}', 'printing3d'), ('${other}', 'printing3d');
    insert into public.food_print_jobs values
      ('${id(3)}', '${store}', 'waiting', 2, '{"hours":2,"time_basis":"piece"}'),
      ('${id(4)}', '${store}', 'waiting', 1, '{"hours":4}'),
      ('${id(5)}', '${other}', 'waiting', 1, '{"hours":1}');
  `);
  const legacy = migration('20261206193000_food_printing3d_fulfillment_and_stock_sync.sql').split('-- 2. Padronização')[0];
  await db.exec(legacy + '\ncommit;');
  const callLegacy = async (action, hours, job = null) =>
    (await db.query('select public.food_print_capacity_v1($1,$2,$3,$4,$5) as result', [store, action, day, hours, job])).rows[0].result;
  await callLegacy('set_capacity', 12);
  await callLegacy('schedule', null, id(3));
  await db.exec(migration('20261211170000_food_print_capacity_by_printer.sql'));

  assert.equal((await capacity('get')).slots[0].printer_key, null);
  await capacity('set_printer', 6, null, 'Bambu A1');
  await capacity('set_printer', 6, null, 'Ender');
  assert.deepEqual((await capacity('schedule', null, id(3), ' bambu A1 ')).printers.map(printer => printer.used_hours), [4, 0]);
  await assert.rejects(capacity('schedule', null, id(4), 'Bambu A1'), /não cabe.*impressora/);
  assert.equal((await capacity('get')).slots.length, 1);
  await assert.rejects(capacity('set_printer', 3, null, 'Bambu A1'), /lotes já alocados/);
  await assert.rejects(capacity('schedule', null, id(4), 'Inexistente'), /cadastrada/);
  await assert.rejects(capacity('schedule', null, id(5), 'Ender'));
  await assert.rejects(capacity('get', null, null, null, other), /Gestão da oficina/);
  await assert.rejects(db.query(`update public.food_print_jobs set plan='{"hours":4,"time_basis":"piece"}' where id=$1`, [id(3)]), /não cabe.*impressora/);
  await capacity('schedule', null, id(4), 'Ender');
  await capacity('unschedule', null, id(3));
  assert.equal((await capacity('set_printer', 0, null, 'Bambu A1')).printers[0].hours, 0);
  assert.equal((await callLegacy('get', null)).used_hours, 4);

  const acl = (await db.query(`select
    has_function_privilege('anon', 'public.food_print_capacity_v2(uuid,text,date,numeric,uuid,text)', 'execute') as anonymous,
    has_function_privilege('authenticated', 'public.food_print_capacity_v2(uuid,text,date,numeric,uuid,text)', 'execute') as administrator,
    has_table_privilege('authenticated', 'public.food_print_capacity_printers', 'insert') as direct_insert`)).rows[0];
  assert.deepEqual(acl, { anonymous: false, administrator: true, direct_insert: false });
  console.log('Agenda 3D por impressora validada: legado, capacidade, edição do plano, manutenção e isolamento.');
} finally {
  await db.close();
}

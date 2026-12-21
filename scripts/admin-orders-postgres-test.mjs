/** PostgreSQL 17 real, temporário e restrito ao loopback. Não aceita DB URL. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdtemp, rm, realpath } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { randomBytes, randomUUID } from 'node:crypto';

assert.notEqual(process.getuid?.(), 0, 'Execute este runner como usuário sem privilégios.');
assert.ok(process.env.FOOD_DB_TEST_RUNTIME, 'Defina FOOD_DB_TEST_RUNTIME para as dependências isoladas.');
const requireRuntime = createRequire(path.join(path.resolve(process.env.FOOD_DB_TEST_RUNTIME), 'food-db-test.cjs'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(requireRuntime.resolve('embedded-postgres')));
const pg = requireRuntime('pg');
const password = randomBytes(24).toString('hex');

const parent = await realpath(tmpdir());
const dir = await mkdtemp(path.join(parent, 'food-admin-orders-'));
const socket = net.createServer();
await new Promise((resolve, reject) => { socket.once('error', reject); socket.listen(0, '127.0.0.1', resolve); });
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));

const config = {
  host: '127.0.0.1', port, user: 'postgres', database: 'postgres', password,
  connectionTimeoutMillis: 10000, options: '-c statement_timeout=20000 -c lock_timeout=15000',
};
const server = new EmbeddedPostgres({
  databaseDir: path.join(dir, 'data'), port, user: 'postgres', password,
  authMethod: 'scram-sha-256', persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-h', '127.0.0.1', '-c', 'log_statement=none', '-c', 'log_min_error_statement=panic'],
  onLog: () => {}, onError: () => {},
});

let checks = 0;
const check = (ok, label) => { assert.ok(ok, label); checks++; };
const clients = new Set();

try {
  await server.initialise();
  await server.start();
  const root = new pg.Client(config);
  await root.connect();
  clients.add(root);

  const store = randomUUID(), owner = randomUUID(), cat = randomUUID(), prod = randomUUID(), loc = randomUUID();
  await root.query(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create schema food_modules_private;
    create table storage.objects(bucket_id text, name text, metadata jsonb);
    create function public.food_can_manage_finance(uuid) returns boolean language sql stable as $$select false$$;
    create function food_modules_private.food_modules_access(uuid, uuid, boolean default false) returns boolean language sql stable as $$select false$$;
    create table public.food_custom_requests(id uuid primary key, organization_id uuid, store_id uuid);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user', true), '')::uuid$$;
    create table public.food_stores(id uuid primary key, opening_hours jsonb default '{}');
    create table public.food_store_users(store_id uuid, user_id uuid, role text, active boolean default true);
    create table public.food_categories(id uuid primary key, store_id uuid, active boolean default true);
    create table public.food_products(id uuid primary key, store_id uuid, category_id uuid, name text, active boolean default true, track_stock boolean default true, price numeric(12,2) default 10, promotional_price numeric(12,2), stock_quantity integer default 0, stock_reserved_quantity integer default 0, stock_status text default 'available', availability_status text default 'available', preparation_time_minutes integer default 0, updated_at timestamptz default now(), unique(id, store_id));
    create table public.food_stock_locations(id uuid primary key, store_id uuid, is_default boolean default false, active boolean default true, unique(id, store_id));
    create table public.food_pickup_locations(id uuid primary key, store_id uuid, stock_location_id uuid, active boolean default true, is_public boolean default true, unique(id, store_id));
    create table public.food_product_location_stock(store_id uuid, product_id uuid, location_id uuid, stock_quantity integer not null default 0 check(stock_quantity>=0), stock_reserved_quantity integer not null default 0 check(stock_reserved_quantity>=0), updated_at timestamptz default now(), primary key(product_id, location_id));
    create table public.food_option_groups(id uuid primary key, store_id uuid, name text, kind text, min_choices integer, max_choices integer, active boolean default true, sort_order integer default 0);
    create table public.food_product_option_groups(product_id uuid, option_group_id uuid, store_id uuid, sort_order integer default 0);
    create table public.food_option_items(id uuid primary key, group_id uuid, store_id uuid, name text, price_delta numeric(12,2), active boolean default true, sort_order integer default 0);
    create table public.food_orders(id uuid primary key default gen_random_uuid(), store_id uuid, order_number bigint generated always as identity, customer_name text, customer_phone text, delivery_type text, desired_date date, scheduled_for timestamptz, notes text, payment_method text, review_confirmed boolean, subtotal numeric(12,2), total numeric(12,2), status text, payment_status text default 'pending', payment_received_at timestamptz, payment_confirmed_by uuid, preparation_estimate_minutes integer default 0, source text default 'counter', stock_location_id uuid, pickup_location_id uuid, inventory_status text default 'not_tracked', admin_request_id uuid, admin_request_fingerprint text, created_at timestamptz default now(), updated_at timestamptz default now());
    create unique index food_orders_admin_request_once on public.food_orders(store_id, admin_request_id) where admin_request_id is not null;
    create table public.food_order_items(id uuid primary key default gen_random_uuid(), order_id uuid, product_id uuid, product_name text, quantity integer, unit_price numeric(12,2), variant_name text, variant_price_delta numeric(12,2) default 0, addons jsonb, item_total numeric(12,2), inventory_reserved_quantity integer default 0, created_at timestamptz default now());
    create table public.food_order_item_options(id uuid primary key default gen_random_uuid(), order_item_id uuid, option_group_id uuid, option_item_id uuid, group_name text, option_name text, option_kind text, price_delta numeric(12,2), quantity integer, created_at timestamptz default now());
    create table public.food_order_stock_movements(id uuid primary key default gen_random_uuid(), store_id uuid, order_id uuid, order_item_id uuid, product_id uuid, location_id uuid, event_type text, quantity integer, unique(order_item_id, event_type));
    create table public.food_financial_categories(id uuid primary key default gen_random_uuid(), store_id uuid, name text);
    create table public.food_financial_entries(id uuid primary key default gen_random_uuid(), store_id uuid, direction text, source text, order_id uuid, category_id uuid, description text, amount numeric, occurred_on date, paid_at timestamptz, status text, payment_method text, counterparty text, document_type text, document_number text, notes text, created_by uuid, updated_at timestamptz);
    create unique index on public.food_financial_entries(store_id, order_id) where source='order' and order_id is not null;
    create function public.food_is_store_admin(p_store uuid) returns boolean language sql stable security definer as $$select exists(select 1 from public.food_store_users where store_id=p_store and user_id=auth.uid() and active and role in ('owner','admin','manager'))$$;
    create function public.food_is_platform_admin() returns boolean language sql stable as $$select false$$;
    create function public.food_seed_financial_categories(uuid) returns void language sql as $$insert into public.food_financial_categories(store_id, name) select $1, 'Vendas' where not exists(select 1 from public.food_financial_categories where store_id=$1)$$;
    create function public.food_reconcile_order_recipe_consumption(uuid, boolean) returns void language sql as $$select$$;
    grant usage on schema public, auth to authenticated, anon;
    grant all on all tables in schema public to authenticated;
  `);

  const salesLoc = readFileSync('supabase/migrations/20261023153000_food_sales_fulfillment_location_ledger.sql', 'utf8');
  await root.query(salesLoc.slice(salesLoc.indexOf('create or replace function public.food_sync_default_location_stock()'), salesLoc.indexOf('-- Physical handoff, independent of payment')));
  await root.query(`
    create trigger food_reserve_inventory_trg after insert on public.food_order_items for each row execute function public.food_reserve_inventory_on_item_insert();
    create trigger food_products_sync_default_location_stock after insert or update of stock_quantity,stock_reserved_quantity,track_stock on public.food_products for each row execute function public.food_sync_default_location_stock();
  `);
  const finance = readFileSync('supabase/migrations/202609041610_foodweb_v049_order_payment_finance.sql', 'utf8');
  await root.query(finance.slice(finance.indexOf('create or replace function public.food_sync_order_financial_entry()'), finance.indexOf('create or replace function public.food_confirm_order_payment_v1')));
  await root.query(`create trigger food_orders_sync_financial_entry after insert or update of status,total,payment_status,payment_received_at,payment_method on public.food_orders for each row execute function public.food_sync_order_financial_entry();`);

  const adminDef = readFileSync('supabase/migrations/20261102183415_food_full_future_reservation_balance.sql', 'utf8');
  await root.query(adminDef.slice(adminDef.indexOf('CREATE OR REPLACE FUNCTION public.food_create_admin_order_v1')));
  await root.query(readFileSync('supabase/migrations/20261216174500_food_manual_order_same_day.sql', 'utf8'));
  await root.query(readFileSync('supabase/migrations/20261217110000_food_admin_orders_awaiting_stock.sql', 'utf8'));
  await root.query(readFileSync('supabase/migrations/20261221120000_food_security_storage_and_order_guards.sql', 'utf8'));

  await root.query('insert into public.food_stores(id) values ($1)', [store]);
  await root.query("insert into public.food_store_users(store_id, user_id, role, active) values ($1, $2, 'owner', true)", [store, owner]);
  await root.query('insert into public.food_categories(id, store_id) values ($1, $2)', [cat, store]);
  await root.query("insert into public.food_stock_locations(id, store_id, is_default, active) values ($1, $2, true, true)", [loc, store]);
  await root.query("insert into public.food_products(id, store_id, category_id, name, stock_quantity, stock_reserved_quantity, price) values ($1, $2, $3, 'Item Único', 1, 0, 15)", [prod, store, cat]);

  const c1 = new pg.Client(config), c2 = new pg.Client(config);
  await c1.connect(); await c2.connect();
  clients.add(c1); clients.add(c2);
  for (const c of [c1, c2]) {
    await c.query('set role authenticated');
    await c.query("select set_config('test.user', $1, false)", [owner]);
  }

  // 1. Duas criações simultâneas disputando a última unidade disponível
  const p1 = { store_id: store, stock_location_id: loc, admin_request_id: randomUUID(), customer_name: 'Cliente 1', items: [{ product_id: prod, quantity: 1, options: [] }] };
  const p2 = { store_id: store, stock_location_id: loc, admin_request_id: randomUUID(), customer_name: 'Cliente 2', items: [{ product_id: prod, quantity: 1, options: [] }] };
  const [r1, r2] = await Promise.allSettled([
    c1.query('select * from public.food_create_admin_order_v1($1::jsonb)', [JSON.stringify(p1)]),
    c2.query('select * from public.food_create_admin_order_v1($1::jsonb)', [JSON.stringify(p2)]),
  ]);
  const fulfilled = [r1, r2].filter(r => r.status === 'fulfilled');
  const rejected = [r1, r2].filter(r => r.status === 'rejected');
  check(fulfilled.length === 1 && rejected.length === 1, 'Apenas 1 pedido avulso concorrente obtém a última unidade');
  const bal = (await root.query('select stock_quantity, stock_reserved_quantity from public.food_product_location_stock where product_id=$1 and location_id=$2', [prod, loc])).rows[0];
  check(bal.stock_quantity === 1 && bal.stock_reserved_quantity === 1, 'Saldo reservado permanece íntegro (1/1)');

  // 2. Duas confirmações simultâneas de pagamento
  const orderId = fulfilled[0].value.rows[0].order_id;
  const [pay1, pay2] = await Promise.all([
    c1.query('select public.food_confirm_order_payment_v1($1) as res', [orderId]),
    c2.query('select public.food_confirm_order_payment_v1($1) as res', [orderId]),
  ]);
  const paidFlags = [pay1.rows[0].res.alreadyPaid, pay2.rows[0].res.alreadyPaid].sort();
  check(paidFlags[0] === false && paidFlags[1] === true, 'Dupla confirmação simultânea: uma confirma e outra retorna alreadyPaid=true');
  const fin = (await root.query('select count(*)::int as n from public.food_financial_entries where order_id=$1', [orderId])).rows[0].n;
  check(fin === 1, 'Exatamente 1 lançamento financeiro criado');

  console.log(`OK ${checks} verificações de concorrência real em PostgreSQL 17 aprovadas.`);
} finally {
  await Promise.allSettled([...clients].map(c => c.end()));
  await server.stop().catch(() => {});
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}

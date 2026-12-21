import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

export async function verifyRentalPhysicalUnits({ db, session, cmd, customer, userB, b, rentInput }) {
  await db.exec(`
    reset role;
    alter table public.food_module_settings add column rental_requires_deposit boolean not null default false;
    alter table public.food_rental_reservations drop constraint food_rental_reservations_status_check;
    alter table public.food_rental_reservations add constraint food_rental_reservations_status_check
      check (status in ('requested','reserved','returned','cancelled'));
    create table public.food_rental_event_logistics (
      order_id uuid primary key, store_id uuid not null, delivery_at timestamptz, collection_at timestamptz
    );
  `);
  for (const file of [
    '20261206120000_food_rental_hold_until_decision.sql',
    '20261211132418_food_rental_logistics_capacity_guard.sql',
    '20261211135153_rental_availability_window.sql',
    '20261211135154_rental_availability_admin.sql',
    '20261211135155_rental_availability_public.sql',
    '20261221133000_food_rental_physical_unit_dispatch.sql',
  ]) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
  }

  const one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const rentalCommand = async (action, data) => (await one(
    'select public.food_rental_command_v1($1,$2,$3::jsonb) result', [b, action, JSON.stringify(data)],
  )).result;
  await session(userB);
  const { id: offer } = await cmd(b, 'offer_save', { name: 'Pula-pula com duas unidades', kind: 'rental', price_cents: 10000, published: true });
  await rentalCommand('rental_asset', { offer_id: offer, units: 2 });
  const input = { ...rentInput, items: [{ offer_id: offer, quantity: 1 }] };
  const order = () => customer('create', { ...input, request_id: randomUUID() });
  const first = await order();
  const second = await order();
  await session(userB);
  const findReservation = (order) => one('select id from public.food_rental_reservations where item_id=$1', [order.items[0].id]);
  const { id: firstId } = await findReservation(first);
  const { id: secondId } = await findReservation(second);
  await rentalCommand('rental_checkout', { id: firstId, method: 'pickup', unit_code: 'PULA-01', accessories: 'Cabo e lona' });
  await assert.rejects(rentalCommand('rental_checkout', { id: secondId, method: 'pickup', unit_code: 'PULA-01' }), /ainda não foi devolvida/);
  await rentalCommand('rental_checkout', { id: secondId, method: 'pickup', unit_code: 'PULA-02' });
  const returnData = { id: firstId, accessories: 'Cabo e lona', notes: 'Avaria na base', maintenance: true };
  const reserveWindow = {
    ...input, request_id: randomUUID(),
    scheduled_for: new Date(Date.parse(input.ends_at) + 3600_000).toISOString(),
    ends_at: new Date(Date.parse(input.ends_at) + 7200_000).toISOString(),
  };
  // A future reservation uses the one unit left available during maintenance.
  await customer('create', reserveWindow);
  await session(userB);

  if (db.connection) {
    await db.exec('reset role');
    const c1 = await db.connection();
    const c2 = await db.connection();
    const jwt = JSON.stringify({ sub: userB, aal: 'aal1', role: 'service_role' });
    for (const client of [c1, c2]) await client.query("select set_config('request.jwt.claims',$1,false)", [jwt]);
    const pid = (await c2.query('select pg_backend_pid() as pid')).rows[0].pid;
    await c1.query('begin');
    try {
      await c1.query('select public.food_rental_command_v1($1,$2,$3::jsonb)', [b, 'rental_return', JSON.stringify(returnData)]);
      let finished = false;
      let competitorError;
      const competing = c2.query("select public.food_modules_customer('create',$1)", [
        JSON.stringify({ ...reserveWindow, request_id: randomUUID() }),
      ]).then(() => undefined, (error) => { competitorError = error; return error; }).finally(() => { finished = true; });
      let blocked = false;
      for (let tick = 0; tick < 200 && !blocked && !finished; tick++) {
        blocked = Boolean((await one("select wait_event_type='Lock' as waiting from pg_stat_activity where pid=$1", [pid]))?.waiting);
        if (!blocked) await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.ok(blocked, `A tentativa concorrente deveria aguardar a trava: ${competitorError?.message ?? (finished ? 'gravou sem aguardar' : 'aguardou sem indicar trava')}`);
      await c1.query('commit');
      assert.match((await competing)?.message ?? '', /reservado|capacidade/);
      console.log('OK PostgreSQL real: manutenção por unidade bloqueia reserva concorrente.');
      await session(userB);
    } catch (error) {
      await c1.query('rollback');
      throw error;
    }
  } else {
    await rentalCommand('rental_return', returnData);
    await assert.rejects(customer('create', { ...reserveWindow, request_id: randomUUID() }), /reservado|capacidade/);
    await session(userB);
  }

  const partial = await one('select returned_at,physical_unit_code,checkout_accessories,return_accessories from public.food_rental_operation_rows where id=$1', [firstId]);
  assert.ok(partial.returned_at);
  assert.equal(partial.physical_unit_code, 'PULA-01');
  assert.equal(partial.checkout_accessories, 'Cabo e lona');
  assert.equal(partial.return_accessories, 'Cabo e lona');
  assert.equal((await one('select returned_at from public.food_rental_operation_rows where id=$1', [secondId])).returned_at, null);
  const { result: availability } = await one('select public.food_rental_availability_v1($1,$2,$3) result', [b, reserveWindow.scheduled_for, reserveWindow.ends_at]);
  assert.equal(availability.assets.find((asset) => asset.offer_id === offer).free_units, 0);
  const unit = await one('select id from public.food_rental_physical_units where code=$1', ['PULA-01']);
  await rentalCommand('rental_unit_maintenance', { offer_id: offer, unit_id: unit.id, maintenance: false });
  await customer('create', { ...reserveWindow, request_id: randomUUID() });
  console.log('OK aluguel: identificação, acessórios, devolução parcial, capacidade e liberação da manutenção.');
}

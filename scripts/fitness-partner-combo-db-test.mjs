import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function testPartnerCombosAndIntake({
  db,
  rpc,
  session,
  store,
  other,
  owner,
  nutritionist,
  student,
  student2,
  stranger,
}) {
  await db.exec('reset role');
  await db.query('update auth.users set email_confirmed_at=now() where id in ($1,$2,$3)', [owner, nutritionist, stranger]);

  const partnerStore = randomUUID();
  const thirdStore = randomUUID();
  const planId = (await db.query('select id from food_plans limit 1')).rows[0]?.id;
  assert.ok(planId, 'Plano base obrigatório para testar lojas parceiras');

  for (const [id, slug, name, storeOwner] of [
    [partnerStore, `nutri-partner-${partnerStore.slice(0, 8)}`, 'Nutri Parceira', nutritionist],
    [thirdStore, `third-store-${thirdStore.slice(0, 8)}`, 'Terceira Loja', stranger],
  ]) {
    await db.query('insert into food_stores(id,slug,name) values($1,$2,$3)', [id, slug, name]);
    await db.query("insert into food_store_users(store_id,user_id,role) values($1,$2,'owner')", [id, storeOwner]);
    await db.query(
      "insert into food_store_subscriptions(store_id,plan_id,status,expires_at) values($1,$2,'trial',now()+interval '14 days')",
      [id, planId],
    );
  }

  await session(owner, 'authenticated', 'aal2');
  await rpc('food_service_professional_upsert', [store, owner, 'Personal Parceiro', 'training', 'CREF', '000100-G/ES', true]);
  await rpc('food_service_professional_upsert', [store, nutritionist, 'Nutricionista Parceira', 'nutrition', 'CRN', '000200/ES', true]);

  await session(student);
  const studentStatus = await rpc('food_fitness_student_status_v1', [store]);
  let studentClientId = studentStatus?.client_id || null;
  if (!studentClientId) {
    const registered = await rpc('food_fitness_register_student', [store, 'Aluno Teste Parceria', '']);
    studentClientId = registered.client_id;
  }

  await rpc('food_fitness_student_session_v1', [store, studentClientId, 'claim']);
  await rpc('food_fitness_student_authorize_professional', [store, owner, 'training', true]);
  await rpc('food_fitness_student_authorize_professional', [store, nutritionist, 'nutrition', true]);

  await session(student2);
  let student2ClientId = (await rpc('food_fitness_student_status_v1', [store]))?.client_id;
  if (!student2ClientId) {
    student2ClientId = (await rpc('food_fitness_register_student', [store, 'Outro Aluno Parceria', ''])).client_id;
  }

  await session(owner, 'authenticated', 'aal2');
  const workout = await rpc('food_fitness_save_workout', [
    store,
    null,
    'basic',
    'Treino Combo Teste',
    'Descrição combo',
    JSON.stringify([
      {
        name: 'Agachamento teste',
        sets: 3,
        repetitions: '10',
        rest_seconds: 60,
        load_or_effort: 'Moderada',
        instructions: 'Execução guiada',
        alternative: 'Leg press',
        day: 'A',
      },
    ]),
    'custom',
  ]);
  await rpc('food_fitness_approve_workout', [store, workout.id]);

  const comboOffer = await rpc('food_fitness_offer_save_v1', [
    store,
    null,
    'workout',
    'Combo Treino + Nutrição',
    'Oferta conjunta para teste de split',
    22000,
    workout.id,
    null,
    owner,
    false,
  ]);
  await rpc('food_fitness_offer_delivery_v1', [store, comboOffer.id, 'personalized', 'Entrega em 24h', '', 'onsite', '', 60]);
  await rpc('food_fitness_offer_joint_v1', [store, comboOffer.id, nutritionist, 'Cardápio personalizado CRN']);
  await rpc('food_fitness_offer_save_v1', [
    store,
    comboOffer.id,
    'workout',
    'Combo Treino + Nutrição',
    'Oferta conjunta para teste de split',
    22000,
    workout.id,
    null,
    owner,
    true,
  ]);

  // 1. Partner link split check constraint (0..10000)
  await assert.rejects(() =>
    db.query(
      `insert into public.food_fitness_partner_links
       (store_id, partner_store_id, partner_user_id, partner_role, partner_name, council, registration, whatsapp, pix_key, default_split_bps, active)
       values ($1, $2, $3, 'nutrition', 'Ana Nutri', 'CRN', '1234', '27999990000', 'ana@pix', 12000, true)`,
      [store, partnerStore, nutritionist],
    ),
  );

  const linkRow = (
    await db.query(
      `insert into public.food_fitness_partner_links
       (store_id, partner_store_id, partner_user_id, partner_role, partner_name, council, registration, whatsapp, pix_key, default_split_bps, active)
       values ($1, $2, $3, 'nutrition', 'Ana Nutri', 'CRN', '1234', '27999990000', 'ana@pix', 4000, true)
       returning *`,
      [store, partnerStore, nutritionist],
    )
  ).rows[0];
  assert.equal(linkRow.default_split_bps, 4000);

  // 2. Combo order split sum constraint (store_share_cents + partner_share_cents = total_cents)
  await assert.rejects(() =>
    db.query(
      `insert into public.food_fitness_combo_orders
       (store_id, partner_link_id, partner_store_id, client_id, offer_id, package_kind, package_title, student_name, student_phone, total_cents, store_share_cents, partner_share_cents, request_key)
       values ($1, $2, $3, $4, $5, 'combo', 'Split Inválido', 'Aluno Teste', '27999998888', 22000, 15000, 8800, $6)`,
      [store, linkRow.id, partnerStore, studentClientId, comboOffer.id, randomUUID()],
    ),
  );

  // 3. Express lead order RPC as anon: server-side price lookup + split + idempotency
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ role: 'anon' })]);
  await db.exec('set role anon');

  const requestKey = `express-${randomUUID()}`;
  const lead1 = await rpc('food_fitness_express_lead_order_v1', [
    store,
    comboOffer.id,
    'Dona Helena',
    '(27) 99988-7766',
    'emagrecimento',
    requestKey,
  ]);
  assert.ok(lead1.order_id);
  assert.equal(lead1.offer_name, 'Combo Treino + Nutrição');
  assert.equal(lead1.total_cents, 22000);
  assert.equal(lead1.store_share_cents, 13200);
  assert.equal(lead1.partner_share_cents, 8800);

  const leadReplay = await rpc('food_fitness_express_lead_order_v1', [
    store,
    comboOffer.id,
    'Dona Helena',
    '(27) 99988-7766',
    'emagrecimento',
    requestKey,
  ]);
  assert.equal(leadReplay.order_id, lead1.order_id);

  const secondOffer = await (async () => {
    await session(owner, 'authenticated', 'aal2');
    const o2 = await rpc('food_fitness_offer_save_v1', [
      store,
      null,
      'workout',
      'Somente Treino',
      'Pacote avulso',
      15000,
      workout.id,
      null,
      owner,
      true,
    ]);
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ role: 'anon' })]);
    await db.exec('set role anon');
    return o2;
  })();

  await assert.rejects(() =>
    rpc('food_fitness_express_lead_order_v1', [
      store,
      secondOffer.id,
      'Dona Helena',
      '(27) 99988-7766',
      'emagrecimento',
      requestKey,
    ]),
  );

  // 4. Cross-tenant RLS on food_fitness_combo_orders & food_fitness_combo_partner_deliver_v1
  await session(owner, 'authenticated', 'aal2');
  const ownerComboRows = (await db.query('select * from public.food_fitness_combo_orders where id=$1', [lead1.order_id])).rows;
  assert.equal(ownerComboRows.length, 1);
  assert.equal(ownerComboRows[0].payout_state, 'pending');
  assert.equal(ownerComboRows[0].training_state, 'pending');
  assert.equal(ownerComboRows[0].nutrition_state, 'pending');

  await session(nutritionist, 'authenticated', 'aal2');
  const partnerComboRows = (await db.query('select * from public.food_fitness_combo_orders where id=$1', [lead1.order_id])).rows;
  assert.equal(partnerComboRows.length, 1);

  await session(stranger, 'authenticated', 'aal2');
  const strangerComboRows = (await db.query('select * from public.food_fitness_combo_orders where id=$1', [lead1.order_id])).rows;
  assert.equal(strangerComboRows.length, 0);
  await assert.rejects(() =>
    rpc('food_fitness_combo_partner_deliver_v1', [lead1.order_id, 'nutrition']),
  );

  await session(owner, 'authenticated', 'aal2');
  const deliveredTraining = await rpc('food_fitness_combo_partner_deliver_v1', [lead1.order_id, 'training']);
  assert.equal(deliveredTraining.training_state, 'delivered');
  assert.equal(deliveredTraining.nutrition_state, 'pending');

  await session(nutritionist, 'authenticated', 'aal2');
  const deliveredNutrition = await rpc('food_fitness_combo_partner_deliver_v1', [lead1.order_id, 'nutrition']);
  assert.equal(deliveredNutrition.nutrition_state, 'delivered');

  // Linked combo order with client_id enables partner intake read
  await session(owner, 'authenticated', 'aal2');
  const linkedOrder = (
    await db.query(
      `insert into public.food_fitness_combo_orders
       (store_id, partner_link_id, partner_store_id, client_id, offer_id, package_kind, package_title, student_name, student_phone, total_cents, store_share_cents, partner_share_cents, request_key, payment_state)
       values ($1, $2, $3, $4, $5, 'combo', 'Combo Vinculado', 'Aluno Teste', '27999990001', 20000, 12000, 8000, $6, 'paid')
       returning *`,
      [store, linkRow.id, partnerStore, studentClientId, comboOffer.id, `linked-${randomUUID()}`],
    )
  ).rows[0];
  assert.ok(linkedOrder.id);

  // 5. food_fitness_student_intake RLS isolation
  await session(student);
  await db.query(
    `insert into public.food_fitness_student_intake
     (store_id, client_id, student_user_id, primary_goal, experience_level, weekly_days, joint_cares, dietary_tags, routine_meals, water_cups_goal, short_note, updated_by_role)
     values ($1, $2, $3, 'emagrecimento', 'iniciante', 3, array['joelho'], array['pratico'], array['Café da manhã','Almoço'], 8, 'Joelho direito sensível', 'student')
     on conflict (store_id, client_id) do update set short_note=excluded.short_note`,
    [store, studentClientId, student],
  );

  const ownIntake = (await db.query('select * from public.food_fitness_student_intake where store_id=$1 and client_id=$2', [store, studentClientId])).rows;
  assert.equal(ownIntake.length, 1);

  await session(student2);
  assert.equal(
    (await db.query('select * from public.food_fitness_student_intake where store_id=$1 and client_id=$2', [store, studentClientId])).rows.length,
    0,
    'Outro aluno não pode ler ficha de cadastro alheia',
  );
  await assert.rejects(() =>
    db.query(
      `insert into public.food_fitness_student_intake
       (store_id, client_id, student_user_id, primary_goal, updated_by_role)
       values ($1, $2, $3, 'forca_massa', 'student')`,
      [store, studentClientId, student2],
    ),
  );

  await session(owner, 'authenticated', 'aal2');
  assert.equal(
    (await db.query('select * from public.food_fitness_student_intake where store_id=$1 and client_id=$2', [store, studentClientId])).rows.length,
    1,
  );
  assert.equal(
    (await db.query('select * from public.food_fitness_student_intake where store_id=$1 and client_id=$2', [other, studentClientId])).rows.length,
    0,
  );

  await session(nutritionist, 'authenticated', 'aal2');
  assert.equal(
    (await db.query('select * from public.food_fitness_student_intake where store_id=$1 and client_id=$2', [store, studentClientId])).rows.length,
    1,
    'Nutricionista parceira vinculada a combo do aluno pode ler ficha de cadastro',
  );
  assert.equal(
    (await db.query('select * from public.food_fitness_student_intake where store_id=$1 and client_id=$2', [store, student2ClientId])).rows.length,
    0,
  );

  await session(stranger, 'authenticated', 'aal2');
  assert.equal(
    (await db.query('select * from public.food_fitness_student_intake where store_id=$1 and client_id=$2', [store, studentClientId])).rows.length,
    0,
    'Admin de loja terceira não lê ficha de outra loja',
  );

  console.log('OK Fitness parceria, combos, venda express e ficha de cadastro (RLS, constraints e idempotência).');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const query = async (sql, params = []) => (await db.query(sql, params)).rows;
  const one = async (sql, params = []) => (await query(sql, params))[0];
  const rpc = async (name, params = []) =>
    (await one(`select public.${name}(${params.map((_, i) => `$${i + 1}`).join(',')}) result`, params)).result;
  const authSessionIds = new Map();
  const session = async (user, role = 'authenticated', aal = 'aal1', sessionId = authSessionIds.get(user) || randomUUID()) => {
    authSessionIds.set(user, sessionId);
    await db.exec('reset role');
    await db.query(
      'insert into auth.sessions(id,user_id,not_after) values($1,$2,null) on conflict(id) do update set not_after=null',
      [sessionId, user],
    );
    await db.query("select set_config('request.jwt.claims',$1,false)", [
      JSON.stringify({ sub: user, role, aal, session_id: sessionId }),
    ]);
    await db.exec(`set role ${role}`);
  };

  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
      create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),not_after timestamptz);
      create table auth.mfa_factors(id uuid primary key,user_id uuid not null references auth.users(id),status text,factor_type text);
      create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
      create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
      create table public.food_stores(id uuid primary key default gen_random_uuid(),slug text unique,name text,active boolean default true,archived_at timestamptz,access_status text default 'online',approval_status text default 'approved',visual_theme jsonb default '{}',updated_at timestamptz default now(),pix_enabled boolean default false,pix_receipt_mode text default 'key',pix_key text,pix_copy_paste text,pix_holder_name text,city text,delivery_enabled boolean default true,pickup_enabled boolean default true,confirmation_payment_enabled boolean default true);
      create table public.food_store_users(store_id uuid references public.food_stores,user_id uuid references auth.users,role text,active boolean default true,must_change_password boolean default false,unique(store_id,user_id));
      create function public.food_is_store_admin(p_store uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.food_store_users where store_id=p_store and user_id=auth.uid() and active and role in ('owner','admin'))$$;
      create table public.food_platform_admins(user_id uuid,active boolean default true);
      create function public.food_is_platform_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.food_platform_admins where user_id=auth.uid() and active)$$;
      create table public.food_plans(id uuid primary key default gen_random_uuid(),code text,name text,active boolean default true,sort_order integer default 0);
      create table public.food_features(code text primary key,name text,description text,scope text,active boolean default true);
      create table public.food_plan_features(plan_id uuid references public.food_plans,feature_code text references public.food_features,enabled boolean default true,updated_at timestamptz default now(),primary key(plan_id,feature_code));
      create table public.food_store_subscriptions(id uuid default gen_random_uuid(),store_id uuid references public.food_stores,plan_id uuid references public.food_plans,status text,expires_at timestamptz,billing_amount numeric,due_day integer,next_due_date date,notes text,started_at timestamptz default now());
      create table public.food_subscription_payments(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.food_stores(id));
      create function public.food_store_has_feature(p_store_id uuid,p_feature_code text) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.food_store_subscriptions ss join public.food_plan_features pf on pf.plan_id=ss.plan_id and pf.enabled where ss.store_id=p_store_id and ss.status in ('trial','active') and (ss.expires_at is null or ss.expires_at>now()) and pf.feature_code=p_feature_code)$$;
      create table public.food_categories(id uuid primary key default gen_random_uuid(),store_id uuid references public.food_stores,name text,slug text,unique(id,store_id),unique(store_id,slug));
      create table public.food_products(id uuid primary key default gen_random_uuid(),store_id uuid references public.food_stores,category_id uuid,name text,slug text,description text,price numeric check(price>=0),active boolean default true,foreign key(category_id,store_id) references public.food_categories(id,store_id),unique(store_id,slug));
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,owner_id text,metadata jsonb,unique(bucket_id,name));
      alter table storage.objects enable row level security;
      grant usage on schema auth,storage to authenticated,service_role;
      select set_config('request.jwt.claims','{}',false);
    `);

    for (const file of [
      '202610081500_foodweb_pwa_push.sql',
      '20261021143721_foodweb_optional_modules_foundation.sql',
      '20261021143724_foodweb_optional_modules_transactions.sql',
      '20261022215432_food_business_segments.sql',
      '20261027182514_food_fitness_segment_20261027.sql',
      '20261027182656_food_fitness_booking_20261027.sql',
      '20261027182706_food_fitness_workouts_20261027.sql',
      '20261027182716_food_fitness_catalog_drafts_20261027.sql',
      '20261027182721_food_fitness_pilot_waiver_20261027.sql',
      '20261030114215_service_professional_identity.sql',
      '20261030120000_food_fitness_phone_student_sessions.sql',
      '20261030143000_professional_content_student_reminders.sql',
      '20261030150000_food_fitness_phone_session_enforcement.sql',
      '20261030170000_food_fitness_pilot_offers.sql',
      '20261103164300_food_fitness_content_delivery.sql',
      '20261103164842_food_fitness_paid_appointments.sql',
      '20261126150208_food_fitness_owner_training_profile.sql',
      '20261126194316_food_fitness_verified_email_access.sql',
      '20261129194134_food_fitness_individual_journeys.sql',
      '20261130014557_food_fitness_external_nutrition_documents.sql',
      '20261130114308_food_fitness_guided_sales_delivery.sql',
      '20261130115747_food_fitness_professional_deliveries.sql',
      '20261202115302_fitness_joint_delivery_followups.sql',
      '20261204222336_food_fitness_partner_combos_and_intake.sql',
    ]) {
      await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
    }

    const owner = randomUUID();
    const nutritionist = randomUUID();
    const student = randomUUID();
    const student2 = randomUUID();
    const stranger = randomUUID();
    const store = randomUUID();
    const other = randomUUID();
    const plan = randomUUID();

    await db.query(
      `insert into auth.users(id,email,phone,phone_confirmed_at) values
      ($1,'owner@example.invalid',null,null),
      ($2,'nutrition@example.invalid',null,null),
      ($3,null,'+5511999990001',now()),
      ($4,null,'+5511999990002',now()),
      ($5,'stranger@example.invalid',null,null)`,
      [owner, nutritionist, student, student2, stranger],
    );
    await db.query("insert into food_plans(id,code,name) values($1,'demo','Teste')", [plan]);
    for (const [id, slug] of [
      [store, 'fitness-test'],
      [other, 'other-test'],
    ]) {
      await db.query('insert into food_stores(id,slug,name) values($1,$2,$2)', [id, slug]);
      await db.query("insert into food_store_users(store_id,user_id,role) values($1,$2,'owner')", [id, owner]);
      await db.query(
        "insert into food_store_subscriptions(store_id,plan_id,status,expires_at) values($1,$2,'trial',now()+interval '14 days')",
        [id, plan],
      );
    }
    await db.query("insert into food_store_users(store_id,user_id,role) values($1,$2,'attendant')", [store, nutritionist]);
    await session(owner);
    await rpc('food_business_initialize', [store, 'fitness']);
    await rpc('food_business_initialize', [other, 'fitness']);
    await db.exec('reset role');
    await db.query(
      "insert into food_business_entitlements(store_id,module_code,enabled,source,reason,granted_by) values($1,'nutrition',true,'exception','Teste parceria',$2)",
      [store, owner],
    );
    await session(owner);
    await rpc('food_fitness_set_professional', [store, owner, true]);

    await testPartnerCombosAndIntake({
      db,
      rpc,
      session,
      store,
      other,
      owner,
      nutritionist,
      student,
      student2,
      stranger,
    });
  } finally {
    await db.close();
  }
}

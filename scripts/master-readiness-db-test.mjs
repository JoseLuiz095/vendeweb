import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function public.food_is_platform_admin() returns boolean language sql stable as $$select current_setting('test.master',true)='aal2'$$;`);
  await db.exec(readFileSync('supabase/migrations/20261201170738_food_feature_readiness.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261223021311_food_master_operational_readiness.sql','utf8'));
  await assert.rejects(db.query('select public.food_platform_feature_readiness_v1()'),/Master/);
  await db.exec(`select set_config('test.uid','00000000-0000-4000-8000-000000000001',false); select set_config('test.master','aal1',false);`);
  await assert.rejects(db.query('select public.food_platform_feature_readiness_v1()'),/Master/);
  await db.exec(`select set_config('test.master','aal2',false);`);
  let result=(await db.query('select public.food_platform_feature_readiness_v1() result')).rows[0].result;
  assert.equal(result.scope,'database'); assert.equal(result.features.length,19);
  assert.ok(result.features.every(f=>f.ready===false));
  await db.exec('create function public.food_dashboard_metrics_v1(uuid) returns jsonb language sql as $$select null::jsonb$$;');
  result=(await db.query('select public.food_platform_feature_readiness_v1() result')).rows[0].result;
  assert.equal(result.features.find(f=>f.code==='dashboard').ready,true);
  assert.equal(result.features.find(f=>f.code==='beauty').ready,false);
  const acl=(await db.query(`select has_function_privilege('anon','public.food_platform_feature_readiness_v1()','execute') anon,has_function_privilege('authenticated','public.food_platform_feature_readiness_v1()','execute') authenticated`)).rows[0];
  assert.deepEqual(acl,{anon:false,authenticated:true});
  console.log('Readiness: 19 recursos, ausência de schema, acesso Master/AAL2 e ACL verificados em PostgreSQL descartável.');
} finally {await db.close();}

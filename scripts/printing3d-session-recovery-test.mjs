import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source = readFileSync('src/lib/supabaseRest.ts', 'utf8')
  .replace(/^import .*requestDiagnostics.*$/m, 'const requestFailureReporter = () => () => {};')
  .replace(/^import .* from '\.\/config';$/m, 'const {appConfig, isSupabaseConfigured} = globalThis.__restTest;')
  .replace(/^import .* from '\.\/supabase';$/m, 'const {getSupabaseClient} = globalThis.__restTest;');
const js = ts.transpileModule(source, {compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext}}).outputText;
let moduleId = 0;
async function harness(run, {refreshFails = false, token = 'old', switchedToken} = {}) {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let refreshes = 0, sessions = 0;
  globalThis.__restTest = {
    appConfig: {supabaseUrl: 'https://example.invalid', supabaseAnonKey: 'public-key'}, isSupabaseConfigured: true,
    getSupabaseClient: () => ({auth: {
      getSession: async () => ({data: {session: (switchedToken && ++sessions > 1) ? {access_token: switchedToken} : token ? {access_token: token} : null}}),
      refreshSession: async () => {
        refreshes++;
        await new Promise(resolve => setImmediate(resolve));
        return refreshFails ? {error: new Error('expired'), data: {session: null}} : {data: {session: {access_token: 'new'}}, error: null};
      },
    }}),
  };
  globalThis.fetch = async (url, options) => {
    requests.push({url, ...options});
    const success = ['Bearer new', 'Bearer switched'].includes(options.headers.Authorization);
    return new Response(JSON.stringify(success ? [{hours: 3.5}] : {message: 'JWT expired', code: 'PGRST301'}), {status: success ? 200 : 401});
  };
  try {
    const api = await import(`data:text/javascript;base64,${Buffer.from(js + `\n// ${moduleId++}`).toString('base64')}`);
    await run({...api, requests, refreshes: () => refreshes});
  } finally { globalThis.fetch = originalFetch; delete globalThis.__restTest; }
}
const options = {refreshSessionOnUnauthorized: true};
test('printing read recovers a 401 once and preserves filters and headers', () => harness(async ({restFetch, requests, refreshes}) => {
  const path = 'food_print_product_cost_revisions?store_id=eq.store&product_id=eq.product&limit=1';
  assert.deepEqual(await restFetch(path, options), [{hours: 3.5}]);
  assert.equal(refreshes(), 1);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, requests[1].url);
  assert.equal(requests[1].headers.apikey, 'public-key');
  assert.equal(requests[1].headers.Authorization, 'Bearer new');
}));
test('concurrent reads share one refresh', () => harness(async ({restFetch, refreshes}) => {
  await Promise.all([restFetch('revisions', options), restFetch('models', options)]);
  assert.equal(refreshes(), 1);
}));
test('failed recovery preserves 401 instead of reporting empty calculation', () => harness(async ({restFetch, SupabaseHttpError, requests, refreshes}) => {
  await assert.rejects(restFetch('revisions', options), error => error instanceof SupabaseHttpError && error.status === 401);
  assert.equal(refreshes(), 1); assert.equal(requests.length, 1);
}, {refreshFails: true}));
test('writes, explicit credentials, ordinary reads and anonymous reads never refresh', async () => {
  for (const [queryOptions, token] of [[{...options, method: 'POST', body: {price: 10}}, 'old'], [{...options, token: 'explicit'}, 'old'], [{}, 'old'], [options, '']]) {
    await harness(async ({restFetch, requests, refreshes}) => {
      await assert.rejects(restFetch('test', queryOptions));
      assert.equal(requests.length, 1); assert.equal(refreshes(), 0);
    }, {token});
  }
});
test('reuses a token already renewed by the client', () => harness(async ({restFetch, refreshes}) => {
  assert.deepEqual(await restFetch('revisions', options), [{hours: 3.5}]);
  assert.equal(refreshes(), 0);
}, {switchedToken: 'switched'}));
test('a second 401 stops without a loop', () => harness(async ({restFetch, requests, refreshes}) => {
  const request = globalThis.fetch;
  globalThis.fetch = async (...args) => {await request(...args); return new Response('{"message":"still unauthorized"}', {status: 401});};
  await assert.rejects(restFetch('revisions', options), error => error.status === 401);
  assert.equal(requests.length, 2); assert.equal(refreshes(), 1);
}));

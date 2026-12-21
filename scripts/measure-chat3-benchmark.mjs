import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(path.resolve('qa/node_modules/playwright'));

const outDir = process.argv[2] || 'dist';
const port = Number(process.argv[3] || 4191);
const baseUrl = `http://127.0.0.1:${port}`;

const STORE_A = '00000000-0000-4000-8000-000000000001';
const STORE_B = '00000000-0000-4000-8000-000000000002';
const PRODUCT_A = '20000000-0000-4000-8000-000000000001';
const PRODUCT_B = '20000000-0000-4000-8000-000000000002';
const USER = '90000000-0000-4000-8000-000000000001';
const CAT_A = '10000000-0000-4000-8000-000000000001';
const CAT_B = '10000000-0000-4000-8000-000000000002';

const opening = {
  timezone: 'America/Sao_Paulo',
  days: Array.from({ length: 7 }, (_, day) => ({ day, enabled: true, open: '00:00', close: '23:59', breakStart: '', breakEnd: '' })),
  delivery_mode: 'own',
  delivery_start_time: '00:00',
  pickup_start_time: '00:00',
  pickup_end_time: '23:59',
};

const makeStore = (id, slug, name) => ({
  id, slug, name, description: 'Loja de teste local', logo_url: '/assets/placeholder-food.svg',
  active: true, access_status: 'online', approval_status: 'approved', delivery_enabled: true, pickup_enabled: false,
  show_whatsapp: true, whatsapp: '5511999999999', address: 'Rua de teste, 1', city: 'Linhares', state: 'ES',
  zip_code: '29900-000', pix_enabled: true, pix_receipt_mode: 'key', pix_key: 'test@example.invalid',
  pix_holder_name: `${name} Teste`, show_pix_before_confirmation: true, cash_payment_enabled: true,
  card_payment_enabled: false, confirmation_payment_enabled: false, payment_method_order: ['pix', 'cash'],
  minimum_order: 0, opening_hours: opening, allow_scheduled_orders: true, average_preparation_min: 0, average_preparation_max: 0,
});

const storeA = makeStore(STORE_A, 'doce-lua', 'Doce Lua');
const storeB = makeStore(STORE_B, 'loja-b', 'Loja B');
const productA = {
  id: PRODUCT_A, store_id: STORE_A, category_id: CAT_A, name: 'Brigadeiro teste', slug: 'brigadeiro-teste',
  description: 'Produto de teste', price: 10, promotional_price: null, active: true, featured: true,
  made_to_order: false, stock_status: 'available', availability_status: 'available', track_stock: true,
  stock_quantity: 50, stock_reserved_quantity: 0, sort_order: 1,
};
const productB = {
  ...productA, id: PRODUCT_B, store_id: STORE_B, category_id: CAT_B, name: 'Bolo teste B', slug: 'bolo-teste-b', price: 25,
};

const snapshotA = {
  found: true, status: 'online', store: storeA,
  categories: [{ id: CAT_A, store_id: STORE_A, name: 'Doces', slug: 'doces', active: true, sort_order: 1 }],
  products: [productA], product_images: [], option_groups: [], option_items: [], product_option_groups: [],
  product_variants: [], addons: [], product_addons: [],
  delivery_zones: [{ id: '50000000-0000-4000-8000-000000000001', store_id: STORE_A, name: 'Centro', city: 'Linhares', state: 'ES', fee: 5, active: true, sort_order: 1 }],
};

async function startPreview() {
  const proc = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', outDir, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${baseUrl}/admin/login`);
      if (res.ok) return proc;
    } catch { /* wait */ }
    await new Promise(r => setTimeout(r, 250));
  }
  proc.kill();
  throw new Error('Preview server did not start');
}

async function setupMock(page, { auth = false } = {}) {
  const apiCalls = [];
  let bytes = 0;
  let totalRequests = 0;

  await page.addInitScript(() => {
    (window).turnstile = { render: (_c, o) => { queueMicrotask(() => o.callback?.('local-test-captcha')); return 't'; }, remove() {}, reset() {} };
    window.__perf = { lcp: 0, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__perf.lcp = entry.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__perf.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch { /* ignore */ }
  });

  if (auth) {
    await page.addInitScript(({ USER }) => {
      const now = Math.floor(Date.now() / 1000);
      const encode = (v) => btoa(JSON.stringify(v)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
      const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: USER, role: 'authenticated', aal: 'aal1', iat: now, exp: now + 3600 })}.sig`;
      localStorage.setItem('foodservice.auth.v1', JSON.stringify({
        access_token, refresh_token: 'r', expires_at: now + 3600, expires_in: 3600, token_type: 'bearer',
        user: { id: USER, email: 'owner@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} },
      }));
    }, { USER });
  }

  page.on('response', async (res) => {
    const url = res.url();
    if (url.startsWith(baseUrl)) {
      totalRequests++;
      try {
        const buf = await res.body();
        bytes += buf.byteLength;
      } catch { /* ignore */ }
    }
  });

  await page.route('https://challenges.cloudflare.com/**', r => r.abort());
  await page.route('**/*.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const body = req.postDataJSON?.() || {};
    apiCalls.push(`${req.method()} ${pathname.replace('/rest/v1/', '')}`);
    let data = [];
    if (pathname.endsWith('/food_get_public_storefront_v1')) data = snapshotA;
    else if (pathname.endsWith('/food_business_status')) data = { profile: null, legacy: true, can_initialize: true, modules: [], audit: [] };
    else if (pathname.endsWith('/food_business_public')) data = { services: [], links: [], primary_segment: null };
    else if (pathname.endsWith('/food_get_public_pickup_locations_v1')) data = [];
    else if (pathname.endsWith('/food_store_users')) data = auth ? [
      { id: 'm1', user_id: USER, store_id: STORE_A, role: 'owner', active: true, must_change_password: false },
      { id: 'm2', user_id: USER, store_id: STORE_B, role: 'owner', active: true, must_change_password: false },
    ] : [];
    else if (pathname.endsWith('/food_platform_admins')) data = [];
    else if (pathname.endsWith('/food_stores')) {
      const hasA = url.search.includes(STORE_A);
      const hasB = url.search.includes(STORE_B);
      data = (hasA && hasB) || (!hasA && !hasB) ? [storeA, storeB] : hasB ? [storeB] : [storeA];
    }
    else if (pathname.endsWith('/food_products')) {
      if (req.method() === 'PATCH') data = [{ id: PRODUCT_A, store_id: STORE_A, price: body.price ?? 12, promotional_price: null, availability_status: 'available', active: true }];
      else data = url.search.includes(STORE_B) ? [productB] : [productA];
    }
    else if (pathname.endsWith('/food_categories')) data = url.search.includes(STORE_B) ? [{ id: CAT_B, store_id: STORE_B, name: 'Bolos', slug: 'bolos', active: true, sort_order: 1 }] : snapshotA.categories;
    else if (pathname.endsWith('/food_delivery_zones')) data = snapshotA.delivery_zones;
    else if (pathname.endsWith('/food_orders')) data = [];
    else if (pathname.endsWith('/food_counter_sale_mode_v1')) data = { enabled: false };
    else if (pathname.includes('/rpc/food_get_store_billing')) data = {};
    else if (pathname.endsWith('/food_track_public_event_v1')) data = null;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });

  return {
    snapshot: () => ({ totalRequests, bytes, apiCalls: [...apiCalls] }),
    reset: () => { totalRequests = 0; bytes = 0; apiCalls.length = 0; },
  };
}

const proc = await startPreview();
const browser = await chromium.launch({ headless: true });
try {
  // 1. Vitrine mobile
  const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p1 = await ctx1.newPage();
  const m1 = await setupMock(p1);
  await p1.goto(`${baseUrl}/doce-lua`, { waitUntil: 'networkidle' });
  await p1.locator('.storefront-body').waitFor({ state: 'visible' });
  const perf1 = await p1.evaluate(() => window.__perf);
  const vitrine = { ...m1.snapshot(), lcpMs: Math.round(perf1.lcp), cls: Number(perf1.cls.toFixed(4)) };
  await ctx1.close();

  // 2. Checkout mobile
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p2 = await ctx2.newPage();
  await p2.addInitScript(({ store, product }) => {
    localStorage.setItem(`foodservice_cart_v1:${store}`, JSON.stringify([{
      id: `${product}|base`, productId: product, productName: 'Brigadeiro teste', quantity: 1, options: [], unitPrice: 10,
    }]));
  }, { store: STORE_A, product: PRODUCT_A });
  const m2 = await setupMock(p2);
  await p2.goto(`${baseUrl}/doce-lua/finalizar`, { waitUntil: 'networkidle' });
  await p2.locator('.checkout-main').waitFor({ state: 'visible' });
  const perf2 = await p2.evaluate(() => window.__perf);
  const checkout = { ...m2.snapshot(), lcpMs: Math.round(perf2.lcp), cls: Number(perf2.cls.toFixed(4)) };
  await ctx2.close();

  // 3. Painel + ação + troca de loja
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p3 = await ctx3.newPage();
  const m3 = await setupMock(p3, { auth: true });
  await p3.goto(`${baseUrl}/admin/produtos`, { waitUntil: 'networkidle' });
  await p3.locator('#admin-main .vw-workspace-view .admin-page-title').waitFor({ state: 'visible' });
  const adminInit = m3.snapshot();

  m3.reset();
  await p3.getByRole('button', { name: /Editar preço e disponibilidade/i }).first().click();
  await p3.getByRole('button', { name: /Salvar/i }).first().click();
  await p3.waitForTimeout(300);
  const adminAction = m3.snapshot();

  m3.reset();
  const menuBtn = p3.getByRole('button', { name: 'Abrir menu' });
  if (await menuBtn.isVisible()) await menuBtn.click();
  await p3.locator('.admin-store-switcher select').selectOption(STORE_B);
  await p3.waitForLoadState('networkidle');
  await p3.waitForTimeout(300);
  const adminSwitch = m3.snapshot();
  await ctx3.close();

  console.log(JSON.stringify({ outDir, vitrine, checkout, adminInit, adminAction, adminSwitch }, null, 2));
} finally {
  await browser.close();
  proc.kill();
  await once(proc, 'exit').catch(() => {});
}

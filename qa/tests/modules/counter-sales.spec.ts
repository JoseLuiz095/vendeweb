import { test, expect, type Page } from '@playwright/test';
import { mockBackend, STORE, PRODUCT, product } from './fixtures';

const LOCATION = '60000000-0000-4000-8000-000000000001';
const SECOND = '20000000-0000-4000-8000-000000000002';
const INACTIVE = '20000000-0000-4000-8000-000000000003';
async function setup(page: Page, enabled = true, segment = 'food') {
  await page.route('**/*', route => new URL(route.request().url()).origin === 'http://127.0.0.1:5198' ? route.continue() : route.abort('blockedbyclient'));
  await mockBackend(page, { auth: true });
  let active = enabled, failCloseOnce = false;
  const writes: any[] = [], sessions: any[] = [], lines: any[] = [], events: any[] = [];
  const products = [product, { ...product, id: SECOND, name: 'Chaveiro teste', price: 15 }, { ...product, id: INACTIVE, name: 'Produto inativo', active: false }];
  const balances = [PRODUCT, SECOND].map(id => ({ store_id: STORE, product_id: id, location_id: LOCATION, stock_quantity: 50, stock_reserved_quantity: 2 }));
  const operations = new Map<string, any>();
  await page.route('**/rest/v1/food_products?**', r => r.fulfill({ json: products }));
  await page.route('**/rest/v1/rpc/food_business_status', r => r.fulfill({ json: { profile: { store_id: STORE, primary_segment: segment }, modules: [], legacy: false } }));
  await page.route('**/rest/v1/rpc/food_counter_sale_mode_v1', r => r.fulfill({ json: { enabled: active } }));
  await page.route('**/rest/v1/food_stock_locations?**', r => r.fulfill({ json: [{ id: LOCATION, store_id: STORE, name: 'Estoque principal', active: true, is_default: true }] }));
  await page.route('**/rest/v1/food_product_location_stock?**', r => r.fulfill({ json: balances }));
  await page.route('**/rest/v1/food_counter_sales?**', r => r.fulfill({ json: sessions.filter(s => new URL(r.request().url()).searchParams.get('status') === 'eq.open' ? s.status === 'open' : s.status !== 'open') }));
  await page.route('**/rest/v1/food_counter_sale_items?**', r => r.fulfill({ json: lines.filter(i => `eq.${i.session_id}` === new URL(r.request().url()).searchParams.get('session_id')) }));
  await page.route('**/rest/v1/food_counter_sale_events?**', r => r.fulfill({ json: events }));
  await page.route('**/rest/v1/rpc/food_counter_sale_command_v1', async r => {
    const body = r.request().postDataJSON(), d = body.p_data; writes.push(body);
    let result = operations.get(body.p_request_id);
    if (!result) {
      if (body.p_action === 'configure') { active = d.enabled; result = { enabled: active }; }
      else if (body.p_action === 'open') {
        const s = { id: crypto.randomUUID(), store_id: STORE, name: d.name, location_id: d.location_id, status: 'open', revision: 0, opened_at: new Date().toISOString(), closed_at: null };
        sessions.push(s); result = { id: s.id };
        for (const i of d.items) {
          const p = products.find(p => p.id === i.product_id)!;
          lines.push({ session_id: s.id, product_id: p.id, product_name: p.name, unit_price: p.price, allocated: Number(i.quantity), withdrawn: 0, remaining: null, losses: 0, gifts: 0, sold: null });
          balances.find(b => b.product_id === p.id)!.stock_quantity -= Number(i.quantity);
        }
      } else if (body.p_action === 'close') {
        const s = sessions.find(s => s.id === d.id); let expected = 0;
        for (const row of d.items) { const i = lines.find(i => i.session_id === s.id && i.product_id === row.product_id); Object.assign(i, { remaining: Number(row.remaining), losses: Number(row.losses), gifts: Number(row.gifts) }); i.sold = i.allocated - i.withdrawn - i.remaining - i.losses - i.gifts; expected += i.sold * i.unit_price; balances.find(b => b.product_id === i.product_id)!.stock_quantity += i.remaining; }
        Object.assign(s, { status: 'closed', revision: 1, expected_amount: expected, pix_received: d.pix_received, cash_received: d.cash_received, pix_checked: true, cash_checked: true, difference: Number(d.pix_received) + Number(d.cash_received) - expected, closing_note: d.note, closed_at: new Date().toISOString() });
        result = { id: s.id };
      }
      operations.set(body.p_request_id, result);
      events.unshift({ id: crypto.randomUUID(), action: body.p_action, payload: d, created_at: new Date().toISOString() });
      if (body.p_action === 'close' && failCloseOnce) { failCloseOnce = false; return r.fulfill({ status: 503, json: { message: 'Resposta perdida. Tente novamente.' } }); }
    }
    await r.fulfill({ json: result });
  });
  return { writes, sessions, products, failNextClose: () => { failCloseOnce = true; } };
}
async function openPeriod(page: Page) {
  await page.getByRole('button', { name: 'Separar produtos para um novo período' }).click();
  await page.getByLabel('Nome para identificar este período').fill('Ponto Sicoob — teste');
  await page.getByRole('spinbutton', { name: 'Separar Brigadeiro teste', exact: true }).fill('10');
  await page.getByRole('spinbutton', { name: 'Separar Chaveiro teste', exact: true }).fill('4');
  await expect(page.getByText('Produto inativo', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmar separação', exact: true }).click();
  await page.getByText('3. Conferir e encerrar este período', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Conferir e encerrar', exact: true })).toBeVisible();
}

for (const segment of ['food', 'printing3d', 'fitness']) test(`configuração opcional acessível no ramo ${segment}`, async ({ page }) => {
  const state = await setup(page, false, segment);
  await page.goto('/admin/configuracoes#settings-counter');
  const setting = page.getByRole('region', { name: 'Venda presencial sem pedido' });
  await expect(setting.getByRole('checkbox')).not.toBeChecked();
  await setting.getByRole('checkbox').check();
  await expect(setting.getByRole('link', { name: 'Abrir vendas presenciais' })).toBeVisible();
  expect(state.writes.filter(w => w.p_action === 'configure')).toHaveLength(1);
  await setting.getByRole('link', { name: 'Abrir vendas presenciais' }).click();
  await expect(page.getByRole('heading', { name: 'Vendas presenciais', exact: true })).toBeVisible();
});

for (const width of [320, 390, 768, 1366]) test(`separação e fechamento com conferência manual em ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 }); const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const state = await setup(page); await page.goto('/admin/vendas-presenciais'); await openPeriod(page);
  await expect(page.getByText('Este controle não confirma Pix automaticamente.', { exact: false })).toBeVisible();
  await page.getByLabel('Sobras de Brigadeiro teste', { exact: true }).fill('2');
  await page.getByLabel('Sobras de Chaveiro teste', { exact: true }).fill('1');
  await page.getByLabel('Pix recebido no extrato (R$)').fill('100');
  await page.getByLabel('Dinheiro recebido e contado (R$)').fill('15');
  await expect(page.getByText(/Faltam.*10,00/)).toBeVisible();
  await page.getByLabel('Observação (obrigatória)').fill('Faltam R$ 10; conferir com o ponto.');
  await page.getByRole('button', { name: 'Revisar conferência', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Confirme a conferência');
  expect(state.writes.filter(w => w.p_action === 'close')).toHaveLength(0);
  await page.getByRole('checkbox', { name: /Conferi os Pix/ }).check();
  await page.getByRole('checkbox', { name: /Contei o dinheiro/ }).check();
  await page.getByLabel('Observação (obrigatória)').fill('Faltam R$ 10; conferir com o ponto.');
  await page.getByRole('button', { name: 'Revisar conferência', exact: true }).click();
  await expect(page.getByText('Revise antes de confirmar', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath(`counter-closing-${width}.png`), fullPage: true });
  await page.getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Conferência registrada pelo lojista' })).toBeVisible();
  await expect(page.getByText(/Faltam.*10,00/)).toBeVisible();
  const closes = state.writes.filter(w => w.p_action === 'close'); expect(closes).toHaveLength(1);
  expect(closes[0].p_data).toMatchObject({ pix_checked: true, cash_checked: true, pix_received: '100', cash_received: '15' });
  expect(errors).toEqual([]);
});

test('retry após resposta perdida conserva a chave do fechamento', async ({ page }) => {
  const state = await setup(page); await page.goto('/admin/vendas-presenciais'); await openPeriod(page);
  await page.getByLabel('Sobras de Brigadeiro teste', { exact: true }).fill('2');
  await page.getByLabel('Sobras de Chaveiro teste', { exact: true }).fill('1');
  await page.getByLabel('Pix recebido no extrato (R$)').fill('100'); await page.getByLabel('Dinheiro recebido e contado (R$)').fill('25');
  await page.getByRole('checkbox', { name: /Conferi os Pix/ }).check(); await page.getByRole('checkbox', { name: /Contei o dinheiro/ }).check();
  await page.getByRole('button', { name: 'Revisar conferência', exact: true }).click(); state.failNextClose();
  await page.getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Resposta perdida');
  await page.getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Conferência registrada pelo lojista' })).toBeVisible();
  const calls = state.writes.filter(w => w.p_action === 'close'); expect(calls).toHaveLength(2);
  expect(calls[0].p_request_id).toBe(calls[1].p_request_id);
});

test('material com seleção independente do catálogo e dois modos de Pix', async ({ page }, info) => {
  const state = await setup(page); await page.goto('/admin/vendas-presenciais'); await openPeriod(page);
  await page.getByText('2. Gerar material para o ponto', { exact: true }).click();
  const poster = page.getByRole('region', { name: 'Material para o ponto' });
  await poster.getByRole('checkbox', { name: /Chaveiro teste/ }).uncheck();
  await poster.getByRole('button', { name: 'Gerar material' }).click();
  await expect(poster.getByRole('img', { name: /Prévia da tabela/ })).toHaveCount(1);
  const first = await poster.getByRole('img', { name: /Prévia da tabela/ }).getAttribute('src');
  expect(first).toMatch(/^data:image\/png;base64,/);
  await poster.getByLabel('Tipo de QR Code').selectOption('product');
  await expect(poster.getByRole('img', { name: /Prévia da tabela/ })).toHaveCount(0);
  await poster.getByRole('button', { name: 'Gerar material' }).click();
  await expect(poster.getByRole('img', { name: /Prévia da tabela/ })).toHaveCount(1);
  const second = await poster.getByRole('img', { name: /Prévia da tabela/ }).getAttribute('src'); expect(second).not.toBe(first);
  await poster.getByRole('img').screenshot({ path: info.outputPath('counter-poster-product.png') });
  const download = page.waitForEvent('download'); await poster.getByRole('link', { name: 'Baixar imagem 1' }).click();
  expect((await download).suggestedFilename()).toBe('venda-presencial-1.png');
  const popupPromise = page.waitForEvent('popup'); await poster.getByRole('button', { name: 'Imprimir / salvar PDF' }).click(); const popup = await popupPromise;
  await expect(popup.locator('img')).toHaveCount(1); await popup.close();
  expect(state.products.find(p => p.id === SECOND)!.active).toBe(true);
  expect(state.writes.filter(w => !['open'].includes(w.p_action))).toHaveLength(0);
});

test('banco indisponível não vira histórico vazio ou recurso ativado', async ({ page }) => {
  await setup(page);
  await page.route('**/rest/v1/rpc/food_counter_sale_mode_v1', r => r.fulfill({ status: 404, json: { message: 'Recurso ainda não instalado neste banco.' } }));
  await page.goto('/admin/vendas-presenciais');
  await expect(page.getByRole('alert')).toContainText('Recurso ainda não instalado');
  await expect(page.getByRole('button', { name: 'Separar produtos para um novo período' })).toHaveCount(0);
});

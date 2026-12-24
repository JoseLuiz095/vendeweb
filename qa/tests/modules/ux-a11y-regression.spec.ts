import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { mockBackend, ORDER, PRODUCT, STORE, store } from './fixtures';

test('cadastro rápido em lote e modelo do ramo no catálogo do lojista', async ({ page }) => {
  let emptyProducts = true;
  const createdProducts: any[] = [];
  const createdCategories: any[] = [];
  await mockBackend(page, { auth: true });
  await page.route('**/rest/v1/food_categories*', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      await route.fulfill({ json: createdCategories });
      return;
    }
    const body = req.postDataJSON();
    const row = Array.isArray(body) ? body[0] : body;
    createdCategories.push(row);
    await route.fulfill({ json: [row] });
  });
  await page.route('**/rest/v1/food_products*', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      await route.fulfill({ json: emptyProducts ? [] : createdProducts });
      return;
    }
    const body = req.postDataJSON();
    const row = Array.isArray(body) ? body[0] : body;
    emptyProducts = false;
    createdProducts.push(row);
    await route.fulfill({ json: [row] });
  });

  await page.goto('/admin/produtos');
  await expect(page.getByRole('button', { name: 'Começar com modelo do ramo' })).toBeVisible();
  await page.getByRole('button', { name: 'Cadastro rápido em lote' }).first().click();
  await expect(page.getByRole('form', { name: 'Cadastro rápido em lote' })).toBeVisible();

  await page.getByLabel('Nome do item 1').fill('Bolo de cenoura');
  await page.getByLabel('Categoria do item 1').selectOption('__new__');
  await page.getByLabel('Nova categoria do item 1').fill('Bolos');
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await page.getByLabel('Preço do item 1').fill('25.50');
  await page.getByRole('button', { name: 'Salvar lote' }).click();

  await expect(page.getByText('Bolo de cenoura').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Começar com modelo do ramo' })).toHaveCount(0);
});

test('atualização em lote de pedidos separa válidos quando ocorre P0001 de antecedência', async ({ page }) => {
  const order1 = 'c0000000-0000-4000-8000-000000000001';
  const order2 = 'c0000000-0000-4000-8000-000000000002';
  const baseOrder = {
    store_id: STORE,
    customer_phone: '11999999999',
    delivery_type: 'pickup',
    payment_method: 'pix',
    payment_status: 'paid',
    subtotal: 20,
    delivery_fee: 0,
    total: 20,
    status: 'received',
    created_at: new Date().toISOString(),
    food_order_items: [{ id: 'd0000000-0000-4000-8000-000000000001', product_id: PRODUCT, product_name: 'Brigadeiro teste', quantity: 2, unit_price: 10 }],
  };
  const orderRows = [
    { ...baseOrder, id: order1, order_number: 101, customer_name: 'Cliente Válido' },
    { ...baseOrder, id: order2, order_number: 102, customer_name: 'Cliente Antecedência' },
  ];

  await mockBackend(page, { auth: true });
  await page.route('**/rest/v1/food_orders*', async (route) => {
    const req = route.request();
    const url = req.url();
    if (req.method() === 'GET') {
      await route.fulfill({ json: orderRows });
      return;
    }
    if (req.method() === 'PATCH') {
      if (url.includes(order2)) {
        await route.fulfill({
          status: 400,
          json: { code: 'P0001', message: 'A encomenda de Brigadeiro teste precisa de pelo menos 2 dia(s) de antecedência.' },
        });
        return;
      }
      orderRows[0].status = 'preparing';
      await route.fulfill({ json: [orderRows[0]] });
      return;
    }
    await route.fulfill({ json: [] });
  });

  await page.goto('/admin/pedidos');
  await expect(page.getByText('Cliente Válido').first()).toBeVisible();
  const selects = page.locator('table').getByRole('combobox', { name: /Status do pedido/i });
  await selects.nth(0).selectOption('preparing');
  await selects.nth(1).selectOption('preparing');
  await page.getByRole('button', { name: /Salvar 2 status/i }).click();

  const alert = page.locator('[role="alert"]').filter({ hasText: /Pedido #0*102/ });
  await expect(alert).toContainText(/Pedido #0*102/);
  await expect(alert).toContainText('precisa de pelo menos 2 dia(s) de antecedência');
});

test('vitrine permite compra direta, acesso ao carrinho e limpar busca', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockBackend(page);
  await page.goto('/doce-lua');

  const search = page.getByLabel('Buscar no cardápio');
  await search.fill('Brigadeiro');
  await page.getByRole('button', { name: 'Limpar busca' }).click();
  await expect(search).toHaveValue('');

  const card = page.locator('.product-card-shell').first();
  await card.getByRole('button', { name: 'Adicionar Brigadeiro teste', exact: true }).click();
  await expect(card.getByRole('link', { name: 'Ver carrinho' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Compra relâmpago: Brigadeiro teste', exact: true })).toBeVisible();
});

for (const viewport of [
  { name: 'desktop', width: 1366, height: 900 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-320', width: 320, height: 700 },
]) {
  test(`landing / acessibilidade, contraste e layout ${viewport.name} com movimento reduzido`, async ({ page }, info) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockBackend(page);
    await page.route('**/rest/v1/rpc/food_get_public_landing_v1', (route) =>
      route.fulfill({ json: { stores: [store], plans: [], demo_enabled: true, demo_duration_days: 30 } }),
    );
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);

    const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(a11y.violations).toEqual([]);

    await page.screenshot({ path: info.outputPath(`landing-${viewport.name}.png`), fullPage: false });
  });

  test(`central de incidentes acessibilidade e layout ${viewport.name}`, async ({ page }, info) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockBackend(page, { auth: true, master: true });
    await page.route('**/rest/v1/rpc/food_platform_list_event_log_v1', (r) => r.fulfill({ json: [] }));
    await page.goto('/admin-master/diagnostico');
    await expect(page.locator('#incidentes')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
    await page.screenshot({ path: info.outputPath(`incidentes-${viewport.name}.png`), fullPage: false });
  });
}

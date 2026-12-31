import { expect, test, type Page } from '@playwright/test';
import { mockBackend, PRODUCT, STORE } from './fixtures';

const point = {
  id: '60000000-0000-4000-8000-000000000001',
  short_code: 'centro',
  name: 'Praça Central · retirada no balcão',
  address: 'Rua de teste, galeria comercial, loja 14',
};

async function prepare(page: Page) {
  await mockBackend(page);
  await page.route('https://challenges.cloudflare.com/**', route => route.abort());
  await page.addInitScript(({ store, product }) => {
    localStorage.setItem(`foodservice_cart_v1:${store}`, JSON.stringify([{
      id: `${product}|base`, productId: product, productName: 'Brigadeiro teste', quantity: 1, options: [], unitPrice: 10,
    }]));
  }, { store: STORE, product: PRODUCT });
}

for (const width of [320, 360, 390, 430, 768, 1024, 1366, 1920]) {
  test(`carrinho com ponto e ajuste de quantidade em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 720 : 880 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await prepare(page);
    await page.route('**/rpc/food_get_public_pickup_locations_v1', r => r.fulfill({ json: [point] }));
    await page.route('**/rpc/food_get_public_location_availability_v1', r => r.fulfill({ json: [{ product_id: PRODUCT, available: 2 }] }));
    await page.goto('/doce-lua/carrinho?ponto=centro');
    await expect(page.getByText('2 disponíveis')).toBeVisible();
    const line = page.locator('.cart-item').first();
    const plus = line.getByRole('button', { name: 'Aumentar quantidade' });
    await plus.click();
    await expect(plus).toBeDisabled();
    await expect(page.locator('.summary-total')).toContainText('20,00');
    if (width < 768) {
      const button = await plus.boundingBox();
      const total = await line.locator('.cart-item__total').boundingBox();
      expect(button!.width).toBeGreaterThanOrEqual(44);
      expect(button!.x + button!.width).toBeLessThan(total!.x);
    }
    if (process.env.STORE_EVIDENCE && [320, 1366].includes(width)) {
      await page.screenshot({ path: `${process.env.STORE_EVIDENCE}/carrinho-${width}.png`, fullPage: true });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    await line.getByRole('button', { name: 'Diminuir quantidade' }).click();
    await expect(page.locator('.summary-total')).toContainText('10,00');
  });
}

test('retenta a consulta do ponto e do estoque sem perder os dados de retirada', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepare(page);
  let attempts = 0;
  const stockChecks: string[] = [];
  await page.route('**/rpc/food_get_public_pickup_locations_v1', route =>
    ++attempts === 1 ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: [point] }));
  await page.route('**/rpc/food_get_public_location_availability_v1', route => {
    stockChecks.push(route.request().postDataJSON().p_pickup_location_id);
    return stockChecks.length === 1 ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: [{ product_id: PRODUCT, available: 2 }] });
  });
  await page.goto('/doce-lua/finalizar?ponto=centro');
  await page.getByRole('button', { name: /Retirada Buscar/ }).click();
  const name = page.getByLabel('Nome', { exact: true });
  await name.fill('Cliente teste');
  await page.getByLabel(/WhatsApp \/ telefone/).fill('11999999999');
  await page.getByRole('button', { name: /^Continuar/ }).click();
  await expect(page.locator('.checkout-inline-error')).toContainText('pontos de retirada');
  await page.getByRole('button', { name: 'Consultar pontos novamente' }).click();
  await expect(page.locator('.checkout-inline-error')).toHaveCount(0);
  const retry = page.getByRole('button', { name: 'Consultar estoque novamente' });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByText(/O estoque deste ponto será consultado/)).toBeVisible();
  await expect(name).toHaveValue('Cliente teste');
  await page.getByRole('button', { name: /^Continuar/ }).click();
  await expect(page.getByRole('heading', { name: 'Pagamento e revisão' })).toBeVisible();
  await expect(page.locator('.store-checkout-context')).toContainText(point.name);
  expect(attempts).toBe(2);
  expect(stockChecks).toEqual([point.id, point.id]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
});

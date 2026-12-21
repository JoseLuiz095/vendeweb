import { expect, test } from '@playwright/test';
import { mockBackend, PRODUCT, STORE, snapshot } from './fixtures';

for (const width of [320, 390, 820, 1366]) {
  test(`compra progressiva mantém seleção e apresenta finalização em ${width}px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width, height: 850 });
    await mockBackend(page);
    await page.route('**/rest/v1/rpc/food_get_public_pickup_locations_v1', r => r.fulfill({ json: [{ id: '60000000-0000-4000-8000-000000000001', name: 'Trabalho', short_code: 'trabalho' }] }));
    await page.route('**/rest/v1/rpc/food_get_public_location_availability_v1', r => r.fulfill({ json: [{ product_id: PRODUCT, available: 3 }] }));
    await page.goto('/doce-lua?ponto=trabalho');
    await expect(page.locator('#continuar-pedido')).toHaveCount(0);
    await page.locator('.product-card-shell').first().getByRole('button', { name: 'Adicionar Brigadeiro teste', exact: true }).click();
    if (width <= 820) {
      const quantity = page.locator('.store-bottom-navigation .vw-cart-quantity');
      await expect(quantity).toHaveText('1');
      await expect(quantity).toHaveCSS('animation-name', 'vw-purchase-confirm');
    }
    const checkout = page.locator('#continuar-pedido');
    await expect(checkout).toBeVisible();
    await expect(checkout.getByLabel('Nome', { exact: true })).toHaveCount(0);
    await checkout.getByRole('button', { name: /Retirada Buscar/ }).click();
    await expect(checkout.getByLabel('Nome', { exact: true })).toBeVisible();
    await checkout.getByLabel('Nome', { exact: true }).fill('Cliente teste');
    await checkout.getByLabel(/WhatsApp \/ telefone/).fill('11999999999');
    await checkout.getByRole('button', { name: /Continuar/ }).click();
    await expect(checkout.getByRole('heading', { name: 'Pagamento e revisão' })).toBeVisible();
    const activeStep = checkout.getByRole('list', { name: 'Etapas da finalização' }).locator('[aria-current="step"]');
    await expect(activeStep).toContainText('Finalizar');
    const stepLabel = checkout.locator('.vw-checkout-step-label');
    await expect(stepLabel).toHaveCSS('animation-name', 'vw-checkout-label-in');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(stepLabel).toHaveCSS('animation-name', 'none');
    await expect(checkout.locator('.summary-total')).toContainText('10,00');
    await expect(checkout.locator('.preparation-summary')).toHaveCount(0);
    const submit = checkout.getByRole('button', { name: /Registrar pedido/ });
    await submit.scrollIntoViewIfNeeded();
    await expect(submit).toBeVisible();
    await expect(page).toHaveURL(/doce-lua\?ponto=trabalho/);
  });
}

test('checkout móvel confirma a revisão antes do único botão de registro no teclado', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockBackend(page);
  await page.route('**/rpc/food_get_public_storefront_v1', route => route.fulfill({ json: {
    ...snapshot,
    store: { ...snapshot.store, name: 'Loja QA', slug: 'loja-qa' },
  } }));
  await page.route('https://challenges.cloudflare.com/**', route => route.abort());
  await page.addInitScript(({ storeId, productId }) => {
    localStorage.setItem(`foodservice_cart_v1:${storeId}`, JSON.stringify([{
      id: `${productId}|base`, productId, productName: 'Brigadeiro teste', quantity: 1, options: [], unitPrice: 10,
    }]));
  }, { storeId: STORE, productId: PRODUCT });

  await page.goto('/loja-qa/finalizar');
  await page.getByRole('button', { name: /Retirada Buscar/ }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Cliente teste');
  await page.getByLabel(/WhatsApp \/ telefone/).fill('11999999999');
  await page.getByRole('button', { name: /Continuar/ }).click();
  const review = page.getByRole('checkbox', { name: /Confirmo que revisei/ });
  const submit = page.getByRole('button', { name: /Registrar pedido/ });
  await expect(review).toBeVisible();
  await expect(submit).toHaveCount(1);
  await expect(submit).toBeInViewport();
  await review.focus();
  await page.keyboard.press('Space');
  await expect(review).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(submit).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

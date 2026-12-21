import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockBackend, PRODUCT, STORE } from './fixtures';

const screens = [
  { name: 'vitrine', path: '/doce-lua', selector: '.storefront-body', audit: '.category-strip' },
  { name: 'produto', path: '/doce-lua/produto/brigadeiro-teste', selector: '.product-detail-layout' },
  { name: 'checkout', path: '/doce-lua/finalizar', selector: '.checkout-main', cart: true, audit: '.checkout-flow-progress' },
  { name: 'painel', path: '/admin/produtos', selector: '#admin-main .vw-workspace-view .admin-page-title', auth: true },
  { name: 'entregas', path: '/admin/entregas', selector: '.delivery-new-zone-card', auth: true },
  { name: 'master', path: '/admin-master/lojas', selector: '#master-main .vw-workspace-view .admin-page-title', auth: true, master: true },
];

const widths = [320, 390, 1366] as const;

for (const width of widths) {
  for (const screen of screens) {
    if (width === 320 && !['vitrine', 'checkout'].includes(screen.name)) continue;
    test(`${screen.name} - ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.clock.setFixedTime(new Date('2026-12-14T15:00:00.000Z'));
      await mockBackend(page, { auth: screen.auth, master: screen.master });
      await page.route('https://challenges.cloudflare.com/**', route => route.abort());
      if (screen.cart) {
        await page.addInitScript(({ store, product }) => {
          localStorage.setItem(`foodservice_cart_v1:${store}`, JSON.stringify([{
            id: `${product}|base`, productId: product, productName: 'Brigadeiro teste',
            quantity: 1, options: [], unitPrice: 10,
          }]));
        }, { store: STORE, product: PRODUCT });
      }

      await page.goto(screen.path, { waitUntil: 'networkidle' });
      await expect(page.locator(screen.selector).first()).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`${screen.name}-${width}.png`, {
        animations: 'disabled',
        caret: 'hide',
        maxDiffPixels: 180,
      });

      if (screen.audit) {
        const { violations } = await new AxeBuilder({ page }).include(screen.audit)
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(violations).toEqual([]);
      }
    });
  }
}

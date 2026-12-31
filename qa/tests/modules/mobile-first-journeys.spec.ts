import { test, expect } from '@playwright/test';
import { mockBackend, STORE, store, snapshot } from './fixtures';

test.use({ reducedMotion: 'reduce', viewport: { width: 320, height: 720 } });

test('pedidos mantém o filtro legível, o sino visível e o foco no retorno', async ({ page }) => {
  await mockBackend(page, { auth: true });
  await page.goto('/admin/pedidos');
  const bell = page.locator('.admin-notification-badge');
  await expect(bell.locator('svg')).toBeVisible();
  await bell.click();
  const dialog = page.getByRole('dialog', { name: 'Estado das notificações' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(bell).toBeFocused();
  const filter = page.getByRole('button', { name: /Conferir pagamentos/ }).first();
  await expect(filter).toBeVisible();
  for (const width of [320, 360, 390, 430, 768, 1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(() => filter.evaluate(el => {
      const title = el.querySelector('strong')!;
      const count = el.querySelector('b')!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(title);
      return Array.from(range.getClientRects()).every(r =>
        r.right <= count.left || r.bottom <= count.top || r.top >= count.bottom);
    }), { message: `Texto separado do contador em ${width}px` }).toBe(true);
  }
  await filter.click();
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
});

test('sociedade 3D recupera a consulta sem sair da oficina nem alterar o cadastro', async ({ page }) => {
  const { writes } = await mockBackend(page, { auth: true });
  await page.route('**/rest/v1/food_stores?**', route => route.fulfill({ json: [
    { ...store, visual_theme: { businessSegment: 'printing3d', preset: 'foodweb' } },
  ] }));
  await page.route('**/rpc/food_business_status', route => route.fulfill({ json: {
    profile: { store_id: STORE, primary_segment: 'printing3d' }, legacy: false, modules: [{ code: 'custom', effective: true }],
  } }));
  let failed = true;
  await page.route('**/rest/v1/food_print_partnership?**', route => route.fulfill(
    failed ? { status: 503, json: { message: 'internal-test-detail' } } : { json: [] },
  ));
  await page.goto('/admin/impressao-3d/sociedade');
  await expect(page.getByText(/Não foi possível consultar a sociedade/)).toBeVisible();
  await expect(page.getByText('internal-test-detail')).toHaveCount(0);
  failed = false;
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).first().click();
  await expect(page.getByRole('checkbox', { name: 'Ativar modo sociedade' })).toBeVisible();
  await expect(page.locator('.interface-recovery')).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'Áreas da oficina 3D' });
  await expect(nav.locator('[aria-current=page]')).toBeInViewport({ ratio: .99 });
  const calculator = nav.getByRole('link', { name: 'Calculadora' });
  await calculator.click();
  const grams = page.getByLabel('Filamento (g)', { exact: true });
  await grams.fill('27');
  await calculator.click();
  await expect(grams).toHaveValue('27');
  await page.getByRole('button', { name: 'Novo cálculo do zero' }).click();
  await expect(grams).not.toHaveValue('27');
  expect(writes.filter(w => w.url.includes('food_print_partnership'))).toHaveLength(0);
});

test('Master mantém Nova loja junto ao título inclusive em paisagem', async ({ page }) => {
  await mockBackend(page, { auth: true, master: true });
  await page.goto('/admin-master/lojas');
  const header = page.locator('.master-store-page-title');
  await expect(header.getByRole('button', { name: 'Nova loja' })).toBeVisible();
  for (const width of [320, 360, 390, 430, 768, 820, 1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: 540 });
    await expect.poll(() => header.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(190);
  }
});

test('vitrine aguarda a identificação de locações sem desmontar a rota por erro', async ({ page }) => {
  await mockBackend(page);
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/rpc/food_get_public_storefront_v1', async route => {
    await ready;
    await route.fulfill({ json: {
      ...snapshot, store: { ...store, visual_theme: { businessSegment: 'rentals', preset: 'foodweb' } },
    } });
  });
  await page.goto('/doce-lua');
  await expect(page.getByText(/Carregando (cardápio|catálogo)/).first()).toBeVisible();
  release();
  await expect(page.getByText(/ainda não disponibilizou ofertas para eventos/)).toBeVisible();
  await expect(page.locator('.interface-recovery')).toHaveCount(0);
});

test('locações permite desfazer busca e categoria em uma ação', async ({ page }) => {
  await mockBackend(page, { enabled: true });
  await page.goto('/modulos/eventos/' + STORE);
  const field = page.getByRole('searchbox', { name: 'Buscar brinquedos e combos' });
  await field.fill('inexistente');
  await page.getByRole('button', { name: /Pula-pula/i }).click();
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(field).toHaveValue('');
  await expect(page.getByRole('button', { name: /Todos/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Brindes para evento').first()).toBeVisible();
});

test('vitrine de alimentação adapta o contato ao fundo da loja', async ({ page }) => {
  await mockBackend(page);
  for (const [primaryColor, foreground] of [['#17633D', 'rgb(255, 255, 255)'], ['#FFF2CB', 'rgb(0, 0, 0)']]) {
    await page.route('**/rpc/food_get_public_storefront_v1', route => route.fulfill({ json: {
      ...snapshot, store: { ...store, visual_theme: { primaryColor, businessSegment: 'food', preset: 'foodweb' } },
    } }));
    await page.goto('/doce-lua');
    const button = page.getByRole('button', { name: /Entrega e contato da loja/ });
    await expect(button).toHaveCSS('color', foreground);
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
  }
});

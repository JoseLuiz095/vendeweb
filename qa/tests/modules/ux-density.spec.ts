import { expect, test, type Page } from '@playwright/test';
import { PRIMARY_BUSINESS_SEGMENTS } from '../../../src/segments/businessSegments';
import { mockBackend, PRODUCT, STORE, snapshot, store } from './fixtures';

const storefrontPath = '/doce-lua';
const sections = ['analytics', 'financeiro', 'produtos', 'estoque', 'produtos/novo', `produtos/${PRODUCT}`, 'categorias', 'pedidos', 'entregas', 'configuracoes', 'vendas-presenciais', 'plano', 'modulos', 'negocio', 'operacao', 'ia', 'automacoes', 'atendimento', 'primeiros-passos'];
const masterSections = ['operacao', 'lojas', 'indicadores', 'solicitacoes', 'planos', 'pagamentos', 'demonstracao', 'expansao', 'diagnostico', 'ia', 'modulos', 'segmentos'];
const fitnessAreas = ['pessoas', 'atendimentos', 'treinos', 'alimentacao', 'avaliacoes', 'agenda', 'loja', 'equipe', 'ajustes', 'parceria'];
const printingSections = ['orcamentos', 'producao', 'custos', 'sociedade'];
const salonTabs = ['agenda', 'servicos', 'equipe', 'clientes', 'caixa', 'insumos', 'politicas', 'solicitacoes'];

async function openSurface(page: Page, path: string, surface: string) {
  await test.step(path, async () => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator(surface).first()).toBeVisible();
    await expect(page.locator('#root')).toHaveClass(/vw-material-density/);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
  });
}

async function segmentFixture(page: Page, segment: string) {
  const modules = ['clients', 'appointments', 'creator', 'training', 'nutrition', 'rentals', 'custom', 'events'];
  await page.route('**/rpc/food_business_status', route => route.fulfill({ json: {
    profile: { store_id: STORE, primary_segment: segment },
    modules: modules.map(code => ({ code, effective: true })),
    legacy: false,
    can_initialize: false,
  } }));
  await page.route('**/rpc/food_get_public_storefront_v1', route => route.fulfill({ json: {
    ...snapshot,
    store: { ...snapshot.store, visual_theme: { preset: 'foodweb', businessSegment: segment } },
  } }));
}

for (const width of [390, 1366]) {
  test.describe(`densidade a ${width}px`, () => {
    test.use({ viewport: { width, height: 850 }, hasTouch: width === 390 });

    test('áreas da loja e gestão Master', async ({ page }) => {
      test.setTimeout(150_000);
      await mockBackend(page, { auth: true, master: true, enabled: true });
      for (const section of ['', ...sections]) {
        await openSurface(page, ['/admin', section].filter(Boolean).join('/'), '#admin-main > div:last-child > :not(.page-center)');
      }
      for (const section of ['', ...masterSections]) {
        await openSurface(page, ['/admin-master', section].filter(Boolean).join('/'), '#master-main > div:last-child > :not(.page-center)');
      }
    });

    test('vitrine, compra preenchida e acessos públicos', async ({ page }) => {
      test.setTimeout(90_000);
      await mockBackend(page, { enabled: true });
      await page.addInitScript(({ storeId, productId }) => {
        localStorage.setItem(`foodservice_cart_v1:${storeId}`, JSON.stringify([{
          id: `${productId}|base`, productId, productName: 'Brigadeiro teste', quantity: 1, options: [], unitPrice: 10,
        }]));
      }, { storeId: STORE, productId: PRODUCT });
      for (const [path, surface] of [
        ['/', '.marketing-root-layout'],
        [storefrontPath, '.storefront-body'],
        [storefrontPath + '/produto/brigadeiro-teste', '.product-detail-layout'],
        [storefrontPath + '/carrinho', '.cart-layout'],
        [storefrontPath + '/finalizar', '.checkout-main'],
        [storefrontPath + '/pedido/pedido-teste', '.order-success-card'],
        ['/cadastro', '.self-signup-page'],
        ['/cadastro/confirmar', '.signup-complete-card'],
        ['/admin/login', '.login-form-panel'],
        ['/admin/esqueci-senha', '.auth-recovery-card'],
        ['/admin/redefinir-senha', '.auth-recovery-card'],
        ['/admin-master/login', '.login-form-panel'],
        ['/conversa/pedido', '.order-payment-card'],
        ['/pagamento/pix', '.order-payment-card'],
        ['/profissional', '.business-workspace'],
        [`/fitness/${STORE}/treinos`, '.fitness-portal-page'],
        [`/modulos/eventos/${STORE}`, '.module-public'],
        ['/404', '.not-found'],
      ]) {
        await openSurface(page, path, surface);
      }
    });

    test('todas as identidades e rotinas específicas', async ({ page }) => {
      test.setTimeout(150_000);
      await mockBackend(page, { auth: true, enabled: true });
      for (const segment of PRIMARY_BUSINESS_SEGMENTS) {
        await segmentFixture(page, segment);
        await openSurface(page, '/admin', `.admin-shell[data-business-segment="${segment}"]`);
        await openSurface(page, storefrontPath, `.store-layout[data-business-segment="${segment}"]`);
        await page.unroute('**/rpc/food_business_status');
        await page.unroute('**/rpc/food_get_public_storefront_v1');
      }
      await segmentFixture(page, 'printing3d');
      for (const area of printingSections) await openSurface(page, `/admin/impressao-3d/${area}`, '.p3-office');
      await segmentFixture(page, 'fitness');
      for (const area of fitnessAreas) await openSurface(page, `/admin/fitness/${area}`, '[data-testid="fitness-office"]');
      await segmentFixture(page, 'beauty');
      await page.route(/\/rest\/v1\/food_stores(?:\?|$)/, route => route.fulfill({ json: [
        { ...store, visual_theme: { preset: 'foodweb', businessSegment: 'beauty' } },
      ] }));
      await page.route('**/rpc/food_beauty_admin_v1', route => route.fulfill({ json: {
        settings: { public_enabled: true, terms: 'Termos de teste', lead_minutes: 60, hold_minutes: 90 },
        staff: [], services: [], variants: [], resources: [], rules: [], blocks: [], appointments: [],
        clients: [], supplies: [], leads: [], receipts: [], cash_today: 0, payout_today: 0,
      } }));
      for (const tab of salonTabs) await openSurface(page, `/admin/beleza?tab=${tab}`, '.beauty-compact');
      await page.unroute(/\/rest\/v1\/food_stores(?:\?|$)/);
      await segmentFixture(page, 'rentals');
      await openSurface(page, '/admin/modulos?tab=rentals', '.rental-workspace');
    });
  });
}

test('ação de logística tem 48 px, abre com teclado e mantém edição ao recolher', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await mockBackend(page, { auth: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/admin/entregas');
  const add = page.locator('.delivery-new-zone-card > .vw-collapse__trigger');
  await expect(add).toBeVisible();
  const size = await add.boundingBox();
  expect(size?.height).toBeGreaterThanOrEqual(48);
  const field = page.getByRole('textbox', { name: 'Nome da área', exact: true });
  await expect(field).toBeHidden();
  await add.focus();
  await add.press('Enter');
  await field.fill('Zona de teste');
  await expect(page.locator('.delivery-new-zone-card form')).toHaveCSS('animation-name', 'none');
  await add.press('Enter');
  await expect(field).toBeHidden();
  await add.press('Enter');
  await expect(field).toHaveValue('Zona de teste');
});

test('filtros do catálogo cabem e permanecem utilizáveis em 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await mockBackend(page, { auth: true });
  await page.goto('/admin/produtos');
  const toolbar = page.locator('.catalog-toolbar');
  const filter = toolbar.getByRole('combobox', { name: 'Filtrar produtos por status' });
  await expect(filter).toBeInViewport();
  expect(await toolbar.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  const filterBox = await filter.boundingBox();
  const toolbarBox = await toolbar.boundingBox();
  expect(filterBox!.x + filterBox!.width).toBeLessThanOrEqual(toolbarBox!.x + toolbarBox!.width);
  await filter.selectOption('hidden');
  await expect(page.getByRole('heading', { name: 'Nenhum produto encontrado' })).toBeVisible();
  await page.getByRole('button', { name: 'Limpar busca e filtros' }).click();
  await expect(filter).toHaveValue('active');
  await expect(page.locator('.products-mobile-list').getByText('Brigadeiro teste', { exact: true })).toBeVisible();
});

test('login aproxima os campos e mantém o controle de senha com 48 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await mockBackend(page);
  await page.goto('/admin/login');
  const form = page.locator('.login-form-panel form');
  await expect(form).toBeVisible();
  const result = await form.evaluate(element => {
    const root = document.querySelector('#root')!;
    const height = () => element.getBoundingClientRect().height;
    const compact = height();
    root.classList.remove('vw-material-density');
    const previous = height();
    root.classList.add('vw-material-density');
    return { compact, previous };
  });
  expect(result.compact).toBeLessThan(result.previous);
  await expect(page.getByRole('button', { name: 'Mostrar ou ocultar senha' })).toHaveCSS('min-height', '48px');
});

test('segundo fator do Master em celular e desktop antes da validação', async ({ page }) => {
  await mockBackend(page, { auth: true, master: true, masterMfa: false });
  await page.route('**/auth/v1/user', route => route.fulfill({ json: { factors: [] } }));
  for (const width of [390, 1366]) {
    await page.setViewportSize({ width, height: 850 });
    await openSurface(page, '/admin-master/mfa', '.mfa-card');
    await expect(page.getByRole('button', { name: 'Gerar QR Code' })).toBeVisible();
  }
});

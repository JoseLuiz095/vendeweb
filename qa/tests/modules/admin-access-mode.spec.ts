import { expect, test } from '@playwright/test';
import { mockBackend, STORE, USER } from './fixtures';

const SEGMENTS = [
  { id: 'food', modules: [], mainLink: 'Cardápio', hiddenLink: 'Categorias' },
  { id: 'confectionery', modules: [], mainLink: 'Doces e encomendas', hiddenLink: 'Categorias' },
  { id: 'retail', modules: [], mainLink: 'Produtos', hiddenLink: 'Categorias' },
  { id: 'florist', modules: [], mainLink: 'Flores e presentes', hiddenLink: 'Categorias' },
  { id: 'beauty', modules: ['clients', 'appointments'], mainLink: 'Agenda', hiddenLink: 'Insumos' },
  { id: 'fitness', modules: ['clients', 'appointments', 'training'], mainLink: 'Alunos e pacientes', hiddenLink: 'Parceria e combos' },
  { id: 'printing3d', modules: ['custom'], mainLink: 'Fila de impressão', hiddenLink: 'Categorias do catálogo' },
  { id: 'rentals', modules: ['rentals'], mainLink: 'Reservas e equipamentos', hiddenLink: 'Módulos opcionais' },
  { id: 'services', modules: ['clients', 'appointments'], mainLink: 'Agenda de atendimentos', hiddenLink: 'Todas as rotinas' },
  { id: 'personal', modules: ['clients', 'appointments'], mainLink: 'Alunos', hiddenLink: 'Todas as rotinas' },
  { id: 'nutrition', modules: ['clients', 'appointments'], mainLink: 'Clientes e pacientes', hiddenLink: 'Todas as rotinas' },
  { id: 'creator', modules: ['creator'], mainLink: 'Campanhas e parcerias', hiddenLink: 'Todas as rotinas' },
];

for (const width of [320, 390, 1366]) {
  test(`login permanece limpo sem seletor engessado de modo em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await mockBackend(page);
    await page.goto('/admin/login');

    await expect(page.locator('.login-access-picker')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Entrar no painel' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });

  test(`escolha de visualização fica disponível após o login e no menu mobile em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await mockBackend(page, { auth: true });
    await page.goto('/admin');

    if (width <= 820) {
      await page.getByRole('button', { name: /Menu/ }).first().click();
      const sidebarSwitch = page.locator('.admin-sidebar__mode').getByRole('button', { name: 'Simplificado' });
      await expect(sidebarSwitch).toBeVisible();
      await sidebarSwitch.click();
      await expect.poll(() => page.evaluate(() => localStorage.getItem('vendeweb:admin-access-mode:v1'))).toBe('simplified');
    } else {
      await page.getByRole('button', { name: /Modo Detalhado/ }).click();
      await expect.poll(() => page.evaluate(() => localStorage.getItem('vendeweb:admin-access-mode:v1'))).toBe('simplified');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}

test('alternância instantânea entre Modo Simplificado e Modo Detalhado pelo topo e perfil sem deslogar', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 850 });
  await mockBackend(page, { auth: true });
  await page.addInitScript(() => {
    localStorage.setItem('vendeweb:admin-access-mode:v1', 'simplified');
  });
  await page.route('**/rpc/food_business_status', (route) => route.fulfill({
    json: {
      profile: { store_id: STORE, primary_segment: 'food' },
      legacy: false,
      can_initialize: false,
      modules: [],
    },
  }));

  await page.goto('/admin');
  const nav = page.getByRole('navigation', { name: 'Navegação do negócio' });
  await expect(nav.getByRole('link', { name: 'Cardápio', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Categorias', exact: true })).toHaveCount(0);
  await expect(page.getByText('Modo Simplificado ativo')).toBeVisible();
  await expect(page.locator('a[href="/admin/pedidos?queue=payment"]').first()).toBeVisible();

  // Alterna pelo botão no topo para Modo Detalhado
  await page.locator('.admin-access-mode-toggle').click();
  await expect(page.locator('.admin-access-mode-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('GESTÃO E RECURSOS AVANÇADOS')).toBeVisible();

  // Alterna pelo menu do perfil de volta para Modo Simplificado sem deslogar
  await page.locator('.user-profile-trigger').click();
  await page.getByRole('menuitem', { name: /Trocar para Modo Simplificado/ }).click();
  await expect(page.locator('.admin-access-mode-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Modo Simplificado ativo')).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Categorias', exact: true })).toHaveCount(0);
});

for (const seg of SEGMENTS) {
  test(`Modo Simplificado no desktop e mobile (320px/390px) para ramo ${seg.id}`, async ({ page }) => {
    await mockBackend(page, { auth: true });
    await page.addInitScript(() => {
      localStorage.setItem('vendeweb:admin-access-mode:v1', 'simplified');
    });
    await page.route('**/rpc/food_business_status', (route) => route.fulfill({
      json: {
        profile: { store_id: STORE, primary_segment: seg.id },
        legacy: false,
        can_initialize: false,
        modules: seg.modules.map((code) => ({ code, effective: true })),
      },
    }));

    // Desktop
    await page.setViewportSize({ width: 1366, height: 850 });
    await page.goto('/admin');
    const nav = page.getByRole('navigation', { name: 'Navegação do negócio' });
    await expect(nav.getByRole('link', { name: seg.mainLink, exact: true })).toBeVisible();
    await expect(nav.getByRole('link', { name: seg.hiddenLink, exact: true })).toHaveCount(0);
    if (seg.id === 'beauty') {
      await expect(nav.getByRole('link', { name: 'Agenda', exact: true })).toHaveAttribute('href', '/admin/beleza?tab=agenda');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    // Mobile 320px
    await page.setViewportSize({ width: 320, height: 800 });
    await expect(page.locator('.admin-access-mode-toggle')).toBeVisible();
    const dock = page.locator('.admin-mobile-dock, .fitness-mobile-dock, .p3-mobile-dock').first();
    await expect(dock).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}

test('escolha rápida no mobile e filtro interno de abas da Oficina 3D no Modo Simplificado', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockBackend(page, { auth: true });
  await page.route('**/rpc/food_business_status', (route) => route.fulfill({
    json: {
      profile: { store_id: STORE, primary_segment: 'printing3d' },
      legacy: false,
      can_initialize: false,
      modules: [{ code: 'custom', effective: true }],
    },
  }));

  await page.goto('/admin');
  const prompt = page.locator('.admin-mode-quick-prompt');
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: /Modo Simplificado/ }).click();
  await expect(prompt).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('vendeweb:admin-access-mode:v1'))).toBe('simplified');

  const officeNav = page.locator('.p3-section-nav');
  await expect(officeNav.getByRole('link')).toHaveCount(6);
  for (const visible of ['Mesa de trabalho', 'Calculadora', 'Catálogo', 'Orçamentos', 'Fila 3D', 'Pedidos']) {
    await expect(officeNav.getByRole('link', { name: new RegExp(visible) })).toBeVisible();
  }
  for (const hidden of ['Filamentos', 'Caixa', 'Sociedade']) {
    await expect(officeNav.getByRole('link', { name: new RegExp(hidden) })).toHaveCount(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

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
  test(`login exibe os 2 modos de acesso selecionáveis sem overflow em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await mockBackend(page);
    await page.goto('/admin/login');

    const simplifiedBtn = page.getByRole('radio', { name: /Modo Simplificado/ });
    const detailedBtn = page.getByRole('radio', { name: /Modo Detalhado/ });
    const submitBtn = page.getByRole('button', { name: 'Entrar no painel' });
    await expect(simplifiedBtn).toBeVisible();
    await expect(detailedBtn).toBeVisible();
    await expect(submitBtn).toBeVisible();
    await detailedBtn.click();
    await expect(detailedBtn).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}

for (const [label, expectedMode] of [
  [/Modo Simplificado/, 'simplified'],
  [/Modo Detalhado/, 'detailed'],
] as const) {
  test(`login selecionando "${label.source}" grava ${expectedMode} e abre o painel nesse modo`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 850 });
    await mockBackend(page);
    await page.route('**/auth/v1/token**', (route) => {
      const now = Math.floor(Date.now() / 1000);
      const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
      const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER, role: 'authenticated', aal: 'aal1', iat: now, exp: now + 3600 })}.sig`;
      return route.fulfill({
        json: {
          access_token: token,
          refresh_token: 'test-refresh',
          expires_in: 3600,
          token_type: 'bearer',
          user: { id: USER, email: 'owner@example.invalid' },
        },
      });
    });
    await page.route('**/rest/v1/food_store_users**', (route) => route.fulfill({
      json: [{ id: USER, user_id: USER, store_id: STORE, role: 'owner', active: true, must_change_password: false }],
    }));

    await page.goto('/admin/login');
    await page.getByLabel('E-mail').fill('owner@example.invalid');
    await page.getByLabel('Senha', { exact: true }).fill('SenhaSegura@2026');
    await page.getByRole('radio', { name: label }).click();
    await page.getByRole('button', { name: 'Entrar no painel' }).click();

    await expect(page).toHaveURL(/\/admin$/);
    const saved = await page.evaluate(() => localStorage.getItem('vendeweb:admin-access-mode:v1'));
    expect(saved).toBe(expectedMode);
    if (expectedMode === 'simplified') {
      await expect(page.getByText('Modo Simplificado ativo')).toBeVisible();
    } else {
      await expect(page.getByText('GESTÃO E RECURSOS AVANÇADOS')).toBeVisible();
    }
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

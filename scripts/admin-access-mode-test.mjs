import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const loadAccessModeModule = async () => {
  try {
    return await import(new URL('../src/utils/adminAccessMode.ts', import.meta.url).href);
  } catch {
    const ts = (await import('typescript')).default;
    const compiled = ts.transpileModule(readFileSync('src/utils/adminAccessMode.ts', 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
  }
};

const {
  ADMIN_ACCESS_MODE_CONFIRMED_KEY,
  ADMIN_ACCESS_MODE_KEY,
  clearAdminAccessModeConfirmation,
  confirmAdminAccessMode,
  getSimplifiedPrefetchKeys,
  isAdminAccessModeConfirmed,
  isRouteVisibleInAccessMode,
  normalizeAdminAccessMode,
  parseAdminRouteTarget,
  prefetchSimplifiedRoutes,
  readAdminAccessMode,
  resetPrefetchedSimplifiedRoutesForTest,
  toggleAdminAccessMode,
  writeAdminAccessMode,
} = await loadAccessModeModule();

const ALL_SEGMENTS = [
  'food',
  'confectionery',
  'retail',
  'florist',
  'beauty',
  'fitness',
  'printing3d',
  'rentals',
  'services',
  'personal',
  'nutrition',
  'creator',
];

const memoryStorage = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
};

test('normalização, leitura, escrita e alternância de modo de acesso', () => {
  assert.equal(normalizeAdminAccessMode('simplified'), 'simplified');
  assert.equal(normalizeAdminAccessMode('detailed'), 'detailed');
  assert.equal(normalizeAdminAccessMode(null), 'detailed');
  assert.equal(normalizeAdminAccessMode('invalid'), 'detailed');

  const storage = memoryStorage();
  assert.equal(readAdminAccessMode(storage), 'detailed');
  assert.equal(writeAdminAccessMode('simplified', storage), 'simplified');
  assert.equal(storage.getItem(ADMIN_ACCESS_MODE_KEY), 'simplified');
  assert.equal(readAdminAccessMode(storage), 'simplified');
  assert.equal(toggleAdminAccessMode('simplified'), 'detailed');
  assert.equal(toggleAdminAccessMode('detailed'), 'simplified');

  const brokenStorage = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  assert.equal(readAdminAccessMode(brokenStorage), 'detailed');
  assert.equal(writeAdminAccessMode('simplified', brokenStorage), 'simplified');
});

test('parseAdminRouteTarget preserva path, query params (?tab=, ?queue=) e hash', () => {
  assert.deepEqual(parseAdminRouteTarget('/admin/pedidos?queue=payment'), {
    path: '/admin/pedidos',
    search: 'queue=payment',
    hash: '',
    tab: '',
    queue: 'payment',
  });
  assert.deepEqual(parseAdminRouteTarget('/admin/beleza?tab=agenda'), {
    path: '/admin/beleza',
    search: 'tab=agenda',
    hash: '',
    tab: 'agenda',
    queue: '',
  });
  assert.deepEqual(parseAdminRouteTarget('/admin/configuracoes#settings-pix'), {
    path: '/admin/configuracoes',
    search: '',
    hash: '#settings-pix',
    tab: '',
    queue: '',
  });
});

test('Modo Simplificado preserva ?queue= e ?tab= essenciais nos 12 ramos sem ocultar nada indevidamente', () => {
  for (const segment of ALL_SEGMENTS) {
    const access = { segment, limited: false, printingOffice: segment === 'printing3d' };
    assert.equal(isRouteVisibleInAccessMode('/admin', 'simplified', access), true, `${segment} /admin`);
    if (segment !== 'beauty') {
      assert.equal(isRouteVisibleInAccessMode('/admin/pedidos?queue=payment', 'simplified', access), true, `${segment} queue=payment`);
      assert.equal(isRouteVisibleInAccessMode('/admin/pedidos?queue=fulfillment', 'simplified', access), true, `${segment} queue=fulfillment`);
      assert.equal(isRouteVisibleInAccessMode('/admin/pedidos?queue=scheduled', 'simplified', access), true, `${segment} queue=scheduled`);
    } else {
      assert.equal(isRouteVisibleInAccessMode('/admin/pedidos?queue=payment', 'detailed', access), true, 'beauty detailed queue=payment');
    }
    assert.equal(isRouteVisibleInAccessMode('/admin/configuracoes', 'simplified', access), true, `${segment} /admin/configuracoes`);
    assert.equal(isRouteVisibleInAccessMode('/admin/configuracoes#settings-pix', 'simplified', access), false, `${segment} #settings-pix duplicate`);
    assert.equal(isRouteVisibleInAccessMode('/admin/negocio', 'simplified', access), false, `${segment} /admin/negocio hidden`);
    assert.equal(isRouteVisibleInAccessMode('/admin/negocio', 'detailed', access), true, `${segment} /admin/negocio detailed`);
  }

  // Ramos com vendas presenciais e ?modo=periodos
  for (const segment of ['food', 'confectionery', 'retail', 'florist']) {
    const access = { segment, limited: false, printingOffice: false };
    assert.equal(isRouteVisibleInAccessMode('/admin/vendas-presenciais?modo=periodos', 'simplified', access), true, segment);
    assert.equal(isRouteVisibleInAccessMode('/admin/categorias', 'simplified', access), false, segment);
  }

  // Beleza: apenas abas principais no simplificado
  const beauty = { segment: 'beauty', limited: false, printingOffice: false };
  for (const tab of ['agenda', 'clientes', 'caixa', 'servicos']) {
    assert.equal(isRouteVisibleInAccessMode(`/admin/beleza?tab=${tab}`, 'simplified', beauty), true, `beauty ${tab}`);
  }
  for (const tab of ['equipe', 'insumos', 'politicas', 'solicitacoes']) {
    assert.equal(isRouteVisibleInAccessMode(`/admin/beleza?tab=${tab}`, 'simplified', beauty), false, `beauty ${tab}`);
    assert.equal(isRouteVisibleInAccessMode(`/admin/beleza?tab=${tab}`, 'detailed', beauty), true, `beauty ${tab} detailed`);
  }

  // Locações, Impressão 3D, Serviços, Personal, Nutrição, Criador e Fitness
  assert.equal(isRouteVisibleInAccessMode('/admin/modulos?tab=rentals', 'simplified', { segment: 'rentals', limited: false, printingOffice: false }), true);
  assert.equal(isRouteVisibleInAccessMode('/admin/modulos', 'simplified', { segment: 'rentals', limited: false, printingOffice: false }), false);
  assert.equal(isRouteVisibleInAccessMode('/admin/modulos?tab=custom', 'simplified', { segment: 'printing3d', limited: false, printingOffice: false }), true);
  const printingOfficeAccess = { segment: 'printing3d', limited: false, printingOffice: true };
  assert.equal(isRouteVisibleInAccessMode('/admin/produtos', 'simplified', printingOfficeAccess), true);
  assert.equal(isRouteVisibleInAccessMode('/admin/impressao-3d/producao', 'simplified', printingOfficeAccess), true);
  assert.equal(isRouteVisibleInAccessMode('/admin/estoque', 'simplified', printingOfficeAccess), false);
  assert.equal(isRouteVisibleInAccessMode('/admin/financeiro', 'simplified', printingOfficeAccess), false);
  assert.equal(isRouteVisibleInAccessMode('/admin/impressao-3d/sociedade', 'simplified', printingOfficeAccess), false);
  assert.equal(isRouteVisibleInAccessMode('/admin/operacao?tab=appointments', 'simplified', { segment: 'services', limited: false, printingOffice: false }), true);
  assert.equal(isRouteVisibleInAccessMode('/admin/operacao', 'simplified', { segment: 'services', limited: false, printingOffice: false }), false);
  assert.equal(isRouteVisibleInAccessMode('/admin/automacoes', 'simplified', { segment: 'personal', limited: false, printingOffice: false }), true);
  assert.equal(isRouteVisibleInAccessMode('/admin/operacao?tab=campaigns', 'simplified', { segment: 'creator', limited: false, printingOffice: false }), true);
  assert.equal(isRouteVisibleInAccessMode('/admin/analytics', 'simplified', { segment: 'creator', limited: false, printingOffice: false }), true);
  assert.equal(isRouteVisibleInAccessMode('/admin/analytics', 'simplified', { segment: 'food', limited: false, printingOffice: false }), false);
  assert.equal(isRouteVisibleInAccessMode('/admin/fitness#treinos', 'simplified', { segment: 'fitness', limited: false, printingOffice: false }), true);
  assert.equal(isRouteVisibleInAccessMode('/admin/fitness/parceria', 'simplified', { segment: 'fitness', limited: false, printingOffice: false }), false);

  // Confirmação por usuário e limpeza no logout
  const confirmStorage = memoryStorage();
  assert.equal(isAdminAccessModeConfirmed('user-a', confirmStorage), false);
  confirmAdminAccessMode('user-a', confirmStorage);
  assert.equal(confirmStorage.getItem(ADMIN_ACCESS_MODE_CONFIRMED_KEY), 'user-a');
  assert.equal(isAdminAccessModeConfirmed('user-a', confirmStorage), true);
  assert.equal(isAdminAccessModeConfirmed('user-b', confirmStorage), false);
  clearAdminAccessModeConfirmation(confirmStorage);
  assert.equal(isAdminAccessModeConfirmed('user-a', confirmStorage), false);

  // Acesso limitado (em preparação) preserva rotas permitidas
  assert.equal(isRouteVisibleInAccessMode('/admin/primeiros-passos', 'simplified', { segment: 'food', limited: true, printingOffice: false }), true);
});

test('prefetchSimplifiedRoutes pré-carrega apenas os chunks principais de cada ramo sem duplicação', async () => {
  for (const segment of ALL_SEGMENTS) {
    const keys = getSimplifiedPrefetchKeys(segment, {
      fitnessOffice: segment === 'fitness',
      printingOffice: segment === 'printing3d',
      finance: true,
      analytics: true,
      counterSales: segment === 'food',
      support: false,
    });
    assert.ok(keys.includes('dashboard'), `${segment} inclui dashboard`);
    if (segment === 'beauty') {
      assert.ok(keys.includes('beauty'));
      assert.equal(keys.includes('printing-office'), false);
      assert.equal(keys.includes('fitness-office'), false);
      assert.equal(keys.includes('tables'), false);
    }
    if (segment === 'food') {
      assert.ok(keys.includes('orders'));
      assert.ok(keys.includes('products'));
      assert.ok(keys.includes('tables'));
      assert.equal(keys.includes('beauty'), false);
    }
    if (segment === 'printing3d') {
      assert.ok(keys.includes('products'));
      assert.equal(keys.includes('inventory'), false);
      assert.equal(keys.includes('finance'), false);
    }
  }

  resetPrefetchedSimplifiedRoutesForTest();
  const called = [];
  const loaders = {
    dashboard: async () => { called.push('dashboard'); },
    beauty: async () => { called.push('beauty'); },
    settings: async () => { called.push('settings'); },
    orders: async () => { called.push('orders'); },
  };
  prefetchSimplifiedRoutes('beauty', { loaders });
  prefetchSimplifiedRoutes('beauty', { loaders });
  await Promise.resolve();
  assert.deepEqual(called, ['dashboard', 'beauty', 'settings']);
});

test('telas e serviços contêm os ganchos de Modo Simplificado, Login, paginação de 10 pedidos e aceleração pós-login', () => {
  const indexHtml = readFileSync('index.html', 'utf8');
  const styles = readFileSync('src/styles.css', 'utf8');
  const main = readFileSync('src/main.tsx', 'utf8');
  const login = readFileSync('src/pages/admin/Login.tsx', 'utf8');
  const layout = readFileSync('src/layouts/AdminLayout.tsx', 'utf8');
  const dashboard = readFileSync('src/pages/admin/Dashboard.tsx', 'utf8');
  const printingOffice = readFileSync('src/printing/PrintingOffice.tsx', 'utf8');
  const beautyAdmin = readFileSync('src/beauty/BeautyAdmin.tsx', 'utf8');
  const routine = readFileSync('src/components/admin/AdminRoutineActions.tsx', 'utf8');
  const storeApi = readFileSync('src/services/storeApi.ts', 'utf8');
  const orders = readFileSync('src/pages/admin/Orders.tsx', 'utf8');
  const printingOrders = readFileSync('src/printing/PrintingOrders.tsx', 'utf8');

  assert.doesNotMatch(indexHtml, /--ink/);
  assert.match(styles, /--vw-core-styles-ready:\s*1/);
  assert.match(main, /--vw-core-styles-ready/);

  assert.doesNotMatch(login, /login-access-picker/);
  assert.match(login, /Entrar no painel/);
  assert.match(login, /prefetchAdminEntry/);
  assert.match(login, /vendeweb:admin-explicit-logout/);

  assert.match(layout, /admin-access-mode-toggle/);
  assert.match(layout, /admin-sidebar__mode/);
  assert.match(layout, /admin-mode-quick-prompt/);
  assert.match(layout, /vendeweb:admin-explicit-logout/);
  assert.match(layout, /id:\s*'access-mode'/);
  assert.match(layout, /prefetchSimplifiedRoutes/);
  assert.match(layout, /isRouteVisibleInAccessMode/);

  assert.match(dashboard, /dashboard-simplified-note/);
  assert.match(dashboard, /isRouteVisibleInAccessMode/);
  assert.match(printingOffice, /isRouteVisibleInAccessMode/);
  assert.match(printingOffice, /dashboard-simplified-note/);
  assert.match(beautyAdmin, /isRouteVisibleInAccessMode/);
  assert.match(routine, /isRouteVisibleInAccessMode/);
  assert.match(storeApi, /ADMIN_ORDERS_PAGE_SIZE = 10/);
  assert.match(storeApi, /loadAdminOrdersPage\(settings\.id, \{ limit: ADMIN_ORDERS_PAGE_SIZE, offset: 0 \}\)/);
  assert.match(storeApi, /adminSnapshotRequests/);
  assert.match(orders, /Mais pedidos/);
  assert.match(printingOrders, /Mais pedidos/);
});

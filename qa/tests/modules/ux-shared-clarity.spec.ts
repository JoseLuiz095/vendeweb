import { expect, test, type Page } from '@playwright/test';
import { mockBackend, ORDER, PRODUCT, STORE, store } from './fixtures';

// Dados inteiramente fictícios. As requisições Supabase são interceptadas;
// nenhuma gravação, cobrança, mensagem ou alteração de estoque é enviada à rede.
async function setupOrders(page: Page, kitchen = false) {
  const { writes } = await mockBackend(page, { auth: true });
  await page.route(/\/rest\/v1\/food_stores(?:\?|$)/, r => r.fulfill({ json: [{ ...store, kds_enabled: kitchen }] }));
  const now = new Date().toISOString();
  await page.route(/\/rest\/v1\/food_orders(?:\?|$)/, r => r.fulfill({ json: [{
    id: ORDER, order_number: 420, store_id: STORE, customer_name: 'Pessoa fictícia', customer_phone: '11999999999',
    delivery_type: 'pickup', payment_method: 'pix', payment_status: 'pending', status: 'received',
    subtotal: 20, total: 20, delivery_fee: 0, notes: 'Separar a embalagem azul.', inventory_status: 'reserved', created_at: now,
  }] }));
  await page.route(/\/rest\/v1\/food_order_items(?:\?|$)/, r => r.fulfill({ json: [{
    id: '30000000-0000-4000-8000-000000000001', order_id: ORDER, product_id: PRODUCT,
    product_name: 'Produto fictício', quantity: 2, unit_price: 10, item_total: 20, variant_price_delta: 0, addons: [], created_at: now,
  }] }));
  return writes;
}

for (const width of [390, 1366]) {
  test(`pedido mostra itens e instruções antes de qualquer expansão ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const writes = await setupOrders(page);
    await page.goto('/admin/pedidos');
    await page.locator('#orders-payment').getByRole('button', { name: 'Ver pedido', exact: true }).first().click();
    const orderDialog = page.locator('.order-details-modal');
    await expect(orderDialog.getByText('2x Produto fictício', { exact: true })).toBeVisible();
    await expect(orderDialog.getByText('Separar a embalagem azul.', { exact: true })).toBeVisible();
    await expect(orderDialog.getByRole('button', { name: 'Ver detalhes do pedido', exact: true })).toHaveCount(0);
    await expect(orderDialog.getByRole('button', { name: /Estoque deste pedido.*Ver movimentos/ })).toBeVisible();
    await orderDialog.getByRole('button', { name: 'Editar pedido', exact: true }).click();
    await expect(orderDialog.getByLabel('Observação', { exact: true })).toHaveValue('Separar a embalagem azul.');
    await orderDialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(orderDialog.getByText('Separar a embalagem azul.', { exact: true })).toBeVisible();
    expect(writes.filter(w => /food_update_order|food_set_order|food_cancel_order/.test(w.url))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });

  test(`cozinha concentra preparo e mantém acesso ao pedido ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupOrders(page, true);
    await page.goto('/admin/pedidos');
    await expect(page.getByRole('heading', { name: 'Fila da cozinha', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /^Cozinha/ }).click();
    await expect(page).toHaveURL(/queue=kitchen/);
    await expect(page.getByRole('heading', { name: 'Fila da cozinha', exact: true })).toBeVisible();
    await expect(page.locator('#orders-payment')).toHaveCount(0);
    await expect(page.locator('.orders-workspace')).toHaveCount(0);
    await page.locator('.kds-board-v061').getByRole('button', { name: 'Ver pedido', exact: true }).first().click();
    await expect(page.locator('.order-details-modal').getByText('2x Produto fictício', { exact: true })).toBeVisible();
    await page.locator('.order-details-modal').getByRole('button', { name: 'Fechar', exact: true }).click();
    await page.getByRole('button', { name: /^Todos os pedidos/ }).click();
    await expect(page.locator('.orders-workspace')).toBeVisible();
  });

  test(`configurações permitem escolher destinos sem arrasto lateral ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockBackend(page, { auth: true });
    await page.goto('/admin/configuracoes');
    const index = page.getByRole('navigation', { name: 'Ir para uma configuração' });
    await expect(index).toBeVisible();
    const buttons = index.getByRole('button');
    for (const button of await buttons.all()) {
      const box = await button.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box && box.x >= 0 && box.x + box.width <= width + 1).toBe(true);
    }
    await index.getByRole('button', { name: 'Pix', exact: true }).click();
    await expect(page.locator('#settings-pix')).not.toHaveClass(/is-collapsed/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });

  test(`produto mantém valores ao alternar grupos e abre campo inválido ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { writes } = await mockBackend(page, { auth: true });
    await page.goto(`/admin/produtos/${PRODUCT}`);
    const description = page.locator('.vw-collapse').filter({ has: page.locator('.vw-collapse__trigger strong', { hasText: 'Descrição e divulgação' }) });
    const descriptionTrigger = description.locator(':scope > .vw-collapse__trigger');
    await descriptionTrigger.click();
    await page.getByLabel('Descrição (opcional)', { exact: true }).fill('Descrição fictícia preservada');
    await page.getByLabel('Preço promocional', { exact: true }).fill('-1');
    await descriptionTrigger.click();
    await page.locator('.vw-collapse__trigger').filter({ hasText: 'Eventos e personalização' }).click();
    await page.getByLabel('Tempo adicional de preparo (min)', { exact: true }).fill('25');
    await page.locator('.vw-collapse__trigger').filter({ hasText: 'Opções do produto' }).click();
    await expect(page.getByRole('button', { name: 'Adicionar grupo', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Salvar produto', exact: true }).click();
    await expect(descriptionTrigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('Preço promocional', { exact: true })).toBeFocused();
    await expect(page.getByLabel('Descrição (opcional)', { exact: true })).toHaveValue('Descrição fictícia preservada');
    await expect(page.getByLabel('Tempo adicional de preparo (min)', { exact: true })).toHaveValue('25');
    expect(writes.filter(w => /food_products$/.test(w.url))).toEqual([]);
  });
}

test('financeiro distingue gasto e compra sem criar lançamento na escolha', async ({ page }) => {
  const { writes } = await mockBackend(page, { auth: true });
  await page.goto('/admin/financeiro');
  const tasks = page.getByRole('region', { name: 'O que você precisa registrar?' });
  await expect(tasks).toContainText('Atualiza estoque e registra a despesa juntos');
  await tasks.getByRole('button', { name: /^Outro gasto/ }).click();
  await expect(page.getByText('Este registro não movimenta estoque.', { exact: false })).toBeVisible();
  await tasks.getByRole('button', { name: /^Compra de material/ }).click();
  await expect(page.getByRole('heading', { name: 'Compra recebida', exact: true })).toBeVisible();
  expect(writes.filter(w => /food_finance_entry_create|food_register_inventory_purchase/.test(w.url))).toEqual([]);
});

test('análises deixam visível o escopo antes de abrir histórico', async ({ page }) => {
  await mockBackend(page, { auth: true });
  await page.goto('/admin/analytics');
  const history = page.locator('.analytics-operational-details');
  await expect(history.locator(':scope > .vw-collapse__trigger')).toHaveAttribute('aria-expanded', 'false');
  await expect(history.locator(':scope > .vw-collapse__trigger')).toContainText('Pedidos carregados no painel · não segue o período acima');
});

test('renovação atual fica acessível com comparação recolhida', async ({ page }) => {
  const { writes } = await mockBackend(page, { auth: true });
  await page.route('**/rest/v1/food_plans?**',r=>r.fulfill({json:[{id:'30000000-0000-4000-8000-000000000003',code:'PROFESSIONAL',name:'Profissional',product_limit:100,monthly_price:29.9,setup_price:0,active:true,sort_order:1}]}));
  await page.goto('/admin/plano');
  await expect(page.getByRole('button', { name: 'Renovar meu plano com PIX', exact: true })).toBeVisible();
  const comparison = page.locator('.plan-comparison-details').filter({has:page.locator('.vw-collapse__trigger strong',{hasText:'Alterar plano ou comparar recursos'})});
  await expect(comparison.locator('.vw-collapse__trigger')).toHaveAttribute('aria-expanded', 'false');
  await comparison.locator('.vw-collapse__trigger').click();
  await expect(comparison.locator('.plan-tier').filter({hasText:'Profissional'})).toBeVisible();
  await comparison.locator('.vw-collapse__trigger').click();
  expect(writes.filter(w => /food_create_subscription_charge|food_subscription_charge/.test(w.url))).toEqual([]);
});

test('ficha e contagem de insumos mantêm rascunho ao recolher', async ({ page }) => {
  await mockBackend(page, { auth: true });
  const id = '31000000-0000-4000-8000-000000000001';
  await page.route(/\/rest\/v1\/food_inventory_items(?:\?|$)/, r => r.fulfill({ json: [{
    id, store_id: STORE, product_id: null, name: 'Material fictício', sku: null, item_type: 'ingredient', unit: 'kg',
    current_quantity: 2, average_unit_cost: 10, last_unit_cost: 10, reorder_point: 1, active: true, notes: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }] }));
  await page.goto('/admin/estoque?visao=produtos');
  await page.getByRole('button', { name: 'Abrir ferramentas avançadas', exact: true }).click();
  const count = page.locator('#conferencia-real');
  const countTrigger = count.locator(':scope > .vw-collapse__trigger');
  await expect(countTrigger).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('link', { name: 'Conferir estoque', exact: true }).click();
  await expect(countTrigger).toHaveAttribute('aria-expanded', 'true');
  await count.getByLabel('Estoque físico de Material fictício', { exact: true }).fill('3');
  await countTrigger.click();
  await countTrigger.click();
  await expect(count.getByLabel('Estoque físico de Material fictício', { exact: true })).toHaveValue('3');
  const recipe = page.locator('.inventory-recipe-disclosure');
  const recipeTrigger = recipe.locator(':scope > .vw-collapse__trigger');
  await expect(recipeTrigger).toHaveAttribute('aria-expanded', 'false');
  await recipeTrigger.click();
  await expect(recipe.getByRole('button', { name: 'Salvar ficha', exact: true })).toBeVisible();
});

for (const width of [320, 1366]) test(`cozinha prioriza atraso e avança uma etapa com retry em ${width}px`, async ({ page }, testInfo) => {
  await setupOrders(page, true);
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const base = {
    store_id: STORE, customer_phone: '11999999999', delivery_type: 'pickup', payment_method: 'cash',
    payment_status: 'pending', status: 'received', subtotal: 20, total: 20, delivery_fee: 0,
    inventory_status: 'reserved', created_at: new Date().toISOString(),
  };
  const orders = [
    { ...base, id: 'b0000000-0000-4000-8000-000000000002', order_number: 421, customer_name: 'Pedido comum' },
    { ...base, id: ORDER, order_number: 420, customer_name: 'Pedido com prazo vencido', scheduled_for: new Date(Date.now() - 60_000).toISOString() },
  ];
  const attempts: unknown[] = [];
  await page.route(/\/rest\/v1\/food_orders(?:\?|$)/, async route => {
    if (route.request().method() === 'PATCH') {
      attempts.push(route.request().postDataJSON());
      if (attempts.length === 1) return route.fulfill({ status: 503, json: { message: 'Serviço indisponível' } });
      orders[1].status = 'confirmed';
      return route.fulfill({ json: [orders[1]] });
    }
    return route.fulfill({ json: orders });
  });
  await page.goto('/admin/pedidos');
  await page.getByRole('button', { name: /^Cozinha/ }).press('Enter');
  const cards = page.locator('.kds-board-v061 article');
  await expect(cards.first()).toContainText('Pedido com prazo vencido');
  await expect(cards.first()).toContainText('Atrasado');
  const overdue = cards.filter({ hasText: 'Pedido com prazo vencido' });
  const confirm = overdue.getByRole('button', { name: 'Avançar para Confirmado', exact: true });
  await expect(overdue.getByRole('button', { name: 'Em preparação', exact: true })).toHaveCount(0);
  await confirm.press('Enter');
  await expect(page.getByText('Serviço indisponível', { exact: true })).toBeVisible();
  await expect(confirm).toBeEnabled();
  await confirm.press('Enter');
  await expect(overdue.getByRole('button', { name: 'Avançar para Em preparação', exact: true })).toBeVisible();
  expect(attempts).toEqual([{ status: 'confirmed' }, { status: 'confirmed' }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('cozinha-prazo.png') });
});

for(const width of [320,390,1366]) test(`expedição confere itens sem mudar pedido em ${width}px`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion:'reduce'});
 const writes=await setupOrders(page,true);
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'food'},legacy:false,modules:[]}}));
 await page.route(/\/rest\/v1\/food_orders(?:\?|$)/,r=>r.fulfill({json:[{id:ORDER,store_id:STORE,customer_name:'Pessoa fictícia',order_number:420,status:'ready',created_at:new Date().toISOString(),delivery_type:'pickup',payment_status:'pending',total:20,notes:'Embalagem azul'}]}));
 await page.goto('/admin/pedidos?queue=kitchen');
 const card=page.locator('.kds-board-v061 article');
 await expect(card).toContainText('2× Produto fictício');
 await expect(card).toContainText('Embalagem azul');
 await card.getByRole('checkbox',{name:'2× Produto fictício'}).check();
 await expect(card).toContainText('Todos os itens conferidos');
 expect(writes.filter(w=>/food_adjust|food_update_order|food_set_order/.test(w.url))).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
 await page.screenshot({path:testInfo.outputPath('expedicao.png'),fullPage:true});
});

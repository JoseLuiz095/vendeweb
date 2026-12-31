import { test, expect } from '@playwright/test';
import { mockBackend, ORDER, STORE, store, snapshot } from './fixtures';

for (const width of [320, 1366]) {
  test(`floricultura confere destinatário e registra reentrega em ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockBackend(page, { auth: true });
    let attempts: { id: string; reason: string; at: string }[] = [];
    let delivered = false;
    await page.route('**/rest/v1/food_stores?*', route => route.fulfill({
      json: [{ ...store, visual_theme: { businessSegment: 'florist' } }],
    }));
    await page.route('**/rest/v1/rpc/food_florist_delivery_attempt_v1', async route => {
      const body = route.request().postDataJSON();
      expect(body.p_store).toBe(STORE);
      expect(body.p_order).toBe(ORDER);
      attempts = [{ id: body.p_attempt, reason: body.p_reason, at: new Date().toISOString() }];
      await route.fulfill({ json: null });
    });
    await page.route('**/rest/v1/food_orders?*', async route => {
      if (route.request().method() === 'PATCH') delivered = true;
      const order = {
        id: ORDER, store_id: STORE, order_number: 123, customer_name: 'Compradora Ana', recipient_name: 'Destinatária Lia',
        delivery_type: 'delivery', delivery_address: 'Rua fictícia, 123', status: delivered ? 'delivered' : 'confirmed',
        payment_method: 'pix', payment_status: 'paid', total: 100, subtotal: 100, desired_period: '14:00–18:00',
        card_message: 'Parabéns!', card_signature: 'Ana', florist_delivery_attempts: attempts,
        created_at: new Date().toISOString(),
      };
      await route.fulfill({ json: [order, { ...order, id: 'b0000000-0000-4000-8000-000000000002',
        delivery_type: 'pickup', order_number: 124, recipient_name: 'Retirada Rui' }] });
    });
    await page.goto('/admin/pedidos');
    const queue = page.getByRole('region', { name: 'Saídas do dia' });
    await expect(queue.getByText(/Retirada Rui/)).toHaveCount(0);
    const card = queue.locator('.vw-collapse__trigger').filter({ hasText: 'Destinatária Lia' });
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(queue.getByText('Compradora Ana')).toBeVisible();
    await expect(queue.getByText(/Parabéns!/)).toBeVisible();
    await queue.getByRole('button', { name: 'Registrar tentativa' }).click();
    await queue.getByLabel('Motivo da tentativa').fill('Destinatária ausente');
    await queue.getByRole('button', { name: 'Salvar tentativa' }).click();
    await expect(queue.getByText(/Reentrega pendente/)).toBeVisible();
    await expect(queue.getByText(/Destinatária ausente/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
    await queue.screenshot({ path: testInfo.outputPath(`saidas-${width}.png`) });
    page.once('dialog', (dialog) => dialog.accept());
    await queue.getByRole('button', { name: 'Confirmar entrega' }).click();
    await expect(queue.getByText('Nenhuma entrega pendente para hoje.')).toBeVisible();
  });
}

for (const width of [320, 390, 1366]) {
  test(`serviços abre execução do orçamento aceito em ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockBackend(page, { auth: true });
    await page.route('**/rest/v1/food_stores?*', route => route.fulfill({
      json: [{ ...store, visual_theme: { businessSegment: 'services' } }],
    }));
    const quote = {
      id: ORDER, number: 'ORC-0001', customerName: 'Cliente fictício', segmentKind: 'general', status: 'open',
      total: 200, discount: 0, serviceDueDate: new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+86400000)), createdAt: '2026-12-21T12:00:00Z',
      items: [{ name: 'Instalação', quantity: 1, unitPrice: 200, total: 200 }],
    };
    const accepted = {
      ...quote, status: 'converted', serviceAcceptedAt: '2026-12-21T13:00:00Z', convertedServiceOrderNumber: 'OS-0001',
    };
    let state: { revision: number; payload: object } = { revision: 1, payload: { quotes: [quote] } };
    await page.route('**/rest/v1/rpc/food_commercial_suite_get_v1', route => route.fulfill({ json: state }));
    await page.route('**/rest/v1/rpc/food_service_accept_quote_v1', async route => {
      expect(route.request().postDataJSON()).toEqual({ p_store: STORE, p_quote: quote, p_responsible: 'Ana' });
      state = { revision: 2, payload: { quotes: [accepted], serviceOrders: [{
        id: ORDER, number: 'OS-0001', customerName: quote.customerName, status: 'received', equipment: 'Instalação',
        defect: '', items: quote.items, total: 200, laborCost: 0, discount: 0, warrantyDays: 0, responsible: 'Ana',
        acceptedQuoteId: ORDER, serviceDueDate: quote.serviceDueDate, createdAt: quote.createdAt, updatedAt: quote.createdAt,
        checklist: { scope: false, execution: false, delivery: false },
      }] } };
      await route.fulfill({ json: { ...state, number: 'OS-0001' } });
    });
    await page.goto('/admin/gestao-comercial');
    await page.getByRole('button', { name: 'Registrar aceite' }).press('Enter');
    await page.getByLabel('Responsável pela execução').fill('Ana');
    await page.getByRole('button', { name: 'Confirmar aceite do cliente' }).press('Enter');
    await page.getByRole('link', { name: 'Abrir execução' }).press('Enter');
    await expect(page.getByText(/Responsável: Ana/)).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Conferir escopo e materiais' })).toBeVisible();
    await page.getByLabel('Filtrar responsável').selectOption('Ana');
    await page.getByLabel('Prazo de execução').selectOption('undated');
    await expect(page.getByText('Nenhuma O.S. encontrada.')).toBeVisible();
    await page.getByLabel('Prazo de execução').selectOption('next');
    await expect(page.getByRole('checkbox', { name: 'Conferir escopo e materiais' })).toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`ordem-servico-${width}.png`), fullPage: true });
  });
}


test('floricultura conserva destinatário e cartão após recarga no checkout', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockBackend(page);
  await page.route('**/rest/v1/rpc/food_get_public_storefront_v1', route => route.fulfill({
    json: { ...snapshot, store: { ...store, visual_theme: { preset: 'foodweb', businessSegment: 'florist' } } },
  }));
  await page.goto('/doce-lua');
  await page.locator('.product-card').first().click();
  await page.getByRole('button', { name: 'Adicionar ao carrinho', exact: true }).click();
  await page.goto('/doce-lua/finalizar');
  const gift = page.getByRole('button', { name: 'É um presente?', exact: true });
  await gift.press('Enter');
  await page.getByLabel('Nome de quem recebe').fill('Destinatária Lia');
  await page.getByLabel('Mensagem do cartão').fill('Parabéns!');
  await page.getByRole('checkbox', { name: 'Não identificar o remetente no cartão' }).check();
  await expect.poll(() => page.evaluate((id) => {
    const data = sessionStorage.getItem(`foodweb_checkout_draft_v1:${id}`);
    return data ? JSON.parse(data).anonymousSender : false;
  }, STORE)).toBe(true);
  await page.reload();
  await gift.press('Enter');
  await expect(page.getByLabel('Nome de quem recebe')).toHaveValue('Destinatária Lia');
  await expect(page.getByLabel('Mensagem do cartão')).toHaveValue('Parabéns!');
  await expect(page.getByLabel('Assinatura do cartão')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('checkout-presente-320.png'), fullPage: true });
});

for(const width of [320,390,1366]) test(`floricultura planeja região e data sem confirmar entrega futura em ${width}px`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:900});
 await page.emulateMedia({reducedMotion:'reduce'});
 await mockBackend(page,{auth:true});
 await page.route('**/rest/v1/food_stores?*',r=>r.fulfill({json:[{...store,visual_theme:{businessSegment:'florist'}}]}));
 const now=new Date();
 const order={id:ORDER,store_id:STORE,order_number:123,customer_name:'Comprador',recipient_name:'Entrega hoje',delivery_type:'delivery',delivery_neighborhood:'Centro',status:'confirmed',payment_method:'pix',payment_status:'paid',created_at:now.toISOString(),desired_period:'14:00–18:00'};
 await page.route('**/rest/v1/food_orders?*',r=>r.fulfill({json:[order,{...order,id:'future',recipient_name:'Entrega futura',delivery_neighborhood:'Bairro Norte',scheduled_for:new Date(now.getTime()+3*86400000).toISOString()}]}));
 await page.goto('/admin/pedidos');
 const queue=page.getByRole('region',{name:'Saídas do dia'});
 await expect(queue.locator('.vw-collapse__trigger').filter({hasText:'Entrega hoje'})).toBeVisible();
 await expect(queue.locator('.vw-collapse__trigger').filter({hasText:'Entrega futura'})).toHaveCount(0);
 await queue.getByLabel('Período').selectOption('week');
 await queue.getByLabel('Região').selectOption('Bairro Norte');
 await expect(queue.locator('.vw-collapse__trigger').filter({hasText:'Entrega hoje'})).toHaveCount(0);
 await queue.locator('.vw-collapse__trigger').filter({hasText:'Entrega futura'}).click();
 await expect(queue.getByRole('button',{name:'Confirmar entrega'})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3)).toBe(true);
 await queue.screenshot({path:testInfo.outputPath('regiao.png')});
});

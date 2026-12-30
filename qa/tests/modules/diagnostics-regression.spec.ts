import {test, expect} from '@playwright/test';
import {mockBackend, STORE, PRODUCT, store, product} from './fixtures';

for (const width of [320,1366]) test(`falha tratada chega ao Master sem dados privados e retry recupera cálculo ${width}px`, async ({page}, info) => {
  await page.setViewportSize({width,height:900}); await page.emulateMedia({reducedMotion:'reduce'});
  await mockBackend(page,{auth:true,enabled:true});
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'printing3d'},legacy:false,modules:[{code:'custom',effective:true}]}}));
  await page.route('**/rest/v1/food_stores?**',r=>r.fulfill({json:[{...store,visual_theme:{businessSegment:'printing3d'}}]}));
  await page.route('**/rest/v1/food_products?**',r=>r.fulfill({json:[product]}));
  const captured:any[]=[];
  await page.route('**/rpc/food_log_platform_event_v1',r=>{captured.push(r.request().postDataJSON());return r.fulfill({json:'event-local'});});
  let fail=true;
  await page.route('**/rest/v1/food_print_product_cost_revisions?**',r=> fail
    ? r.fulfill({status:500,json:{code:'XX000',message:'private-customer@example.invalid secret'}})
    : r.fulfill({json:[]}));
  await page.goto('/admin/produtos/'+PRODUCT);
  const calc=page.getByRole('region',{name:'Dados de impressão e custos'});
  await expect(calc.getByRole('alert')).toContainText('Não foi possível consultar');
  await expect.poll(()=>captured.filter(e=>e.p_action==='admin_request_failed').length).toBe(1);
  const entry=captured.find(e=>e.p_action==='admin_request_failed');
  expect(entry).toMatchObject({p_store_id:STORE,p_result:'error',p_error_code:'XX000',p_error_message:'GET food_print_product_cost_revisions · HTTP 500',p_route:'/admin/produtos/'+PRODUCT});
  expect(JSON.stringify(entry)).not.toMatch(/private-customer|secret|store_id=|product_id=/);
  await page.getByLabel('Nome do produto').fill('Rascunho preservado');
  await calc.getByRole('button',{name:'Tentar novamente'}).click();
  await expect(calc.getByRole('button',{name:'Tentar novamente'})).toBeVisible();
  expect(captured.filter(e=>e.p_action==='admin_request_failed')).toHaveLength(1);
  fail=false; await calc.getByRole('button',{name:'Tentar novamente'}).click();
  await expect(calc.getByRole('button',{name:'Informar cálculo'})).toBeVisible();
  await expect(page.getByLabel('Nome do produto')).toHaveValue('Rascunho preservado');
  await calc.getByRole('button',{name:'Informar cálculo'}).click();
  await expect(calc.getByLabel('Outros custos (R$)',{exact:true})).not.toBeVisible();
  await calc.getByText('Custos adicionais e taxas',{exact:true}).click();
  await expect(calc.getByLabel('Outros custos (R$)',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('edicao-'+width+'.png'),fullPage:true});
  // Preload errors keep the current form mounted until the user chooses to reload.
  await page.evaluate(()=>window.dispatchEvent(new Event('vite:preloadError')));
  await expect(page.getByRole('alert',{name:'Recuperar interface'})).toBeVisible();
  await expect(page.getByLabel('Nome do produto')).toHaveValue('Rascunho preservado');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.getByRole('button',{name:'Recarregar interface'}).click();
  await expect(page.getByLabel('Nome do produto')).toHaveValue('Rascunho preservado');
});

test('telemetria indisponível não cria recursão e indicadores limpam erro após retry', async ({page})=>{
  await mockBackend(page,{auth:true,enabled:true});
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'printing3d'},legacy:false,modules:[{code:'custom',effective:true}]}}));
  const metrics={timezone:'America/Sao_Paulo',asOf:new Date().toISOString(),ordersTotal:1,cancelledOrders:0,ordersToday:1,pendingPayments:0,pendingAmount:0,processingOrders:0,scheduledToday:0,paidOrders:1,totalReceived:25,receivedToday:25,receivedTodayCount:1,receiptsToReview:0,receiptsToReviewAmount:0};
  let fail:boolean|'invalid'=true,logs=0; const codes:string[]=[];
  await page.route('**/rpc/food_dashboard_metrics_v1',r=>fail==='invalid'?r.fulfill({json:{}}):fail?r.fulfill({status:503,json:{message:'Unavailable'}}):r.fulfill({json:metrics}));
  await page.route('**/rpc/food_log_platform_event_v1',r=>{logs++;codes.push(r.request().postDataJSON().p_error_code);return r.fulfill({status:503,json:{message:'Unavailable'}});});
  await page.goto('/admin');
  await expect(page.getByRole('button',{name:'Atualizar indicadores',exact:true})).toBeVisible();
  fail='invalid'; await page.getByRole('button',{name:'Atualizar indicadores',exact:true}).click();
  await expect.poll(()=>codes.includes('INVALID_RESPONSE')).toBe(true);
  await expect(page.getByRole('button',{name:'Atualizar indicadores',exact:true})).toBeVisible();
  fail=false; await page.getByRole('button',{name:'Atualizar indicadores',exact:true}).click();
  await expect(page.getByRole('button',{name:'Atualizar indicadores',exact:true})).toHaveCount(0);
  await expect(page.locator('.p3-metric').filter({hasText:'Recebido hoje'})).toContainText('25,00');
  expect(logs).toBeGreaterThan(0); expect(logs).toBeLessThan(5);
});

for(const width of [320,1366]) test(`Master distingue implantação pendente e falhas por recurso ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:900}); await page.emulateMedia({reducedMotion:'reduce'});
  await mockBackend(page,{auth:true,master:true});
  const events=['food_print_product_cost_revisions','food_print_jobs'].map((resource,index)=>({id:'error-'+index,kind:'interaction',action:'admin_request_failed',result:'error',route:'/admin/impressao-3d/custos',storeId:STORE,storeName:'Loja sintética',errorCode:'PGRST202',errorMessage:`GET ${resource} · HTTP 404`,createdAt:new Date().toISOString(),appVersion:'0.6.5'}));
  await page.route('**/rpc/food_platform_list_event_log_v1',r=>r.fulfill({json:events}));
  await page.route('**/rpc/food_platform_feature_readiness_v1',r=>r.fulfill({json:{scope:'database',features:[{code:'printing_costs',label:'Impressão 3D · histórico de custos',ready:true},{code:'beauty',label:'Beleza · agenda e encaixes',ready:false}]}}));
  await page.goto('/admin-master/diagnostico');
  const readiness=page.locator('.operational-details').filter({has:page.getByText('Recursos e dependências por ramo',{exact:true})});
  await expect(readiness.locator(':scope > .vw-collapse__trigger')).toHaveAttribute('aria-expanded','true');
  await expect(readiness).toContainText('Beleza · agenda e encaixes · Implantação pendente');
  const center=page.locator('#incidentes');
  await expect(center.locator('.vw-incident-list article')).toHaveCount(2);
  await expect(center).toContainText('GET food_print_product_cost_revisions');
  await center.getByRole('button',{name:'Revisar prompt'}).click();
  await expect(center.getByRole('textbox')).toHaveValue(/GET food_print_jobs/);
  await expect(center.getByRole('textbox')).not.toHaveValue(new RegExp(STORE));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  await page.screenshot({path:info.outputPath('master-'+width+'.png'),fullPage:true});
});

test('arquivo de rota ausente mostra recuperação sem tela em branco nem recarga automática',async({page},info)=>{
  await page.setViewportSize({width:320,height:900}); await page.emulateMedia({reducedMotion:'reduce'});
  await mockBackend(page,{auth:true});
  const logs:any[]=[];
  await page.route('**/rpc/food_log_platform_event_v1',r=>{logs.push(r.request().postDataJSON());return r.fulfill({json:'local-event'});});
  await page.route('**/src/pages/admin/Settings.tsx*',r=>r.abort('failed'));
  await page.goto('/admin/configuracoes');
  const recovery=page.getByRole('alert',{name:'Recuperar interface'});
  await expect(recovery).toContainText('Não foi possível carregar parte da tela');
  await expect(recovery.getByRole('button',{name:'Recarregar interface'})).toBeVisible();
  await expect.poll(()=>logs.filter(item=>item.p_action==='admin_interface_load_failed').length).toBe(1);
  expect(page.url()).toContain('/admin/configuracoes');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  await page.screenshot({path:info.outputPath('falha-arquivo-320.png'),fullPage:true});
});

for (const width of [320, 390, 768, 1366]) test(`rede volta sem perder a edição ${width}px`, async ({ page, context }, info) => {
  await page.setViewportSize({ width, height: 820 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockBackend(page, { auth: true, enabled: true });
  await page.goto('/admin/produtos/novo');
  const field = page.getByLabel('Nome do produto');
  await field.fill('Rascunho local');
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('vite:preloadError')));
  const recovery = page.getByRole('alert', { name: 'Recuperar interface' });
  const reload = recovery.getByRole('button', { name: 'Recarregar interface' });
  await expect(recovery).toContainText('Sem conexão');
  await expect(reload).toBeDisabled();
  await context.setOffline(false);
  await expect(reload).toBeEnabled();
  await expect(recovery).not.toContainText('Sem conexão');
  expect(await recovery.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await recovery.screenshot({ path: info.outputPath('recuperacao-' + width + '.png') });
  await recovery.getByRole('button', { name: 'Continuar nesta tela' }).click();
  await expect(recovery).toBeHidden();
  await expect(field).toHaveValue('Rascunho local');
});

test('a recuperação do Master mantém o login da plataforma', async ({page}) => {
  await mockBackend(page, {auth:true, master:true});
  await page.route('**/src/pages/master/Diagnostics.tsx*', r => r.abort('failed'));
  await page.goto('/admin-master/diagnostico');
  const recovery = page.getByRole('alert', { name:'Recuperar interface' });
  await expect(recovery.getByRole('button', { name:'Ir para o login' })).toBeVisible({timeout:15000});
  const target = page.waitForRequest(r => r.isNavigationRequest() && new URL(r.url()).pathname === '/admin-master/login');
  await recovery.getByRole('button', { name:'Ir para o login' }).click();
  await target;
});

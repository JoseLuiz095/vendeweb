import { test,expect } from '@playwright/test';
import { mockBackend,STORE } from './fixtures';
import { buildIncidentDigest,buildIncidentPrompt } from '../../../src/utils/incidentDigest';
import type { PlatformEventLog } from '../../../src/services/interactionTelemetry';
const sample:PlatformEventLog={id:'event-1',createdAt:new Date().toISOString(),kind:'interaction',result:'error',action:'order_payment_confirmed',route:'/admin/pedidos/segredo?email=privado@example.invalid',errorCode:'TypeError',errorMessage:'Cannot read undefined — senha minha-secreta — pessoa@example.invalid',storeId:STORE,storeName:'Cliente Privado',appVersion:'0.6.5'};
const samples=[sample,{...sample,id:'event-2'},{...sample,id:'event-3',action:'checkout_failed',errorCode:'PGRST202',errorMessage:'schema cache'}, {...sample,id:'event-4',result:'success' as const}];

test('agrupa evidências sem duplicar nem exportar dados privados',()=>{
  const result=buildIncidentDigest([...samples,sample]);
  expect(result.total).toBe(3);
  expect(result.patterns).toHaveLength(2);
  expect(result.patterns[0].count).toBe(2);
  expect(result.affectedStores).toBe(1);
  const prompt=buildIncidentPrompt(result.patterns,samples.length);
  expect(prompt).toContain('order_payment_confirmed');
  expect(prompt).toContain('/admin/pedidos/:param');
  expect(prompt).toContain('PGRST202');
  for(const secret of ['minha-secreta','privado@example.invalid','pessoa@example.invalid','Cliente Privado',STORE,'segredo'])expect(prompt).not.toContain(secret);
  expect(buildIncidentPrompt([],0)).toBe('');
});

test('todos os 12 ramos aparecem na demonstração e encaminham ao cadastro correto',async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:900});
  await mockBackend(page);
  await page.route('**/rest/v1/rpc/food_get_public_landing_v1',route=>route.fulfill({json:{stores:[],plans:[],demo_enabled:true,demo_duration_days:30}}));
  await page.goto('/?segment=printing3d#demonstracao');
  await expect(page.locator('.segment-workbench--printing3d')).toBeVisible();
  const group=page.getByRole('group',{name:'Escolha o segmento da demonstração'});
  await expect(group.getByRole('button')).toHaveCount(12);
  const branches=[['Doces e confeitaria','confectionery'],['Impressão 3D e personalizados','printing3d'],['Serviços e outros negócios','services'],['Fitness/Academia','fitness'],['Beleza e Estética','beauty']];
  for(const [label,id] of branches){
    await group.getByRole('button',{name:label,exact:true}).click();
    const workbench=page.locator('.segment-workbench--'+id);
    await expect(workbench.getByRole('link',{name:'Começar com este segmento'})).toHaveAttribute('href','/cadastro?plan=DEMO&segment='+id);
    if(['confectionery','printing3d'].includes(id)){
      await workbench.getByRole('button',{name:/Adicionar .* ao exemplo/}).first().click();
      await workbench.getByRole('button',{name:'Simular pedido'}).click();
    }else{
      await workbench.getByRole('button',{name:'Reservar horário de exemplo'}).click();
    }
    await expect(workbench.locator('.lab-order')).toBeVisible();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('todos-ramos-mobile.png'),fullPage:true});
});

for(const width of [390,1366]){
  test(`central de incidentes consolida e permite selecionar padrões em ${width}px`,async({page},testInfo)=>{
    await page.setViewportSize({width,height:900});
    await mockBackend(page,{auth:true,master:true});
    await page.route('**/rest/v1/rpc/food_platform_list_event_log_v1',r=>r.fulfill({json:samples}));
    await page.goto('/admin-master/diagnostico');
    const center=page.locator('#incidentes');
    await expect(center.locator('.vw-incident-list article')).toHaveCount(2);
    await center.getByRole('button',{name:'Revisar prompt'}).click();
    const prompt=center.getByRole('textbox',{name:'Prompt técnico para revisão'});
    await expect(prompt).toHaveValue(/order_payment_confirmed/);
    await expect(prompt).not.toHaveValue(/minha-secreta/);
    await center.getByRole('checkbox').first().uncheck();
    await expect(prompt).not.toHaveValue(/order_payment_confirmed/);
    await expect(prompt).toHaveValue(/checkout_failed/);
    await center.getByRole('button',{name:'Selecionar todos'}).click();
    await expect(prompt).toHaveValue(/order_payment_confirmed/);
    await center.screenshot({path:testInfo.outputPath('incidentes-'+width+'.png')});
  });
}
test('divulgação seleciona ramo e monta material, links e condições reais',async({page})=>{
  await mockBackend(page,{auth:true,master:true});
  await page.route('**/rest/v1/food_platform_settings?*',r=>r.fulfill({json:[{id:1,demo_enabled:true,demo_duration_days:30,demo_warning_days:5}]}));
  await page.goto('/admin-master/expansao');
  await page.getByLabel('Segmento de destino').selectOption('printing3d');
  await page.getByRole('combobox',{name:'Canal'}).selectOption('video');
  await expect(page.getByLabel('Texto pronto para divulgar')).toHaveValue(/Roteiro curto/);
  await expect(page.getByLabel('Texto pronto para divulgar')).toHaveValue(/30 dias/);
  await expect(page.getByLabel('URL gerada para divulgação')).toHaveValue(/segment=printing3d.*#demonstracao/);
  await page.getByRole('combobox',{name:'Destino',exact:true}).selectOption('signup');
  await expect(page.getByLabel('URL gerada para divulgação')).toHaveValue(/\/cadastro\?.*segment=printing3d.*plan=DEMO/);
});

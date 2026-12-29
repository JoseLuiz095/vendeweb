import {test,expect,type Page} from '@playwright/test';
import {mockBackend,STORE} from './fixtures';
async function services(page:Page){
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'services'},legacy:false,can_initialize:false,modules:[{code:'clients',effective:true},{code:'appointments',effective:true}]}}));
 await page.goto('/admin');
 return page.getByRole('region',{name:'Rotinas e ferramentas'});
}
test('ferramentas permitem fixar, filtrar e recuperar atalhos após recarregar',async({page})=>{
 await page.setViewportSize({width:390,height:850});const hub=await services(page);
 await expect(hub.getByLabel('Buscar ferramenta')).toBeHidden();
  await hub.locator('.vw-routine-filters > .vw-collapse__trigger').click();
  await hub.getByLabel('Buscar ferramenta').fill('preco');await expect(hub.getByRole('link')).toHaveCount(1);
  await hub.getByRole('button',{name:'Fixar Preços e disponibilidade',exact:true}).click();
  await hub.getByLabel('Buscar ferramenta').clear();await hub.getByRole('button',{name:'Fixados (1)',exact:true}).click();
  await expect(hub.getByRole('link')).toHaveCount(1);await expect(hub.getByRole('link')).toHaveAttribute('href','/admin/produtos');
  await page.reload();const restored=page.getByRole('region',{name:'Rotinas e ferramentas'});
  await restored.locator('.vw-routine-filters > .vw-collapse__trigger').click();
  await restored.getByRole('button',{name:'Fixados (1)',exact:true}).click();
  await expect(restored.getByRole('button',{name:'Desafixar Preços e disponibilidade',exact:true})).toHaveAttribute('aria-pressed','true');
  await restored.getByRole('button',{name:'Desafixar Preços e disponibilidade',exact:true}).click();
  await expect(restored.getByRole('button',{name:'Fixados (1)',exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('categoria combina com busca e limpar retorna às ferramentas permitidas',async({page})=>{
  const hub=await services(page);
  await hub.locator('.vw-routine-filters > .vw-collapse__trigger').click();
 await hub.getByRole('button',{name:'Gestão da loja',exact:true}).click();
 await expect(hub.getByRole('link',{name:/Agenda/})).toHaveCount(0);
 await hub.getByLabel('Buscar ferramenta').fill('agenda');
 await expect(hub.getByRole('status')).toContainText('Nenhuma ferramenta');
 await hub.getByRole('button',{name:'Limpar busca',exact:true}).click();
 await expect(hub.getByRole('link',{name:'Agenda Organizar atendimentos',exact:true})).toBeVisible();
});
test('módulos indisponíveis não viram atalhos fixados por preferência antiga',async({page})=>{
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'retail'},legacy:false,can_initialize:false,modules:[]}}));
 await page.goto('/admin');
 await page.evaluate(store=>localStorage.setItem('vendeweb:workspace:v1:'+encodeURIComponent(store)+':retail',JSON.stringify(['/admin/operacao?tab=appointments'])),STORE);
 await page.reload();const hub=page.getByRole('region',{name:'Rotinas e ferramentas'});
 await expect(hub.getByRole('button',{name:/Fixados/})).toHaveCount(0);
 await expect(hub.getByRole('heading',{name:'Sua loja, em movimento'})).toBeVisible();
 await expect(hub.getByRole('button',{name:'Atendimentos e projetos',exact:true})).toHaveCount(0);
 await expect(hub.getByRole('link',{name:/Agenda|Campanhas/})).toHaveCount(0);
});


for(const width of [320,390,768,1366]){
 test(`comércio abre catálogo e ajuste rápido pelo novo atalho em ${width}px`,async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width,height:900});await mockBackend(page,{auth:true});
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'retail'},legacy:false,modules:[]}}));
  await page.goto('/admin');const hub=page.getByRole('region',{name:'Rotinas e ferramentas'});
  const catalog=hub.getByRole('link',{name:'Preços e disponibilidade Atualizar o catálogo',exact:true});
  if(!await catalog.isVisible())await hub.getByRole('button',{name:/Ver todas as ferramentas/}).click();
  await catalog.click();
  await expect(page).toHaveURL(/\/admin\/produtos$/);
  await expect(page.getByRole('heading',{name:'Catálogo',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Editar preço e disponibilidade de Brigadeiro teste',exact:true}).first().click();
  const form=page.getByRole('form',{name:'Ajuste rápido de Brigadeiro teste',exact:true});
  await expect(form.getByLabel('Preço da venda normal',{exact:true})).toHaveValue('10');
  await expect(form.getByRole('combobox')).toHaveAccessibleName(/Disponibilidade/);
  await expect(form.getByRole('combobox')).toHaveValue('available');
  await form.getByRole('button',{name:'Cancelar',exact:true}).click();
  await expect(form).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
 });
 test(`serviços abre agenda e formulário próprios pelo atalho em ${width}px`,async({page})=>{
  const errors:string[]=[],calls:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width,height:900});
  await mockBackend(page,{auth:true});
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'services'},legacy:false,modules:[{code:'clients',effective:true},{code:'appointments',effective:true}]}}));
  await page.route('**/rpc/food_business_operate',r=>{calls.push(r.request().postDataJSON().p_action);return r.fulfill({json:{items:[]}});});
  await page.goto('/admin');await page.getByRole('region',{name:'Rotinas e ferramentas'}).getByRole('link',{name:'Agenda Organizar atendimentos',exact:true}).click();
  await expect(page).toHaveURL(/\/admin\/operacao\?tab=appointments$/);
  await expect(page.getByRole('navigation',{name:'Operação por módulo'}).getByRole('button',{name:'Agenda',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Novo atendimento',exact:true}).click();
  await expect(page.getByLabel('Início',{exact:true})).toBeVisible();await expect(page.getByLabel('Término',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Salvar registro',exact:true})).toBeVisible();
  expect(calls.length).toBeGreaterThan(0);expect(calls.every(a=>a.endsWith('.list'))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(errors).toEqual([]);
 });
 test(`locações abre operação de equipamentos pelo atalho em ${width}px`,async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width,height:900});await mockBackend(page,{auth:true,enabled:true});
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'rentals'},legacy:false,modules:[{code:'rentals',effective:true}]}}));
  await page.goto('/admin');const hub=page.getByRole('region',{name:'Rotinas e ferramentas'});
  await hub.getByRole('link',{name:'Reservas e equipamentos Datas, disponibilidade e devoluções',exact:true}).click();
  await expect(page).toHaveURL(/\/admin\/modulos\?tab=rentals$/);
  await expect(page.getByRole('heading',{name:'Operação de aluguel',exact:true})).toBeVisible();
  await expect(page.getByLabel('Início do período',{exact:true})).toBeHidden();
  await page.locator('.rental-availability-details > .vw-collapse__trigger').click();
  await expect(page.getByLabel('Início do período',{exact:true})).toBeVisible();await expect(page.getByLabel('Término do período',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Consultar no servidor',exact:true})).toBeDisabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(errors).toEqual([]);
 });
}
for(const [role,enabled] of [['owner',false],['attendant',true]] as const)test(`locações não expõe ferramenta fora do módulo ou perfil: ${role}/${enabled}`,async({page})=>{
 await mockBackend(page,{auth:true,enabled:true});
 await page.route('**/rest/v1/food_store_users?**',r=>r.fulfill({json:[{id:STORE,user_id:'90000000-0000-4000-8000-000000000001',store_id:STORE,role,active:true,must_change_password:false}]}));
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'rentals'},legacy:false,modules:[{code:'rentals',effective:enabled}]}}));
 await page.goto('/admin');const hub=page.getByRole('region',{name:'Rotinas e ferramentas'});
 if(role==='owner'){await expect(hub).toBeVisible();await expect(hub.getByRole('link',{name:/Reservas e equipamentos/})).toHaveCount(0);}
 else {await expect(page.getByRole('heading',{name:'Acesso indisponível',exact:true})).toBeVisible();await expect(hub).toHaveCount(0);await expect(page.getByRole('link',{name:/Reservas e equipamentos/})).toHaveCount(0);}
});


for (const width of [320, 1366]) {
 test(`painel de alimentação prioriza atalhos e abre produção sob demanda em ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await mockBackend(page,{auth:true});
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'food'},legacy:false,modules:[]}}));
  await page.goto('/admin');
  const routine=page.getByRole('region',{name:'Rotinas e ferramentas'});
  await expect(routine.getByRole('link').first()).toBeVisible();
  const metrics=page.getByRole('region',{name:'O que importa hoje'});
  await expect(metrics).toBeVisible();
  const [routineBox,metricsBox]=await Promise.all([routine.boundingBox(),metrics.boundingBox()]);
  expect(routineBox).not.toBeNull();
  expect(metricsBox).not.toBeNull();
  if (width===1366) expect(metricsBox!.x).toBeGreaterThan(routineBox!.x);
  else expect(metricsBox!.y).toBeGreaterThan(routineBox!.y);
  await expect(routine.getByLabel('Buscar ferramenta')).toBeHidden();
  const production=page.locator('.dashboard-home__disclosure').filter({has:page.locator('.vw-collapse__trigger').getByText('Produção e entregas',{exact:true})});
  const productionTrigger=production.locator(':scope > .vw-collapse__trigger');
  await expect(productionTrigger).toHaveAttribute('aria-expanded','false');
  await productionTrigger.click();
  await expect(productionTrigger).toHaveAttribute('aria-expanded','true');
  await expect(production.getByText('O que preparar e entregar',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}

import {test,expect} from '@playwright/test';
import {mockBackend,STORE} from './fixtures';
for(const segment of ['food','confectionery','florist','retail','services','rentals','printing3d','personal','fitness','nutrition','creator'])test(`rotina operacional usa cadastro e módulos: ${segment}`,async({page})=>{
 await mockBackend(page,{auth:true});await page.setViewportSize({width:390,height:850});
 const codes=segment==='creator'?['creator']:['personal','fitness','nutrition','services'].includes(segment)?['clients','appointments']:[];
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:segment},legacy:false,can_initialize:false,modules:codes.map(code=>({code,effective:true}))}}));
 await page.goto('/admin');
 if(segment==='printing3d'){
  await expect(page.getByRole('heading',{name:'Sua oficina, pronta para o dia',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Revisar projetos',exact:true})).toHaveAttribute('href','/admin/impressao-3d/orcamentos');
  await expect(page.getByRole('link',{name:'Abrir fila de impressão',exact:true})).toHaveAttribute('href','/admin/impressao-3d/producao');
  // O caixa integra os indicadores prioritários da oficina, sem confirmar pagamento.
  await expect(page.getByRole('link',{name:/Recebido hoje/})).toHaveAttribute('href','/admin/financeiro');
  const guide=page.locator('.p3-overview-details');
  const guideTrigger=guide.locator(':scope > .vw-collapse__trigger');
  await expect(guideTrigger).toHaveAttribute('aria-expanded','false');
  await guideTrigger.click();
  await expect(guide).toContainText('Avançar produção não confirma Pix automaticamente');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  return;
 }
 if(segment==='fitness'){await expect(page.getByTestId('fitness-office')).toBeVisible();await expect(page.getByRole('link',{name:'Ver agenda',exact:true})).toHaveAttribute('href','/admin/fitness/agenda');await page.getByRole('button',{name:'Abrir menu',exact:true}).click();const nav=page.getByRole('navigation',{name:'Navegação do negócio'});await expect(nav.getByRole('link',{name:'Alunos e pacientes',exact:true})).toHaveAttribute('href','/admin/fitness/pessoas');await expect(nav).not.toContainText('Academia');return;}const hub=page.getByRole('region',{name:'Rotinas e ferramentas'});
 await expect(hub).toBeVisible();
 if(codes.includes('appointments'))await expect(hub.getByRole('link',{name:'Agenda Organizar atendimentos'})).toBeVisible();
 if(codes.includes('creator'))await expect(hub.getByRole('link',{name:/Campanhas/})).toBeVisible();
 const expand=hub.getByRole('button',{name:/Ver todas as ferramentas/});if(await expand.count())await expand.click();
 await expect(hub.getByRole('link',{name:/Conferir pagamentos/})).toHaveAttribute('href','/admin/pedidos?queue=payment');
 if(codes.includes('appointments'))await expect(hub.getByRole('link',{name:'Agenda Organizar atendimentos'})).toHaveAttribute('href',segment==='fitness'?'/admin/fitness':'/admin/operacao?tab=appointments');
 else await expect(hub.getByRole('link',{name:'Agenda Organizar atendimentos'})).toHaveCount(0);
 if(segment==='fitness')await expect(hub.getByRole('link',{name:/Alunos Cadastro/})).toBeVisible();
 await hub.locator('.vw-routine-filters > .vw-collapse__trigger').click();
 await hub.getByLabel('Buscar ferramenta').fill('preco');await expect(hub.getByRole('link')).toHaveCount(1);await expect(hub.getByRole('link')).toContainText('Preços');
 await hub.getByLabel('Buscar ferramenta').fill('inexistente');await expect(hub.getByRole('status')).toContainText('Nenhuma ferramenta');await hub.getByRole('button',{name:'Limpar busca'}).click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

for (const [name,codes] of [['com nutrição',['clients','appointments','training','nutrition']],['sem nutrição',['clients','appointments','training']]] as const) test(`painel Fitness ${name} respeita módulos e agenda`,async({page})=>{
 await mockBackend(page,{auth:true});await page.setViewportSize({width:390,height:850});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'fitness'},legacy:false,can_initialize:false,modules:codes.map(code=>({code,effective:true}))}}));
 await page.route('**/rpc/food_fitness_status',r=>r.fulfill({json:{appointments:[{id:'futuro',starts_at:'2099-01-01T17:00:00Z',status:'confirmed'},{id:'cancelado',starts_at:'2099-01-02T17:00:00Z',status:'cancelled'}]}}));
 await page.route('**/rpc/food_fitness_professional_areas_v1',r=>r.fulfill({json:{fitness:true,training:true,nutrition:name==='com nutrição',needs_mfa:false}}));
 await page.route('**/rpc/food_business_operate',r=>r.fulfill({json:{items:[]}}));
 await page.goto('/admin');const home=page.getByTestId('fitness-office');
 await expect(home.getByRole('link',{name:'Preparar treino',exact:true})).toHaveAttribute('href','/admin/fitness/treinos');
 await expect(home.getByRole('link',{name:'Gerenciar fichas da nutricionista',exact:true})).toHaveAttribute('href','/admin/fitness/alimentacao');
 await expect(home.getByText(/Confirmado/)).toBeVisible();await expect(home.getByText('Cancelado')).toHaveCount(0);
 await page.getByRole('link',{name:'Gerenciar fichas da nutricionista',exact:true}).click();
 await expect(page.getByText('Meu atendimento como nutricionista vinculada',{exact:true})).toHaveCount(name==='com nutrição'?1:0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

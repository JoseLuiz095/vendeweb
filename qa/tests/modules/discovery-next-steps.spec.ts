import {test,expect,type Page} from '@playwright/test';
import {mockBackend,snapshot,store,STORE} from './fixtures';
async function catalog(page:Page,segment='retail'){
 await mockBackend(page);
 const themed={...store,slug:'vitrine-teste',visual_theme:{preset:'foodweb',businessSegment:segment}};
 await page.route('**/rpc/food_get_public_storefront_v1',r=>r.fulfill({json:{...snapshot,store:themed}}));
 await page.route('**/rpc/food_resolve_storefront_status',r=>r.fulfill({json:{found:true,id:STORE,name:themed.name,status:'online'}}));
 await page.goto('/vitrine-teste');
}
for(const width of [320,390,768,1366])test(`cliente salva, filtra e recupera produto em ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});await catalog(page);
 await page.getByRole('button',{name:'Salvar produto: Brigadeiro teste',exact:true}).click();
 await expect(page.getByRole('button',{name:'Remover dos salvos: Brigadeiro teste',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Produtos salvos (1)',exact:true}).click();
 await expect(page.getByRole('button',{name:'Produtos salvos (1)',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.reload();
 await expect(page.getByRole('button',{name:'Produtos salvos (1)',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Remover dos salvos: Brigadeiro teste',exact:true}).click();
 await page.getByRole('button',{name:'Produtos salvos (0)',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'Nenhum produto salvo disponível'})).toBeVisible();
 await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
 await expect(page.getByRole('button',{name:'Salvar produto: Brigadeiro teste',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('alimentação mantém catálogo sem novos controles',async({page})=>{
 await catalog(page,'food');await expect(page.getByRole('region',{name:'Organizar produtos do catálogo'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Salvar produto: Brigadeiro teste',exact:true})).toHaveCount(0);
});
test('movimento reduzido desliga animação dos cartões',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await catalog(page);
 await expect(page.locator('.catalog-enhanced').first()).toBeVisible();
 expect(await page.locator('.catalog-enhanced').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
});
test('lojista encontra os próximos passos da venda sem buscar ferramenta',async({page})=>{
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'retail'},legacy:false,modules:[]}}));
 await page.goto('/admin');const next=page.getByRole('region',{name:'Próximos passos das vendas'});
 await expect(next.getByRole('link',{name:/Conferir recebimentos/})).toHaveAttribute('href','/admin/pedidos?queue=payment');
 await expect(next.getByRole('link',{name:/Preparar e separar/})).toHaveAttribute('href','/admin/pedidos?queue=fulfillment');
 await expect(next).toContainText('não de todo o histórico');
});
test('calculadora começa básica e mantém custo detalhado ao alternar',async({page})=>{
 await mockBackend(page,{auth:true,enabled:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'printing3d'},legacy:false,modules:[{code:'custom',effective:true}]}}));
 await page.goto('/admin/impressao-3d/custos');
 await expect(page.getByRole('heading',{name:'Calculadora de impressão 3D',exact:true})).toBeVisible();
 await expect(page.getByLabel('Filamento (g)',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Potência (W)',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Detalhar custos',exact:true}).click();
 await page.getByLabel('Potência (W)',{exact:true}).fill('350');
 await page.getByRole('button',{name:'Cálculo básico',exact:true}).click();
 await expect(page.getByLabel('Potência (W)',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('note')).toContainText('demais padrões de custo');
 await page.getByRole('button',{name:'Detalhar custos',exact:true}).click();
 await expect(page.getByLabel('Potência (W)',{exact:true})).toHaveValue('350');
});

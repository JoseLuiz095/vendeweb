import {test,expect,type Page} from '@playwright/test';
import {mockBackend,snapshot,store,STORE} from './fixtures';
async function catalog(page:Page,segment='retail',storeId=STORE){
 await mockBackend(page);
 const themed={...store,id:storeId,slug:'vitrine-teste',visual_theme:{preset:'foodweb',businessSegment:segment}};
 await page.route('**/rpc/food_get_public_storefront_v1',r=>r.fulfill({json:{...snapshot,store:themed,products:[{...snapshot.products[0],store_id:storeId},{...snapshot.products[0],id:'20000000-0000-4000-8000-000000000002',store_id:storeId,name:'Produto econômico',slug:'economico',price:5,featured:false}]}}));
 await page.route('**/rpc/food_resolve_storefront_status',r=>r.fulfill({json:{found:true,id:STORE,name:themed.name,status:'online'}}));
 await page.goto('/vitrine-teste');
}
for(const width of [320,390,768,1366])test(`cliente salva, filtra e recupera produto em ${width}px`,async({page},testInfo)=>{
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
 for(const card of await page.locator('.catalog-enhanced').all())await expect(card).toHaveCSS('opacity','1');
 const clipped=await page.locator('.catalog-enhanced').evaluateAll(cards=>cards.some(card=>Array.from(card.querySelectorAll('.product-card-buy,.product-card-add')).some(button=>{const bounds=button.getBoundingClientRect(),parent=card.getBoundingClientRect();return bounds.width>0&&(bounds.right>parent.right+1||bounds.left<parent.left-1);})));
 expect(clipped).toBe(false);
 if(width===390)await page.screenshot({path:testInfo.outputPath('discovery-client-390.png'),fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('alimentação mantém catálogo sem novos controles',async({page},testInfo)=>{
 await catalog(page,'food');await expect(page.getByRole('region',{name:'Organizar produtos do catálogo'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Salvar produto: Brigadeiro teste',exact:true})).toHaveCount(0);
});
test('movimento reduzido desliga animação dos cartões',async({page},testInfo)=>{
 await page.emulateMedia({reducedMotion:'reduce'});await catalog(page);
 await expect(page.locator('.catalog-enhanced').first()).toBeVisible();
 expect(await page.locator('.catalog-enhanced').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
});
test('lojista encontra os próximos passos da venda sem buscar ferramenta',async({page},testInfo)=>{
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'retail'},legacy:false,modules:[]}}));
 await page.goto('/admin');const next=page.getByRole('region',{name:'Próximos passos das vendas'});
 await expect(next.getByRole('link',{name:/Conferir recebimentos/})).toHaveAttribute('href','/admin/pedidos?queue=payment');
 await expect(next.getByRole('link',{name:/Preparar e separar/})).toHaveAttribute('href','/admin/pedidos?queue=fulfillment');
 await expect(next).toContainText('não de todo o histórico');
 await next.screenshot({path:testInfo.outputPath('discovery-sales-next.png')});
});
test('calculadora começa básica e mantém custo detalhado ao alternar',async({page})=>{
 await mockBackend(page,{auth:true,enabled:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'printing3d'},legacy:false,modules:[{code:'custom',effective:true}]}}));
 await page.goto('/admin/impressao-3d/custos');
 await expect(page.getByRole('heading',{name:'Calculadora de impressão 3D',exact:true})).toBeVisible();
 await expect(page.getByLabel('Filamento (g)',{exact:true})).toBeVisible();
 const labor=page.getByLabel('Mão de obra (R$)',{exact:true});
 const toggle=page.getByRole('checkbox',{name:/Incluir custos adicionais/});
 await expect(labor).toBeHidden();
 const settingsRow=(label:string)=>page.locator('.p3-setting-row').filter({has:page.getByText(label,{exact:true})});
 await settingsRow('Adicionais').click();
 await expect(toggle).not.toBeChecked();
 await toggle.check();
 const includeLabor=page.getByRole('checkbox',{name:'Incluir mão de obra',exact:true});
 await includeLabor.check();
 await labor.fill('3.50');
 await toggle.uncheck();
 await expect(includeLabor).not.toBeChecked();
 await toggle.check();
 await expect(includeLabor).toBeChecked();
 await expect.poll(() => labor.evaluate((input: HTMLInputElement) => input.valueAsNumber)).toBe(3.5);
 await settingsRow('Impressora').click();
 await expect(page.getByLabel('Potência média (W)',{exact:true})).toBeVisible();
});

test('ordenação mostra o menor preço antes dos destaques',async({page},testInfo)=>{
 await catalog(page);await page.getByLabel('Ordenar produtos',{exact:true}).selectOption('price-low');
 await expect(page.locator('.catalog-enhanced h3').first()).toHaveText('Produto econômico');
});
test('produtos salvos ficam separados por loja',async({page},testInfo)=>{
 await catalog(page);await page.getByRole('button',{name:'Salvar produto: Brigadeiro teste',exact:true}).click();
 await catalog(page,'retail','00000000-0000-4000-8000-000000000002');
 await expect(page.getByRole('button',{name:'Produtos salvos (0)',exact:true})).toBeVisible();
 await catalog(page);await expect(page.getByRole('button',{name:'Produtos salvos (1)',exact:true})).toBeVisible();
});

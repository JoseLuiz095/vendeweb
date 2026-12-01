import {test,expect,type Page} from '@playwright/test';
import {mockBackend,STORE,product,snapshot,settings} from './fixtures';
const defaults={grams:20,hours:2,cents_per_gram:12,watts:200,energy_cents_kwh:100,machine_cents_hour:200,labor_cents:500,finishing_cents:100,margin_bps:3000};
async function setup(page:Page){
 await mockBackend(page,{auth:true,enabled:true});const writes:any[]=[];
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'printing3d'},legacy:false,modules:[{code:'custom',effective:true}]}}));
 await page.route('**/rest/v1/food_module_settings?**',r=>r.fulfill({json:[{...settings,custom_enabled:true,print_cost_defaults:defaults}]}));
 await page.route('**/rest/v1/food_print_external_models?**',r=>r.fulfill({json:[]}));
 await page.route('**/rpc/food_print_external_model_v1',r=>{const body=r.request().postDataJSON();writes.push(body);return r.fulfill({json:{id:body.p_product}});});
 return writes;
}
for(const width of [320,390,768,1366])test(`importação assistida com rascunho oculto em ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});const writes=await setup(page);await page.goto('/admin/produtos');
 await page.getByRole('button',{name:'Trazer do MakerWorld',exact:true}).click();const dialog=page.getByRole('dialog');
 await expect(dialog.getByText('Importação assistida',{exact:true})).toBeVisible();
 await dialog.getByLabel('Link do modelo no MakerWorld').fill('https://makerworld.com.evil.test/models/12345');
 await dialog.getByRole('button',{name:'Criar rascunho oculto'}).click();await expect(dialog.getByRole('alert')).toContainText('link de modelo válido');expect(writes).toHaveLength(0);
 await dialog.getByLabel('Link do modelo no MakerWorld').fill('https://makerworld.com/pt/models/12345-meu-modelo?from=search');
 await dialog.getByLabel('Nome próprio do produto').fill('Suporte de mesa da oficina');await dialog.getByRole('combobox',{name:'Categoria do produto importado',exact:true}).selectOption(product.category_id);
 await dialog.getByLabel('Situação da permissão comercial').selectOption('confirmed');await dialog.getByRole('button',{name:'Criar rascunho oculto'}).click();await expect(dialog.getByRole('alert')).toContainText('criador, licença');expect(writes).toHaveLength(0);
 await dialog.getByLabel('Situação da permissão comercial').selectOption('unknown');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:`qa/test-results/preview-makerworld-${width}.png`,fullPage:true});
 await dialog.getByRole('button',{name:'Criar rascunho oculto'}).click();await expect(dialog.getByRole('heading',{name:'Rascunho criado e oculto'})).toBeVisible();
 expect(writes).toHaveLength(1);expect(writes[0].p_model.permission).toBe('unknown');expect(writes[0].p_model.source_url).toBe('https://makerworld.com/pt/models/12345-meu-modelo');expect(writes[0].p_model.price_reviewed).toBe(false);expect(writes[0].p_draft.price_cents).toBe(0);
});
test('calculadora rateia mesa, usa preço do rolo e invalida aceite quando dados mudam',async({page})=>{
 await setup(page);await page.setViewportSize({width:390,height:900});await page.goto('/admin/impressao-3d/custos');
 await page.getByText('1. Preencher pelo arquivo do projeto',{exact:true}).click();await page.getByLabel('Peças produzidas na mesa').fill('2');
 await page.getByLabel('Arquivo fatiado',{exact:true}).setInputFiles({name:'teste.gcode',mimeType:'text/plain',buffer:Buffer.from('; model printing time: 2h\n; total filament weight [g] : 40')});
 await page.getByRole('button',{name:'Preencher previsão com esta mesa'}).click();await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('20');await expect(page.getByLabel('Tempo de máquina (h)',{exact:true})).toHaveValue('1');
 await page.getByText('2. Calcular o custo pelo rolo ou estoque',{exact:true}).click();await page.getByLabel('Preço pago no rolo (R$)').fill('90');await page.getByRole('button',{name:'Usar custo deste rolo'}).click();await expect(page.getByLabel('Custo do filamento por grama (R$)',{exact:true})).toHaveValue('0.09');
 const apply=page.getByRole('button',{name:'Usar no orçamento',exact:true});await expect(apply).toBeDisabled();await page.getByLabel('Conferi peso, tempo, fontes e todos os custos desta estimativa.').check();await expect(apply).toBeEnabled();
 await page.getByLabel('Peças produzidas na mesa').fill('4');await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('10');await expect(apply).toBeDisabled();
 await page.getByLabel('Preço final por unidade (R$)',{exact:true}).fill('1000000000000000');await expect(page.getByRole('alert')).toContainText('preço final entre');await expect(apply).toBeDisabled();await page.getByLabel('Preço final por unidade (R$)',{exact:true}).fill('');
 await page.getByText('1. Preencher pelo arquivo do projeto',{exact:true}).click();await page.getByText('2. Calcular o custo pelo rolo ou estoque',{exact:true}).click();await page.screenshot({path:'qa/test-results/preview-calculadora-390.png',fullPage:true});
});
test('arquivo sem tempo exige completar o dado; divergência de filamentos bloqueia aplicação',async({page})=>{
 await setup(page);await page.goto('/admin/impressao-3d/custos');await page.getByText('1. Preencher pelo arquivo do projeto',{exact:true}).click();
 await page.getByLabel('Arquivo fatiado',{exact:true}).setInputFiles({name:'sem-tempo.gcode',mimeType:'text/plain',buffer:Buffer.from('; total filament weight [g] : 40')});await page.getByRole('button',{name:'Preencher previsão com esta mesa'}).click();
 await expect(page.getByText(/Dados insuficientes: Tempo de impressão/)).toBeVisible();await expect(page.getByRole('button',{name:'Usar no orçamento',exact:true})).toBeDisabled();
 await page.getByLabel('Arquivo fatiado',{exact:true}).setInputFiles({name:'cores.gcode',mimeType:'text/plain',buffer:Buffer.from('; model printing time: 1h\n; total filament weight [g] : 40\n; filament used [g] = 10, 10')});
 await expect(page.getByText(/O peso dos filamentos difere/)).toBeVisible();await expect(page.getByRole('button',{name:'Preencher previsão com esta mesa'})).toBeDisabled();
 await page.getByLabel('Arquivo fatiado',{exact:true}).setInputFiles({name:'modelo.obj',mimeType:'text/plain',buffer:Buffer.from('v 0 0 0')});await expect(page.getByRole('alert')).toContainText('Use 3MF fatiado ou G-code');
});
test('outro ramo mantém catálogo existente sem importação MakerWorld',async({page})=>{await mockBackend(page,{auth:true,enabled:true});await page.goto('/admin/produtos');await expect(page.getByRole('button',{name:'Trazer do MakerWorld',exact:true})).toHaveCount(0);await expect(page.getByText(snapshot.products[0].name,{exact:true}).filter({visible:true})).toBeVisible();});
test('importar previsão no orçamento não aplica custo sem revisão do lojista',async({page})=>{
 await setup(page);const writes:any[]=[];
 await page.route('**/rpc/food_printing3d_command_v1',r=>{writes.push(r.request().postDataJSON());return r.fulfill({json:{id:'quote-test'}});});
 await page.goto('/admin/impressao-3d/orcamentos');await page.getByRole('button',{name:'Novo orçamento',exact:true}).click();
 await page.getByLabel('Arquivo fatiado',{exact:true}).setInputFiles({name:'previsao.gcode',mimeType:'text/plain',buffer:Buffer.from('; model printing time: 1h\n; total filament weight [g] : 20')});await page.getByRole('button',{name:'Preencher previsão com esta mesa'}).click();
 await page.getByLabel('Cliente ou empresa').fill('Cliente fictício');await page.getByLabel('WhatsApp',{exact:true}).fill('11999999999');await page.getByLabel('Tamanho / dimensões').fill('5 cm');await page.getByLabel('Material',{exact:true}).fill('PLA');await page.getByLabel('Cor',{exact:true}).fill('Azul');await page.getByLabel('Prazo',{exact:true}).fill('2027-01-10T10:00');
 await page.getByRole('form',{name:'Orçamento personalizado'}).getByLabel('Preço final por unidade (R$)',{exact:true}).fill('20');await page.getByRole('button',{name:'Salvar orçamento',exact:true}).click();
 await expect.poll(()=>writes.length).toBe(1);expect(writes[0].p_data.quote).toBeUndefined();expect(writes[0].p_data.final_cents).toBe(2000);
});

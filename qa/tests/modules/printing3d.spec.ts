import { test, expect, type Page } from '@playwright/test';
import { mockBackend, STORE, product as catalogProduct, settings as moduleSettings } from './fixtures';

function binaryCube(){
 const points=[[-10,-10,0],[10,-10,0],[10,10,0],[-10,10,0],[-10,-10,20],[10,-10,20],[10,10,20],[-10,10,20]];
 const faces=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
 const b=Buffer.alloc(84+faces.length*50);b.writeUInt32LE(faces.length,80);let offset=84;
 for(const face of faces){offset+=12;for(const index of face)for(const coordinate of points[index]){b.writeFloatLE(coordinate,offset);offset+=4;}offset+=2;}return b;
}
test('fatiador experimental calcula STL e só aplica após revisão',async({page})=>{
 test.setTimeout(90000);const {writes}=await setup(page);
 await page.route('**/rest/v1/food_module_settings?**',route=>route.fulfill({json:[{...moduleSettings,custom_enabled:true,print_cost_defaults:null}]}));
 await page.reload();await page.getByRole('button',{name:'Preparar arquivo e materiais',exact:true}).click();
 await page.getByText('Estimar STL sem sair do sistema (teste)',{exact:true}).click();
 const tool=page.getByRole('region',{name:'Fatiamento experimental'});
 await tool.getByLabel('Arquivo STL binário').setInputFiles({name:'cubo.stl',mimeType:'application/octet-stream',buffer:binaryCube()});
 await tool.getByRole('button',{name:'Calcular previsão',exact:true}).click();
 await expect(tool.getByText(/Previsão experimental:/)).toBeVisible({timeout:60000});
 await expect(tool.getByText(/não são usados para cobrar automaticamente/)).toBeVisible();
 expect(writes).toHaveLength(0);
 await tool.getByRole('button',{name:'Usar previsão para revisão'}).click();
 await expect(page.getByText(/Fonte: cubo.stl/)).toBeVisible();
 expect(writes).toHaveLength(0);
});

test('prévia STL local não grava orçamento, pagamento ou consumo',async({page})=>{
 await page.setViewportSize({width:390,height:850});const {writes}=await setup(page);
 await page.route('**/rest/v1/food_module_settings?**',route=>route.fulfill({json:[{...moduleSettings,custom_enabled:true,print_cost_defaults:null}]}));
 await page.reload();
 await page.getByRole('button',{name:'Preparar arquivo e materiais',exact:true}).click();
 await page.getByText('Conferir a forma de um modelo STL ou 3MF',{exact:true}).click();
 const preview=page.getByRole('region',{name:'Prévia local do modelo STL'});
 const stl='solid sample\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid sample';
 await preview.getByLabel('Modelo STL ou 3MF para visualizar').setInputFiles({name:'teste.stl',mimeType:'application/octet-stream',buffer:Buffer.from(stl)});
 await expect(preview.getByText('teste.stl',{exact:true})).toBeVisible();
 await expect(preview.getByLabel('Dimensões do modelo')).toContainText('10 × 10 × 0 mm');
 await expect(preview.getByText(/Esta prévia não calcula gramas/)).toBeVisible();
 expect(writes).toHaveLength(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await preview.getByRole('button',{name:'Remover modelo da prévia'}).click();
 await expect(preview.getByLabel('Dimensões do modelo')).toHaveCount(0);
 await preview.getByLabel('Modelo STL ou 3MF para visualizar').setInputFiles({name:'invalido.stl',mimeType:'application/octet-stream',buffer:Buffer.from('invalid')});
 await expect(preview.getByRole('alert')).toContainText('STL inválido');
 expect(writes).toHaveLength(0);
});

const material='d0000000-0000-4000-8000-000000000001',second='d0000000-0000-4000-8000-000000000002';
const id='e0000000-0000-4000-8000-000000000001';
const plan={hours:1,time_basis:'piece',materials:[{inventory_item_id:material,quantity:20,unit:'g',basis:'piece'}]};
async function setup(page:Page,segment='printing3d',section='production') {
  await mockBackend(page,{auth:true,enabled:true});
  const writes:any[]=[];
  const jobs:any[]=[{id,description:'Chaveiros em PLA',quantity:3,plan,status:'waiting',revision:0,agreed_total_cents:7500,quote_snapshot:{base_cents:1200},order_id:null}];
  const records:any[]=[];const purchases:any[]=[];
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:segment},legacy:false,modules:[{code:'custom',effective:true}]}}));
  await page.route('**/rest/v1/food_inventory_items?**',r=>r.fulfill({json:[{id:material,store_id:STORE,name:'PLA azul',item_type:'other',unit:'kg',current_quantity:.5,average_unit_cost:50,reorder_point:.1,active:true},{id:second,store_id:STORE,name:'PLA branco',item_type:'other',unit:'g',current_quantity:30,average_unit_cost:.05,reorder_point:50,active:true}]}));
  await page.route('**/rest/v1/food_print_jobs?**',r=>r.fulfill({json:jobs}));
  await page.route('**/rpc/food_print_capacity_v2',r=>r.fulfill({json:{day:r.request().postDataJSON().p_day,hours:null,used_hours:0,slots:[],printers:[]}}));
  await page.route('**/rest/v1/food_print_records?**',r=>r.fulfill({json:records}));
  await page.route('**/rest/v1/food_inventory_purchases?**',r=>r.fulfill({json:purchases}));
  await page.route('**/rest/v1/food_inventory_purchase_items?**',r=>r.fulfill({json:[]}));
  await page.route('**/rpc/food_printing3d_command_v1',async r=>{
    const body=r.request().postDataJSON();writes.push(body);const d=body.p_data;
    if(body.p_action==='finish'||body.p_action==='correct') {const j=jobs.find(j=>j.id===d.id);Object.assign(j,{status:d.outcome,revision:j.revision+1});records.unshift({...d,job_id:d.id,id:`r${records.length}`,revision:j.revision,kind:body.p_action==='correct'?'correction':'finish',created_at:new Date().toISOString()});}
    if(body.p_action==='retry')jobs.push({...jobs[0],id:'retry',status:'waiting',revision:0,retry_of:jobs[0].id});
    await r.fulfill({json:{id:d.id||'created'}});
  });
  await page.goto(segment==='printing3d'?section==='production'?'/admin/impressao-3d/producao':section==='materials'?'/admin/estoque':section==='costs'?'/admin/impressao-3d/custos':'/admin/impressao-3d/orcamentos':'/admin/modulos?tab=custom');
  return {writes,jobs};
}

for(const width of [320,390,768,1366]) test(`produção e consumo responsivos em ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const {writes}=await setup(page);
  await expect(page.getByRole('heading',{name:'Produção 3D',exact:true})).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByRole('button',{name:'Registrar resultado e consumo'}).click();
  const form=page.getByRole('form',{name:'Confirmar consumo'});
  await expect(form.getByLabel('Consumo total',{exact:true})).toHaveValue('60');
  await expect(form.getByText('Saldo atual estimado: 0,5 kg · após este lançamento: 0,44 kg')).toBeVisible();
  await form.getByLabel('Consumo total',{exact:true}).fill('55');
  await expect(form.getByLabel('Origem do consumo')).toHaveValue('measured_manual');
  await form.getByRole('combobox',{name:'Resultado',exact:true}).selectOption('interrupted');
  await form.getByLabel('Peças produzidas').fill('1');
  await form.getByRole('button',{name:'Adicionar material utilizado'}).click();
  await form.getByLabel('Material utilizado').nth(1).selectOption(second);
  await form.getByLabel('Consumo total',{exact:true}).nth(1).fill('10');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  await page.screenshot({path:`test-results/print3d-${width}.png`,fullPage:true});
  await form.getByRole('button',{name:'Confirmar consumo',exact:true}).click();
  await expect(form).toHaveCount(0);
  expect(writes.filter(w=>w.p_action==='finish')).toHaveLength(1);
  expect(writes[0].p_data).toMatchObject({pieces:1,outcome:'interrupted',materials:[{quantity:55,origin:'measured_manual'},{quantity:10,origin:'measured_manual'}]});
  await page.getByLabel('Mostrar trabalhos').selectOption('all');
  await page.getByRole('button',{name:'Corrigir consumo'}).click();
  await form.getByLabel('Motivo da correção (obrigatório)').fill('Pesagem conferida');
  await form.getByLabel('Consumo total',{exact:true}).first().fill('50');
  await form.getByRole('button',{name:'Confirmar correção'}).click();
  await expect(form).toHaveCount(0);
  expect(writes.filter(w=>w.p_action==='correct')).toHaveLength(1);
  await page.getByRole('button',{name:'Conferir consumo e histórico'}).click();
  await expect(page.getByRole('region',{name:'Histórico de consumo'})).toContainText('Pesagem conferida');
  await expect(page.getByRole('region',{name:'Histórico de consumo'})).toContainText('Registro inicial');
  expect(errors).toEqual([]);
});

test('orçamento e calculadora aproveitam previsão por peça',async({page})=>{
  const {writes}=await setup(page,'printing3d','quotes');
  await page.getByRole('button',{name:'Novo orçamento',exact:true}).click();
  await page.getByRole('spinbutton',{name:/^Quantidade de peças Alterar a quantidade/}).fill('4');
  await page.getByRole('button',{name:'2. Calcular preço',exact:true}).click();
  await page.getByLabel('Filamento (g)',{exact:true}).fill('20');
  await page.getByLabel('Tempo de máquina (h)',{exact:true}).fill('2');
  await page.getByLabel('Custo do filamento por grama (R$)',{exact:true}).fill('0.12');
  await page.getByLabel('Conferi peso, tempo, fontes e todos os custos desta estimativa.').check();
  await page.getByRole('button',{name:'Usar no orçamento'}).click();
  await page.getByRole('button',{name:'1. Cliente e peça',exact:true}).click();
  await page.getByLabel('Cliente ou empresa').fill('Cliente fictício');
  await page.getByLabel('WhatsApp',{exact:true}).fill('11999999999');
  await page.getByLabel('Tamanho / dimensões').fill('5cm');await page.getByLabel('Material',{exact:true}).fill('PLA');await page.getByLabel('Cor',{exact:true}).fill('Azul');
  await page.getByRole('button',{name:'3. Preparar produção',exact:true}).click();
  await page.getByRole('combobox',{name:'Material 1',exact:true}).selectOption(material);
  await expect(page.getByText('Total previsto: 80 g para 4 peças')).toBeVisible();
  await page.getByRole('button',{name:'4. Conferir e salvar',exact:true}).click();
  await page.getByLabel('Prazo de entrega').fill('2027-01-10T10:00');
  await page.getByRole('combobox',{name:'Situação',exact:true}).selectOption('approved');
  await page.getByRole('button',{name:'Salvar orçamento',exact:true}).click();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0].p_action).toBe('quote_save');
  expect(writes[0].p_data).toMatchObject({quantity:4,status:'approved',print_plan:{hours:2,time_basis:'piece',materials:[{quantity:20,basis:'piece',inventory_item_id:material}]}});
});

test('reenvio após erro de rede conserva chave e bloqueia requisições simultâneas',async({page})=>{
  const {writes}=await setup(page);let calls:any[]=[];
  await page.route('**/rpc/food_printing3d_command_v1',async r=>{calls.push(r.request().postDataJSON());await r.fulfill({status:503,json:{message:'Falha temporária'}});});
  await page.getByRole('button',{name:'Registrar resultado e consumo'}).click();
  const button=page.getByRole('button',{name:'Confirmar consumo',exact:true});
  await button.click();await expect(page.getByRole('alert')).toContainText('Falha temporária');
  await button.click();await expect.poll(()=>calls.length).toBe(2);
  expect(calls[0].p_key).toBe(calls[1].p_key);expect(writes).toHaveLength(0);
});

test('ramo de alimentação mantém personalizados sem produção 3D',async({page})=>{
  const {writes}=await setup(page,'food');
  await expect(page.getByRole('heading',{name:'Orçamentos e personalizados'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Produção 3D',exact:true})).toHaveCount(0);expect(writes).toHaveLength(0);
});


test('reutilização copia parâmetros sem contatos, prazo ou observações do cliente',async({page})=>{
 await mockBackend(page,{auth:true,enabled:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'printing3d'},legacy:false,modules:[{code:'custom',effective:true}]}}));
 await page.route('**/rest/v1/food_custom_requests?**',r=>r.fulfill({json:[{id,customer_name:'Contato anterior',customer_phone:'11988887777',quantity:4,size:'5cm',material:'PLA',color:'Azul',due_at:'2027-01-01T12:00:00Z',notes:'Dados particulares',status:'quote',quote:null,final_cents:2000,print_plan:plan}]}));
 await page.goto('/admin/modulos?tab=custom');
 await page.getByRole('button',{name:'Reutilizar parâmetros'}).click();
 const form=page.getByRole('form',{name:'Orçamento personalizado'});
 await expect(form.getByLabel('Cliente ou empresa')).toHaveValue('');
 await expect(form.getByLabel('WhatsApp',{exact:true})).toHaveValue('');
 await expect(form.getByRole('spinbutton',{name:/^Quantidade de peças Alterar a quantidade/})).toHaveValue('4');
 await expect(form.getByLabel('Material',{exact:true})).toHaveValue('PLA');
 await page.getByRole('button',{name:'4. Conferir e salvar',exact:true}).click();
 await expect(form.getByLabel('Observações (opcional)')).toHaveValue('');
 await expect(form.getByLabel('Prazo de entrega')).toHaveValue('');
});

test('compras planejadas exigem confirmação de recebimento separada',async({page})=>{
 const {writes}=await setup(page,'printing3d','materials');
 await page.getByRole('button',{name:'Compras e recebimentos',exact:true}).click();
 await page.getByText('Planejar compra de materiais',{exact:true}).click();
 const section=page.getByRole('region',{name:'Compra de materiais'});
 await section.getByRole('combobox',{name:'Insumo da compra'}).selectOption(material);
 await section.getByLabel('Quantidade na unidade do insumo').fill('1');
 await section.getByLabel('Custo por unidade do insumo (R$)').fill('50');
 await section.getByRole('button',{name:'Salvar compra sem entrada no estoque'}).click();
 await expect.poll(()=>writes.length).toBe(1);
 expect(writes[0]).toMatchObject({p_action:'purchase_plan',p_data:{stage:'planned',items:[{inventory_item_id:material,quantity:1,unit:'kg',unit_cost:50}]}});
});

test('resposta inválida de capacidade não derruba nem altera a fila',async({page})=>{
 const {writes}=await setup(page);
 await page.route('**/rpc/food_print_capacity_v2',r=>r.fulfill({json:[]}));
 await page.reload();
 await page.getByText('Conferir capacidade e planejar o dia',{exact:true}).click();
 await expect(page.getByText('Não foi possível consultar a capacidade deste dia. Tente novamente.',{exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Produção 3D',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Registrar resultado e consumo'})).toBeVisible();
 expect(writes).toHaveLength(0);
});

test('leitor reaproveitado localiza filamento sem registrar consumo',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 const {writes}=await setup(page,'printing3d','materials');
 await page.getByRole('button',{name:'Ler código'}).click();
 const reader=page.getByRole('region',{name:'Leitor de código'});
 await reader.getByLabel('Código',{exact:true}).fill(second);
 await reader.getByRole('button',{name:'Buscar código'}).click();
 await expect(page.locator('.p3-material-card')).toHaveCount(1);
 await expect(page.locator('.p3-material-card')).toContainText('PLA branco');
 expect(writes).toHaveLength(0);
});

test('fila encontra trabalhos e filtra pendências sem alterar estoque',async({page})=>{
  const {writes,jobs}=await setup(page);
  jobs.push({id:'outro-trabalho',description:'Suporte personalizado',quantity:4,plan:{hours:2,time_basis:'batch',materials:[]},status:'waiting',revision:0,agreed_total_cents:null,quote_snapshot:null,order_id:null});
  await page.getByRole('button',{name:'Atualizar',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Suporte personalizado',exact:true})).toBeVisible();
  await page.getByLabel('Buscar trabalho').fill('suporte');
  await expect(page.getByRole('heading',{name:'Suporte personalizado',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Chaveiros em PLA',exact:true})).toHaveCount(0);
  await page.getByLabel('Buscar trabalho').fill('inexistente');
  await expect(page.getByText('Nenhum trabalho encontrado com esses filtros.')).toBeVisible();
  await page.getByLabel('Buscar trabalho').clear();
  await page.getByLabel('Mostrar trabalhos').selectOption('pending');
  await expect(page.getByRole('heading',{name:'Suporte personalizado',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Chaveiros em PLA',exact:true})).toHaveCount(0);
  expect(writes).toHaveLength(0);
});


test('menu principal e destinos reais apresentam a oficina de impressão 3D',async({page})=>{
 await setup(page);
 const navigation=page.getByRole('navigation',{name:'Navegação do negócio'});
 const menu=page.getByRole('button',{name:'Abrir menu',exact:true});
 if(await menu.isVisible())await menu.click();
 await navigation.getByRole('link',{name:'Mesa de trabalho',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Sua oficina, pronta para o dia',exact:true})).toBeVisible();
 if(await menu.isVisible())await menu.click();
 await navigation.getByRole('button',{name:'Vendas',exact:true}).click();
 await navigation.getByRole('link',{name:'Catálogo de peças',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Uma vitrine organizada para vender',exact:true})).toBeVisible();
});



async function openCalcSetting(page:Page, label:string){
  const row=page.locator('.p3-setting-row').filter({has:page.getByText(label,{exact:true})});
  if(await row.getAttribute('aria-expanded')!=='true')await row.click();
}

test('calculadora 3D atualiza totais do lote sem alterar preço unitário', async ({page}) => {
  await setup(page,'printing3d','costs');
  await page.getByLabel('Filamento (g)',{exact:true}).fill('20');
  await page.getByLabel('Tempo de máquina (h)',{exact:true}).fill('2');
  await openCalcSetting(page,'Filamento');
  await page.getByLabel('Custo do filamento por grama (R$)',{exact:true}).fill('0.12');
  const unitPrice=page.getByLabel(/Preço final por unidade/);
  await unitPrice.fill('20');
  const quantity=page.getByLabel(/Quantidade de peças do lote/);
  const batch=page.getByRole('region',{name:'Total do lote'});
  await quantity.fill('3');
  await page.getByText('Ver detalhes do cálculo',{exact:true}).click();
  await expect(batch).toContainText(/R\$\s*60,00/);
  await expect(batch).toContainText('60 g');
  await expect(unitPrice).toHaveValue('20');
  await quantity.fill('7');
  await expect(batch).toContainText(/R\$\s*140,00/);
  await expect(batch).toContainText('140 g');
  await quantity.fill('0');
  await expect(batch).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Conferir preço sugerido'})).toBeDisabled();
  await quantity.fill('1');
  await page.getByText('Ver detalhes do cálculo',{exact:true}).click();
  await expect(batch).toContainText(/R\$\s*20,00/);
});

test('custos por lote e ciclo recalculam a partir dos valores originais', async ({page}) => {
  await setup(page,'printing3d','costs');
  const grams=page.getByLabel('Filamento (g)',{exact:true});
  const hours=page.getByLabel('Tempo de máquina (h)',{exact:true});
  await grams.fill('100'); await hours.fill('3');
  await openCalcSetting(page,'Filamento');
  await page.getByLabel('Custo do filamento por grama (R$)',{exact:true}).fill('0.12');
  await page.getByLabel('Base de Filamento (g)',{exact:true}).selectOption('batch');
  await page.getByLabel('Base de Tempo de máquina (h)',{exact:true}).selectOption('cycle');
  const quantity=page.getByLabel(/Quantidade de peças do lote/);
  await quantity.fill('6');
  const cycles=page.getByLabel('Quantidade de ciclos de impressão',{exact:true});
  await cycles.fill('2');
  await page.getByText('Ver detalhes do cálculo',{exact:true}).click();
  const batch=page.getByRole('region',{name:'Total do lote'});
  await expect(batch).toContainText('100 g · 6h');
  const initial=await batch.innerText();
  await quantity.fill('9'); await cycles.fill('3'); await grams.fill('150');
  await expect(batch).toContainText('150 g · 9h');
  await grams.fill('100'); await quantity.fill('6'); await cycles.fill('2');
  await expect(batch).toHaveText(initial,{useInnerText:true});
});

test('catálogo reabre cálculo original e salva revisão do mesmo produto; arquivos ficam associados', async ({page}) => {
  const {product} = await import('./fixtures');
  await mockBackend(page,{auth:true,enabled:true});
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'printing3d'},legacy:false,modules:[{code:'custom',effective:true}]}}));
  const initial={id:'a0000000-0000-4000-8000-000000000011',inputs:{grams:100,hours:3,cents_per_gram:12,watts:200,energy_cents_kwh:100,machine_cents_hour:200,labor_cents:300,finishing_cents:100,packaging_cents:50,margin_bps:3000},basis:{grams:'batch',hours:'batch'},quantity:5,cycles:1,urgency_bps:0,base_cents:822,batch_cents:4110,suggested_cents:1175,price_cents:1000,previous_price_cents:1000,created_at:'2026-12-09T12:00:00Z'};
  let revisions:any[]=[initial];let files:any[]=[];
  const calls:any[]=[];
  await page.route('**/rest/v1/food_print_product_cost_revisions?**',r=>r.fulfill({json:revisions}));
  await page.route('**/rest/v1/food_print_product_files?**',r=>r.fulfill({json:files}));
  await page.route('**/rpc/food_print_product_cost_v1',r=>{
    const b=r.request().postDataJSON();calls.push(b);
    revisions=[{...initial,id:b.p_id,inputs:b.p_inputs,basis:b.p_basis,quantity:b.p_quantity,price_cents:b.p_price,previous_price_cents:b.p_expected},...revisions];
    return r.fulfill({json:{id:b.p_id,price_cents:b.p_price}});
  });
  await page.route('**/storage/v1/object/food-print-product-files/**',r=>r.fulfill({json:{Key:'test'}}));
  await page.route('**/rpc/food_print_product_file_v1',r=>{
    const b=r.request().postDataJSON();calls.push(b);
    files=[{id:b.p_id,filename:b.p_filename,object_path:b.p_path,size_bytes:b.p_size,created_at:'2026-12-09T12:00:00Z'}];
    return r.fulfill({json:{id:b.p_id}});
  });
  await page.goto('/admin/produtos');
  await page.getByRole('button',{name:'Projeto 3D e custos'}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('Adicionar arquivo 3D (até 50 MiB)').setInputFiles({name:'projeto.3mf',mimeType:'application/octet-stream',buffer:Buffer.from('arquivo de teste')});
  await dialog.getByRole('button',{name:'Salvar arquivo no produto'}).click();
  await expect(dialog.getByRole('button',{name:'Baixar arquivo original'})).toBeVisible();
  expect(calls[0].p_product).toBe(product.id);expect(calls[0].p_filename).toBe('projeto.3mf');
  await dialog.getByRole('button',{name:'Recalcular preço'}).click();
  await expect(dialog.getByLabel('Filamento (g)',{exact:true})).toHaveValue('100');
  await expect(dialog.getByLabel(/Quantidade de peças do lote/)).toHaveValue('5');
  await expect(dialog.getByLabel('Base de Filamento (g)',{exact:true})).toHaveValue('batch');
  await dialog.getByLabel(/Quantidade de peças do lote/).fill('10');
  await expect(dialog.getByRole('region',{name:'Total do lote'})).toContainText('100 g · 3h');
  await dialog.getByLabel('Preço final por unidade (R$)',{exact:true}).fill('15');
  await dialog.getByLabel('Conferi peso, tempo, fontes e todos os custos desta estimativa.').check();
  await dialog.getByRole('button',{name:'Salvar revisão e atualizar preço'}).click();
  await expect(dialog.getByText('Preço atualizado no mesmo produto e revisão registrada.')).toBeVisible();
  expect(calls[1]).toMatchObject({p_product:product.id,p_quantity:10,p_inputs:{grams:100,hours:3},p_basis:{grams:'batch',hours:'batch'},p_price:1500,p_expected:1000,p_apply:true});
});

test('produto gerado pela calculadora conserva arquivo original e parâmetros após criar catálogo', async ({page}) => {
  await setup(page,'printing3d','costs');
  const records:any[]=[];
  const created:any[]=[];
  const category = { id: '10000000-0000-4000-8000-000000000012', store_id: STORE, name: 'Peças de teste', slug: 'pecas-de-teste', active: true, sort_order: 10 };
  let categoryAttempts = 0;
  await page.route('**/rest/v1/food_categories?**', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: categoryAttempts > 1 ? [category] : [] });
    expect(route.request().postDataJSON()).toMatchObject({ store_id: STORE, name: category.name, slug: category.slug });
    if (++categoryAttempts === 1) return route.fulfill({ status: 503, json: { message: 'Categoria temporariamente indisponível' } });
    category.id = route.request().postDataJSON().id;
    return route.fulfill({ json: [category] });
  });
  await page.route('**/rest/v1/food_products?**', r=>{
    if(r.request().method()==='POST') created.push(r.request().postDataJSON());
    return r.fulfill({json:[catalogProduct,...created]});
  });
  await page.route('**/storage/v1/object/food-print-product-files/**',r=>r.fulfill({json:{Key:'project'}}));
  await page.route('**/rpc/food_print_product_file_v1',r=>{const b=r.request().postDataJSON();records.push(b);return r.fulfill({json:{id:b.p_id}});});
  await page.route('**/rpc/food_print_product_cost_v1',r=>{const b=r.request().postDataJSON();records.push(b);return r.fulfill({json:{id:b.p_id,price_cents:b.p_price}});});
  await page.getByText('Importar imagem ou projeto 3D',{exact:true}).click();
  await page.getByLabel('Selecionar arquivo',{exact:true}).setInputFiles({name:'mesa-original.gcode',mimeType:'text/plain',buffer:Buffer.from('; model printing time: 3h\n; total filament weight [g] : 100')});
  await page.getByLabel('Peças produzidas na mesa').fill('5');
  await page.getByRole('button',{name:'Preencher previsão com esta mesa'}).click();
  await openCalcSetting(page,'Filamento');
  await page.getByLabel('Custo do filamento por grama (R$)',{exact:true}).fill('0.12');
  await openCalcSetting(page,'Adicionais');
  await page.getByRole('checkbox',{name:/Incluir custos adicionais/}).check();
  await page.getByRole('checkbox',{name:'Incluir embalagem / acessórios',exact:true}).check();
  await page.getByLabel('Embalagem (R$)',{exact:true}).fill('0.50');
  await page.getByLabel('Conferi os dados e custos da peça').check();
  await page.getByRole('button',{name:'Conferir preço sugerido'}).click();
  await page.getByRole('link',{name:'Adicionar ao catálogo',exact:true}).click();
  await page.getByLabel('Nome do produto na vitrine').fill('Projeto arquivado');
  await page.getByLabel('Publicar imediatamente na vitrine').uncheck();
  await page.getByRole('button', { name: 'Nova categoria', exact: true }).press('Enter');
  const categoryName = page.getByLabel('Nome da nova categoria');
  await categoryName.fill(category.name);
  await categoryName.press('Enter');
  await expect(page.getByRole('group', { name: 'Nova categoria' }).getByRole('alert')).toBeVisible();
  await expect(categoryName).toHaveValue(category.name);
  await expect(page.getByLabel('Nome do produto na vitrine')).toHaveValue('Projeto arquivado');
  expect(created).toHaveLength(0);
  expect(records).toHaveLength(0);
  await categoryName.press('Enter');
  await expect(page.getByRole('combobox', { name: 'Categoria', exact: true }).locator('option:checked')).toHaveText(category.name);
  await expect(page.getByLabel('Publicar imediatamente na vitrine')).not.toBeChecked();
  await page.getByRole('button', { name: 'Nova categoria', exact: true }).click();
  await categoryName.fill(' PECAS DE TESTE ');
  await categoryName.press('Enter');
  await expect(page.getByRole('group', { name: 'Nova categoria' })).toHaveCount(0);
  expect(categoryAttempts).toBe(2);
  await page.getByRole('button',{name:'Gerar produto no catálogo'}).click();
  await expect.poll(()=>records.length).toBe(2);
  expect(records[0]).toMatchObject({p_filename:'mesa-original.gcode',p_store:STORE});
  expect(records[1]).toMatchObject({p_product:records[0].p_product,p_store:STORE,p_inputs:{grams:100,hours:3,packaging_cents:50,labor_cents:0,finishing_cents:0},p_basis:{grams:'batch',hours:'batch',packaging_cents:'batch'},p_quantity:5,p_apply:false});
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ category_id: category.id });
  await expect(page).toHaveURL(/\/admin\/produtos$/);
  // PR #388 intentionally separates the active and inactive catalog views.
  await expect(page.getByText('Projeto arquivado',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Inativas',exact:true}).click();
  await expect(page.getByText('Projeto arquivado',{exact:true})).toBeVisible();
});

test('calculadora 3D mostra resumo simples e abre os detalhes quando solicitados', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await setup(page,'printing3d','costs');
  await page.getByLabel('Filamento (g)',{exact:true}).fill('15');
  await page.getByLabel('Tempo de máquina (h)',{exact:true}).fill('0.833');
  await openCalcSetting(page,'Filamento');
  await page.getByLabel('Custo do filamento por grama (R$)',{exact:true}).fill('0.06');
  const summary=page.getByRole('region',{name:'Resumo visual do preço'});
  await expect(summary).toBeVisible();
  await expect(summary.getByText(/Venda do lote/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await expect(page.getByRole('region',{name:'Composição do preço por peça'})).toBeHidden();
  await expect(page.getByRole('region',{name:'Comparar tamanhos de lote'})).toBeHidden();
  await expect(page.getByRole('group',{name:'Forma de calcular o custo da impressora'})).toBeHidden();
  await page.getByText('Ver detalhes do cálculo',{exact:true}).click();
  const composition=page.getByRole('region',{name:'Composição do preço por peça'});
  await expect(composition.getByRole('heading',{name:'Máquina, energia e perdas',exact:true})).toBeVisible();
  await expect(composition.getByRole('heading',{name:'Trabalho, acabamento e embalagem',exact:true})).toBeVisible();
  const filament=composition.locator('article[data-cost-category="filament"]');
  await expect(filament).toContainText(/R\$\s*0,90/);
  const field=page.locator('.p3-calc-field-wrap[data-cost-category="filament"]').first();
  const ring=composition.locator('.p3-composition-ring');
  const color=await filament.evaluate(el=>getComputedStyle(el).borderInlineStartColor);
  expect(await ring.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain(color);
  expect(await field.evaluate(el=>getComputedStyle(el).borderInlineStartColor)).toBe(color);
  await page.getByLabel('Filamento (g)',{exact:true}).fill('30');
  await expect(filament).toContainText(/R\$\s*1,80/);
  await page.getByLabel('Preço final por unidade (R$)',{exact:true}).fill('1');
  const loss=composition.locator('article[data-cost-category="profit"]');
  await expect(loss.getByRole('heading',{name:'Prejuízo estimado'})).toBeVisible();
  await expect(loss).toHaveCSS('border-left-color','rgb(220, 38, 38)');
  await expect(page.getByRole('region',{name:'Resumo visual do preço'}).getByText('Prejuízo',{exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Comparar tamanhos de lote'})).toBeVisible();
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(ring).toHaveCSS('animation-name','none');
  await page.setViewportSize({width:320,height:844});
  expect(await composition.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.setViewportSize({width:1440,height:900});
  await expect(page.locator('.p3-dashboard-layout')).toHaveCSS('grid-template-columns',/^\d+(?:\.\d+)?px \d+(?:\.\d+)?px$/);
});


test('calculadora 3D usa filamento a R$ 60/kg, adicionais escolhidos e rateio da sacola', async ({page}) => {
  await setup(page,'printing3d','costs');
  await page.route('**/rest/v1/food_module_settings?**', r=>r.fulfill({json:[{
    ...moduleSettings,custom_enabled:true,print_cost_defaults:{
      grams:20,hours:2,cents_per_gram:6,watts:200,energy_cents_kwh:100,
      machine_cents_hour:200,labor_cents:500,finishing_cents:100,packaging_cents:250,
      margin_bps:3000,payment_fee_bps:500,
    },
  }]}));
  await page.reload();
  const grams=page.getByLabel('Filamento (g)',{exact:true});
  const hours=page.getByLabel('Tempo de máquina (h)',{exact:true});
  await expect(grams).toHaveValue('');
  await expect(hours).toHaveValue('');
  const importPanel=page.getByText('Importar imagem ou projeto 3D',{exact:true});
  expect(await importPanel.evaluate(el=>el.closest('.vw-collapse')!.compareDocumentPosition(document.querySelector('.p3-production-quantity')!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  await openCalcSetting(page,'Impressora');
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Bambu Lab A1',exact:true}).click();
  await grams.fill('7');
  await hours.fill('0.25');
  await openCalcSetting(page,'Margem');
  await page.getByLabel('Margem sobre venda (%)',{exact:true}).fill('0');
  const summary=page.getByRole('region',{name:'Resumo visual do preço'});
  const cost=summary.locator('dl').filter({hasText:'Custo por peça'});
  await expect(cost).toContainText(/R\$\s*0,59/);
  await expect(page.getByText(/R\$\s*0,42 de filamento por peça/)).toBeVisible();
  await openCalcSetting(page,'Adicionais');
  const extras=page.getByRole('checkbox',{name:/Incluir custos adicionais/});
  await extras.check();
  await expect(cost).toContainText(/R\$\s*0,59/);
  const quantity=page.getByLabel('Quantidade de peças do lote',{exact:true});
  await quantity.fill('10');
  const packaging=page.getByRole('checkbox',{name:'Incluir embalagem / acessórios',exact:true});
  await packaging.check();
  await expect(page.getByLabel('Base de Embalagem por unidade (R$)',{exact:true})).toHaveValue('batch');
  await page.getByLabel('Embalagem (R$)',{exact:true}).fill('0.50');
  await expect(cost).toContainText(/R\$\s*0,64/);
  await expect(page.getByText(/R\$\s*0,05 por peça/)).toBeVisible();
  await expect(page.getByRole('checkbox',{name:'Incluir mão de obra',exact:true})).not.toBeChecked();
  const reviewed=page.getByLabel('Conferi os dados e custos da peça');
  await reviewed.check();
  await extras.uncheck();
  await expect(reviewed).not.toBeChecked();
  await expect(cost).toContainText(/R\$\s*0,59/);
  await extras.check();
  await expect(page.getByLabel('Embalagem (R$)',{exact:true})).toHaveValue(/^0\.50?$/);
  await expect(cost).toContainText(/R\$\s*0,64/);
  await packaging.uncheck();
  await expect(cost).toContainText(/R\$\s*0,59/);
  await openCalcSetting(page,'Impressora');
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Anycubic Kobra X',exact:true}).click();
  await expect(page.getByRole('region',{name:'Editar impressora'})).toContainText(/R\$\s*0,85/);
  await page.getByText('Calcular reposição e manutenção',{exact:true}).click();
  await page.getByLabel('Manutenção prevista nesse período (R$)',{exact:true}).fill('500');
  await page.getByRole('button',{name:/Usar R\$.*0,83\/h de reserva da máquina/}).click();
  await expect(page.getByRole('region',{name:'Editar impressora'})).toContainText(/R\$\s*0,95/);
});

test('favoritos de impressão guardam o PETG, tarifa e impressora sem guardar medidas', async ({page}) => {
  await setup(page,'printing3d','costs');
  let favorites: Record<string,any> = {};
  let defaults: Record<string,number> = {cents_per_gram:6, watts:95, energy_cents_kwh:100, machine_cents_hour:58, margin_bps:3000};
  await page.route('**/rest/v1/food_module_settings?**', r=>r.fulfill({json:[{...moduleSettings,custom_enabled:true,print_cost_defaults:defaults,print_calculator_favorites:favorites}]}));
  await page.route('**/rest/v1/rpc/food_set_print_calculator_favorite_v1', r=>{
    const body=r.request().postDataJSON();
    expect(body.p_store).toBe(STORE);
    expect(body.p_costs).not.toHaveProperty('grams');
    expect(body.p_costs).not.toHaveProperty('hours');
    if(body.p_id){
      const {power_material,power_mode,...costs}=body.p_costs;
      favorites={...favorites,[body.p_kind]:body.p_id};defaults={...defaults,...costs};
      if(body.p_kind==='printer'&&power_material)favorites.printer_power={material:power_material,mode:power_mode,watts:costs.watts};
    } else {delete favorites[body.p_kind];if(body.p_kind==='printer')delete favorites.printer_power;}
    return r.fulfill({json:{favorites,costs:defaults}});
  });
  await page.reload();
  await openCalcSetting(page,'Impressora');
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Bambu Lab A1',exact:true}).click();
  await page.getByLabel('Depreciação e manutenção (R$/h)',{exact:true}).fill('1.06');
  await page.getByRole('button',{name:'Definir como padrão: Bambu Lab A1'}).click();
  await expect(page.getByRole('button',{name:'Remover favorito: Bambu Lab A1'})).toBeVisible();
  await openCalcSetting(page,'Filamento');
  await page.getByRole('group',{name:'Materiais disponíveis'}).getByRole('button',{name:'PETG',exact:true}).click();
  await openCalcSetting(page,'Filamento');
  await page.getByLabel('Custo do filamento por grama (R$)',{exact:true}).fill('0.06');
  await page.getByRole('button',{name:'Definir como padrão: PETG'}).click();
  await expect(page.getByRole('button',{name:'Remover favorito: PETG'})).toBeVisible();
  await openCalcSetting(page,'Energia');
  await page.getByText('Consultar tarifa por cidade',{exact:true}).click();
  await page.getByLabel('Município / UF',{exact:true}).fill('Linhares');
  await page.getByRole('combobox',{name:'Município da tarifa'}).selectOption({label:'Linhares - ES'});
  await page.getByRole('button',{name:'Usar tarifa de referência'}).click();
  await expect(page.getByLabel('Tarifa de energia (R$/kWh)',{exact:true})).toHaveValue('0.84371');
  await page.getByRole('button',{name:'Definir como padrão: tarifa de energia'}).click();
  await expect(page.getByRole('button',{name:'Remover favorito: tarifa de energia'})).toBeVisible();
  await page.reload();
  await expect(page.locator('.p3-setting-row').filter({hasText:'Impressora'})).toContainText('Bambu Lab A1');
  await expect(page.locator('.p3-setting-row').filter({hasText:'Filamento'})).toContainText('PETG');
  await expect(page.getByRole('button',{name:/Remover favorito:/})).toHaveCount(0);
  await openCalcSetting(page,'Impressora');
  await expect(page.getByLabel('Depreciação e manutenção (R$/h)',{exact:true})).toHaveValue('1.06');
  await expect(page.getByLabel('Potência média (W)',{exact:true})).toHaveValue('140');
  await page.getByLabel('Potência média (W)',{exact:true}).fill('165');
  await page.getByRole('button',{name:'Definir como padrão: Bambu Lab A1'}).click();
  await expect(page.getByRole('button',{name:'Remover favorito: Bambu Lab A1'})).toBeVisible();
  await page.reload();
  await openCalcSetting(page,'Impressora');
  await expect(page.getByLabel('Potência média (W)',{exact:true})).toHaveValue('165');
  await openCalcSetting(page,'Filamento');
  await expect(page.getByLabel('Custo do filamento por grama (R$)',{exact:true})).toHaveValue('0.06');
  await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('');
  await expect(page.getByLabel('Tempo de máquina (h)',{exact:true})).toHaveValue('');
  await openCalcSetting(page,'Adicionais');
  await expect(page.getByRole('checkbox',{name:/Incluir custos adicionais/})).not.toBeChecked();
});

test('mesmo cálculo abre catálogo ou card de orçamento compartilhável sem expor custos', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const {writes}=await setup(page,'printing3d','costs');
  await expect(page.getByRole('region',{name:'Prévia do orçamento para cliente'})).toHaveCount(0);
  await openCalcSetting(page,'Filamento');
  await page.getByRole('group',{name:'Materiais disponíveis'}).getByRole('button',{name:'PETG',exact:true}).click();
  await openCalcSetting(page,'Filamento');
  await page.getByLabel('Custo do filamento por grama (R$)',{exact:true}).fill('0.06');
  await page.getByLabel('Filamento (g)',{exact:true}).fill('7');
  await page.getByLabel('Tempo de máquina (h)',{exact:true}).fill('0.25');
  await page.getByLabel('Quantidade de peças do lote',{exact:true}).fill('10');
  await page.getByLabel('Preço final por unidade (R$)',{exact:true}).fill('2.50');
  await page.getByLabel('Conferi os dados e custos da peça').check();
  await page.getByRole('button',{name:'Conferir preço sugerido'}).click();
  await page.getByRole('link',{name:'Gerar orçamento',exact:true}).click();
  await page.getByLabel('Nome / identificação do projeto (opcional)').fill('Chaveiro personalizado');
  await page.getByText('Adicionar prazo ou observação (opcional)',{exact:true}).click();
  await page.getByLabel('Prazo ou observação',{exact:true}).fill('Retirada em até 3 dias');
  const card=page.getByRole('region',{name:'Prévia do orçamento para cliente'});
  await expect(card).toContainText('Chaveiro personalizado');
  await expect(card).toContainText('PETG');
  await expect(card).toContainText(/R\$\s*25,00/);
  const href=await card.getByRole('link',{name:'WhatsApp'}).getAttribute('href');
  const message=new URL(href!).searchParams.get('text')!;
  expect(message).toContain('Quantidade: 10 un.');
  expect(message).toMatch(/Valor unitário: R\$\s*2,50/);
  expect(message).toMatch(/Total: R\$\s*25,00/);
  expect(message).toContain('Retirada em até 3 dias');
  expect(message).not.toMatch(/lucro|custo|margem|depreciação/i);
  await page.getByRole('link',{name:'Adicionar ao catálogo',exact:true}).click();
  await expect(page.getByLabel('Nome do produto na vitrine')).toHaveValue('Chaveiro personalizado');
  expect(writes).toHaveLength(0);
  await page.getByRole('tab',{name:'Orçamento para cliente'}).click();
  await page.getByLabel('Filamento (g)',{exact:true}).fill('8');
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('painel compacto mantém resumo fixo durante edição e somente um card aberto', async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await setup(page,'printing3d','costs');
  const summary=page.getByRole('region',{name:'Resumo visual do preço'});
  await page.getByLabel('Filamento (g)',{exact:true}).fill('7');
  await page.getByLabel('Tempo de máquina (h)',{exact:true}).fill('0.25');
  await openCalcSetting(page,'Filamento');
  await page.getByRole('group',{name:'Materiais disponíveis'}).getByRole('button',{name:'PETG',exact:true}).click();
  await page.getByLabel('Custo do filamento por grama (R$)',{exact:true}).fill('0.06');
  await openCalcSetting(page,'Impressora');
  await expect(page.getByRole('region',{name:'Editar filamento'})).toHaveCount(0);
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Bambu Lab A1',exact:true}).click();
  await page.getByText('Calcular reposição e manutenção',{exact:true}).click();
  await page.getByLabel('Manutenção prevista nesse período (R$)',{exact:true}).scrollIntoViewIfNeeded();
  await expect(summary).toBeInViewport({ratio:0.95});
  const before=await summary.innerText();
  await page.getByLabel('Depreciação e manutenção (R$/h)',{exact:true}).fill('1.06');
  await expect(summary).not.toHaveText(before);
  await expect(summary).toBeInViewport({ratio:0.95});
  await openCalcSetting(page,'Adicionais');
  await page.getByRole('checkbox',{name:'Incluir embalagem / acessórios',exact:true}).check();
  await expect(page.getByLabel('Embalagem (R$)',{exact:true})).toBeVisible();
  await expect(page.getByLabel('Mão de obra (R$)',{exact:true})).toHaveCount(0);
  await page.getByRole('checkbox',{name:'Incluir acabamento',exact:true}).check();
  await expect(page.getByLabel('Embalagem (R$)',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Acabamento (R$)',{exact:true})).toBeVisible();
  await expect(summary).toBeInViewport({ratio:0.95});
  for(const width of [320,390,1366]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await openCalcSetting(page,'Impressora');
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Anycubic Kobra X',exact:true}).click();
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Bambu Lab A1',exact:true}).click();
  await expect(page.getByLabel('Depreciação e manutenção (R$/h)',{exact:true})).toHaveValue('1.06');
  await expect(summary).toBeInViewport({ratio:0.95});
});

test('potência acompanha modelo e material, preserva medição do par e atalhos seguem scroll',async({page})=>{
  await page.setViewportSize({width:1366,height:844});
  await setup(page,'printing3d','costs');
  await openCalcSetting(page,'Impressora');
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Bambu Lab A1',exact:true}).click();
  await openCalcSetting(page,'Filamento');
  await page.getByRole('group',{name:'Materiais disponíveis'}).getByRole('button',{name:'PETG',exact:true}).click();
  await openCalcSetting(page,'Impressora');
  const watt=page.getByLabel('Potência média (W)',{exact:true});
  await expect(watt).toHaveValue('140');
  await expect(page.getByRole('region',{name:'Editar impressora'})).toContainText('Estimativa térmica');
  await watt.fill('165');
  await openCalcSetting(page,'Filamento');
  await page.getByRole('group',{name:'Materiais disponíveis'}).getByRole('button',{name:'PLA Padrão',exact:true}).click();
  await openCalcSetting(page,'Impressora');
  await expect(watt).toHaveValue('95');
  await openCalcSetting(page,'Filamento');
  await page.getByRole('group',{name:'Materiais disponíveis'}).getByRole('button',{name:'PETG',exact:true}).click();
  await openCalcSetting(page,'Impressora');
  await expect(watt).toHaveValue('165');
  await page.getByRole('button',{name:'Usar referência (140 W)'}).click();
  await expect(watt).toHaveValue('140');
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Bambu Lab A1 mini',exact:true}).click();
  await expect(watt).toHaveValue('75');
  await expect(page.getByRole('region',{name:'Editar impressora'})).toContainText('Referência do fabricante');
  await page.getByRole('group',{name:'Impressoras disponíveis'}).getByRole('button',{name:'Anycubic Kobra X',exact:true}).click();
  await expect(watt).toHaveValue('145');
  await page.getByLabel('Filamento (g)',{exact:true}).fill('20');
  await page.getByLabel('Tempo de máquina (h)',{exact:true}).fill('2');
  await page.getByText('Calcular reposição e manutenção',{exact:true}).click();
  await page.getByLabel('Manutenção prevista nesse período (R$)',{exact:true}).scrollIntoViewIfNeeded();
  await page.evaluate(()=>window.scrollBy(0,250));
  const dock=page.getByRole('group',{name:'Atalhos de configuração'});
  await expect(dock).toHaveClass(/p3-setting-list-docked/);
  await expect(dock).toBeInViewport({ratio:.95});
  await expect(page.getByRole('region',{name:'Resumo visual do preço'})).toBeInViewport({ratio:.95});
  await openCalcSetting(page,'Energia');
  await expect(page.getByLabel('Tarifa de energia (R$/kWh)',{exact:true})).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  await openCalcSetting(page,'Impressora');
  await page.getByText('Calcular reposição e manutenção',{exact:true}).click();
  await page.getByLabel('Manutenção prevista nesse período (R$)',{exact:true}).scrollIntoViewIfNeeded();
  await expect(dock).toHaveClass(/p3-setting-list-docked/);
  await expect(dock).toBeInViewport({ratio:.95});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});


test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

test.describe('imagem em relevo', () => {

  test('abre pela oficina, converte imagem e exporta STL e 3MF no celular', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 850 });
    const { writes } = await setup(page, 'printing3d', 'costs');
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.getByText('Importar imagem ou projeto 3D', { exact: true }).click();
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 120;
      canvas.height = 144;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#faf0de';
      context.fillRect(0, 0, 120, 144);
      context.fillStyle = '#666666';
      context.fillRect(26, 19, 75, 105);
      context.fillStyle = '#151515';
      context.fillRect(46, 37, 25, 65);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.getByLabel('Selecionar arquivo', { exact: true }).setInputFiles({
      name: 'retrato-teste.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
    });
    const dialog = page.getByRole('dialog', { name: 'Criar quadro em relevo' });
    await dialog.getByLabel('Cores do projeto 3MF').selectOption('sepia');
    await dialog.getByLabel('Relevo (mm)').fill('0.31');
    const generate = dialog.getByRole('button', { name: 'Gerar quadro 3D' });
    await expect(generate).toBeDisabled();
    await dialog.getByLabel('Relevo (mm)').fill('1.6');
    await generate.press('Enter');
    const result = dialog.getByRole('region', { name: 'Quadro gerado' });
    await expect(result).toContainText('Espessura máxima');
    for (const [format, label] of [['stl', 'Baixar STL'], ['3mf', 'Baixar 3MF com cores']]) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        result.getByRole('button', { name: label, exact: true }).click(),
      ]);
      expect(download.suggestedFilename().endsWith('.' + format)).toBe(true);
      expect(await download.failure()).toBeNull();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
    expect(writes).toEqual([]);
  });
});

test('desativar uma peça move o produto das listas ativas para Inativas', async ({page}) => {
  await mockBackend(page, {auth: true, enabled: true});
  await page.route('**/rpc/food_business_status', route => route.fulfill({
    json: {profile: {store_id: STORE, primary_segment: 'printing3d'}, legacy: false, modules: [{code: 'custom', effective: true}]},
  }));
  let product = {...catalogProduct};
  await page.route('**/rest/v1/food_products?**', route => {
    if (route.request().method() === 'PATCH') {
      product = {...product, ...route.request().postDataJSON()};
    }
    return route.fulfill({json: [product]});
  });

  await page.goto('/admin/produtos');
  const grid = page.locator('[data-tour="catalog-grid"]');
  const piece = grid.getByText(product.name, {exact: true});
  await expect(piece).toBeVisible();
  await grid.getByRole('button', {name: 'Preço, estoque e publicação'}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', {name: 'Publicar no catálogo'}).uncheck();
  await dialog.getByRole('button', {name: 'Salvar alteração'}).click();

  await expect(dialog).toHaveCount(0);
  await expect(piece).toHaveCount(0);
  await page.getByRole('button', {name: 'Peças prontas', exact: true}).click();
  await expect(piece).toHaveCount(0);
  await page.getByRole('button', {name: 'Inativas', exact: true}).click();
  await expect(piece).toBeVisible();
});

for (const scheduled of [false, true]) test(`pedido de impressão sem saldo ${scheduled ? 'aceita horário futuro no mesmo dia' : 'pode ficar com prazo a combinar em 320 px'}`, async ({page}) => {
  if (!scheduled) {
    await page.setViewportSize({width: 320, height: 740});
    await page.emulateMedia({reducedMotion: 'reduce'});
  }
  await page.clock.setFixedTime(new Date('2026-12-16T16:42:00Z'));
  await mockBackend(page, {auth: true, enabled: true});
  await page.route('**/rpc/food_business_status', route => route.fulfill({
    json: {profile: {store_id: STORE, primary_segment: 'printing3d'}, legacy: false, modules: [{code: 'custom', effective: true}]},
  }));
  const piece = {...catalogProduct, name: 'Mini Jesus', stock_quantity: 0, made_to_order: true};
  const groupId = 'd0000000-0000-4000-8000-000000000010';
  const choiceId = 'd0000000-0000-4000-8000-000000000011';
  await page.route('**/rest/v1/food_products?**', route => route.fulfill({json: [piece]}));
  await page.route('**/rest/v1/food_product_option_groups?**', route => route.fulfill({
    json: [{product_id: piece.id, store_id: STORE, option_group_id: groupId, sort_order: 1}],
  }));
  await page.route('**/rest/v1/food_option_groups?**', route => route.fulfill({
    json: [{id: groupId, store_id: STORE, name: 'Tamanho / escala', kind: 'choice', min_choices: 1, max_choices: 1, active: true, sort_order: 1}],
  }));
  await page.route('**/rest/v1/food_option_items?**', route => route.fulfill({
    json: [{id: choiceId, store_id: STORE, group_id: groupId, name: 'Mini', price_delta: 0, active: true, sort_order: 1}],
  }));
  let submitted: unknown;
  await page.route('**/rest/v1/food_stock_locations?**', route => route.fulfill({json: [{id, store_id: STORE, name: 'Principal', active: true, is_default: true}]}));
  await page.route('**/rest/v1/food_product_location_stock?**', route => route.fulfill({json: []}));
  await page.route('**/rpc/food_create_admin_order_v1', route => {
    submitted = route.request().postDataJSON().payload;
    return route.fulfill({json: [{order_id: id, order_number: 100, order_total: 50}]});
  });

  await page.goto('/admin/pedidos');
  await page.getByRole('button', {name: 'Registrar pedido', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: 'Registrar pedido de peças do catálogo'});
  await dialog.getByLabel('Nome do cliente').fill('Cliente de teste');
  await dialog.getByLabel('Peça 1').selectOption(piece.id);
  await dialog.getByLabel('Quantidade').fill('5');
  const submit = dialog.getByRole('button', {name: 'Salvar pedido a receber'});
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('Tamanho / escala');
  expect(submitted).toBeUndefined();

  await dialog.getByLabel('Tamanho / escala (obrigatório)').selectOption(choiceId);
  await expect(dialog.getByRole('status')).toContainText('faltam 5 un.');
  await expect(dialog.getByText('Total estimado')).toBeVisible();
  if (scheduled) {
    await dialog.getByLabel('Prazo combinado').fill('2026-12-16T12:00');
    await submit.click();
    await expect(dialog.getByRole('alert')).toContainText('horário futuro');
    expect(submitted).toBeUndefined();
    await dialog.getByLabel('Prazo combinado').fill('2026-12-16T18:00');
  } else {
    await expect(dialog.getByLabel('Prazo combinado')).toHaveValue('');
  }
  await submit.click();
  await expect(dialog).toHaveCount(0);
  const pix = page.getByRole('dialog', {name: 'Pix do pedido #100'});
  await expect(pix.getByRole('img', {name: /QR Code Pix de R\$\s*50,00/})).toBeVisible();
  await expect(pix.getByRole('button', {name: 'Copiar código Pix'})).toBeVisible();
  expect(submitted).toMatchObject({
    received: false,
    status: 'received',
    allow_backorder: true,
    scheduled_for: scheduled ? expect.any(String) : null,
    items: [{product_id: piece.id, quantity: 5, options: [{group_id: groupId, item_id: choiceId, quantity: 1}]}],
  });
});

for (const scenario of ['recover', 'unauthorized', 'empty', 'legacy'] as const) test(`impressão e custos trata sessão e consulta do produto: ${scenario}`, async ({page}, testInfo) => {
  await page.setViewportSize({width: scenario === 'recover' ? 320 : 1366, height: 900});
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockBackend(page, {auth: true, enabled: true});
  await page.route('**/rpc/food_business_status', route => route.fulfill({json: {
    profile: {store_id: STORE, primary_segment: 'printing3d'}, legacy: false, modules: [{code: 'custom', effective: true}],
  }}));
  const {store} = await import('./fixtures');
  await page.route('**/rest/v1/food_stores?**', route => route.fulfill({json: [{...store, visual_theme: {businessSegment: 'printing3d'}}]}));
  let reads = 0, refreshes = 0, modelReads = 0;
  const inputs = {grams: 120, hours: 3.5, cents_per_gram: 12, watts: 200, energy_cents_kwh: 100, machine_cents_hour: 200, labor_cents: 300, finishing_cents: 100, margin_bps: 3000};
  await page.route('**/auth/v1/token?grant_type=refresh_token', async route => {
    refreshes++;
    const session = await page.evaluate(() => JSON.parse(localStorage.getItem('foodservice.auth.v1')!));
    await route.fulfill({json: session});
  });
  await page.route('**/rest/v1/food_print_product_cost_revisions?**', route => {
    reads++;
    if (scenario === 'unauthorized' || (scenario === 'recover' && reads === 1))
      return route.fulfill({status: 401, json: {message: 'JWT expired', code: 'PGRST301'}});
    return route.fulfill({json: scenario === 'recover' ? [{inputs, basis: {}, quantity: 1, cycles: 1, urgency_bps: 0, created_at: '2026-12-22T12:00:00Z'}] : []});
  });
  await page.route('**/rest/v1/food_print_external_models?**', route => {
    const query = new URL(route.request().url()).searchParams;
    // The product form also lists licenses independently of the calculation fallback.
    if (!query.has('product_id')) return route.fulfill({json: []});
    modelReads++;
    expect(query.get('store_id')).toBe('eq.' + STORE);
    expect(query.get('product_id')).toBe('eq.' + catalogProduct.id);
    return route.fulfill({json: scenario === 'legacy' ? [{costs: inputs}] : []});
  });
  await page.goto('/admin/produtos/' + catalogProduct.id);
  const calculation = page.getByRole('region', {name: 'Dados de impressão e custos'});
  if (scenario === 'unauthorized') {
    await expect(calculation.getByRole('alert')).toContainText('Sua sessão expirou');
    await expect(calculation.getByRole('button', {name: 'Informar cálculo'})).toHaveCount(0);
    await expect(page.getByLabel('Nome do produto')).toHaveValue(catalogProduct.name);
    // StrictMode may mount the read effect twice in the development server.
    expect(reads).toBeGreaterThanOrEqual(2); expect(reads).toBeLessThanOrEqual(4);
    expect(refreshes).toBeGreaterThanOrEqual(1); expect(refreshes).toBeLessThanOrEqual(2);
    expect(modelReads).toBe(0);
  } else if (scenario === 'empty') {
    await expect(calculation).toContainText('Nenhum cálculo registrado');
    await expect(calculation.getByRole('button', {name: 'Informar cálculo'})).toBeVisible();
    expect(refreshes).toBe(0); expect(modelReads).toBe(1);
  } else {
    await expect(calculation.getByText('3h 30min', {exact: true})).toBeVisible();
    await expect(calculation.getByRole('alert')).toHaveCount(0);
    expect(refreshes).toBe(scenario === 'recover' ? 1 : 0);
    if (scenario === 'legacy') await expect(calculation).toContainText('Referência do modelo importado');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({path: testInfo.outputPath('printing-session.png'), fullPage: true});
});

for (const width of [320, 390, 768, 1366]) test(`ficha unificada recupera e altera cálculo sem mudar preço implicitamente (${width}px)`, async ({page}, testInfo) => {
  await page.setViewportSize({width, height: 900});
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockBackend(page, {auth: true, enabled: true});
  await page.route('**/rpc/food_business_status', route => route.fulfill({
    json: {profile: {store_id: STORE, primary_segment: 'printing3d'}, legacy: false, modules: [{code: 'custom', effective: true}]},
  }));
  const {store} = await import('./fixtures');
  await page.route('**/rest/v1/food_stores?**', route=>route.fulfill({json:[{...store,visual_theme:{businessSegment:'printing3d'}}]}));
  let piece = {...catalogProduct};
  await page.route('**/rest/v1/food_products?**', route => {
    if (route.request().method() === 'POST') piece = {...piece, ...route.request().postDataJSON()};
    return route.fulfill({json: [piece]});
  });
  let revision = {id:'a0000000-0000-4000-8000-000000000011',inputs:{grams:120,hours:3.5,cents_per_gram:12,watts:200,energy_cents_kwh:100,machine_cents_hour:200,labor_cents:300,finishing_cents:100,margin_bps:3000},basis:{grams:'batch',hours:'cycle'},quantity:6,cycles:2,urgency_bps:0,base_cents:800,batch_cents:4800,suggested_cents:1143,price_cents:Math.round(piece.price*100),previous_price_cents:Math.round(piece.price*100),created_at:'2026-12-09T12:00:00Z'};
  const calls:any[]=[];
  await page.route('**/rest/v1/food_print_product_cost_revisions?**',route=>{
    const url = new URL(route.request().url());
    expect(url.searchParams.get('store_id')).toBe('eq.'+STORE);
    expect(url.searchParams.get('product_id')).toBe('eq.'+piece.id);
    return route.fulfill({json:[revision]});
  });
  await page.route('**/rpc/food_print_product_cost_v1',route=>{
    const b=route.request().postDataJSON(); calls.push(b);
    revision={...revision,id:b.p_id,inputs:b.p_inputs,basis:b.p_basis,quantity:b.p_quantity,cycles:b.p_cycles,price_cents:b.p_price};
    return route.fulfill({json:{id:b.p_id,price_cents:b.p_price}});
  });
  await page.goto('/admin/produtos');
  await page.getByRole('button',{name:'Ver detalhes',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByText('3h 30min',{exact:true})).toBeVisible();
  await expect(dialog.getByText('por ciclo · lote: 7h 00min',{exact:true})).toBeVisible();
  await dialog.getByText('Todos os parâmetros do cálculo').click();
  await expect(dialog.getByText('Potência (W)',{exact:true})).toBeVisible();
  await dialog.getByRole('link',{name:'Editar produto'}).click();
  const calculation=page.getByRole('region',{name:'Dados de impressão e custos'});
  await expect(calculation.getByText('3h 30min',{exact:true})).toBeVisible();
  await expect(page.getByLabel('Nome do produto')).toHaveValue(piece.name);
  await calculation.getByRole('button',{name:'Editar cálculo'}).click();
  await expect(calculation.getByLabel('Tempo de impressão (h)',{exact:true})).toHaveValue('3.5');
  await expect(calculation.getByLabel('Base de Tempo de impressão (h)',{exact:true})).toHaveValue('cycle');
  await calculation.getByLabel('Tempo de impressão (h)',{exact:true}).fill('4');
  await page.getByLabel('Nome do produto').fill('Peça revisada');
  await expect(calculation.getByText('4h 00min',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('ficha-unificada.png'),fullPage:true});
  const oldPrice=piece.price;
  const saveBar=page.locator('.floating-save-bar');
  if(width<=820){
    const dock=page.getByRole('navigation',{name:'Acesso rápido da oficina'});
    await expect(dock).toBeVisible();
    await expect(saveBar).toBeVisible();
    const barBounds=await saveBar.boundingBox();
    const dockBounds=await dock.boundingBox();
    expect(barBounds!.y+barBounds!.height).toBeLessThanOrEqual(dockBounds!.y);
  }
  await page.getByRole('button',{name:'Salvar produto',exact:true}).click();
  await expect.poll(()=>calls.length).toBe(1);
  expect(calls[0]).toMatchObject({p_product:piece.id,p_store:STORE,p_inputs:{hours:4,grams:120},p_basis:{grams:'batch',hours:'cycle'},p_quantity:6,p_cycles:2,p_price:Math.round(oldPrice*100),p_expected:Math.round(oldPrice*100),p_apply:false});
  await expect(page.getByText('Peça revisada',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Ver detalhes',exact:true}).click();
  await expect(page.getByRole('dialog').getByText('4h 00min',{exact:true})).toBeVisible();
});

for(const width of [320,390,1366]) test(`fila alerta material repetido antes de iniciar em ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.emulateMedia({reducedMotion:'reduce'});
 const {writes,jobs}=await setup(page);
 jobs[0].plan={...plan,materials:[{...plan.materials[0],quantity:100},{...plan.materials[0],quantity:100}]};
 await page.getByRole('button',{name:'Atualizar',exact:true}).click();
 const card=page.locator('.p3-order-card').filter({hasText:'Chaveiros em PLA'});
 await expect(card).toContainText('PLA azul: faltam 0,1 kg');
 await page.getByLabel('Mostrar trabalhos').selectOption('pending');
 await expect(card).toBeVisible();
 await page.getByText('Conferir saldo para toda a fila',{exact:true}).click();
 await expect(page.getByRole('region',{name:'Materiais para a fila'})).toContainText('0,1 kg');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
 await page.screenshot({path:`test-results/print3d-material-${width}.png`,fullPage:true});
 expect(writes).toHaveLength(0);
});

test('capacidade antiga usa o código do PostgREST e mantém o dia sem misturar impressoras', async ({page}) => {
  await page.setViewportSize({width:390,height:850});
  await setup(page);
  const actions: string[] = [];
  let hours = 10;
  await page.route('**/rpc/food_print_capacity_v2', route => route.fulfill({status:404,json:{
    code:'PGRST202',details:'Searched for function public.food_print_capacity_v2',message:'Function not found',
  }}));
  await page.route('**/rpc/food_print_capacity_v1', route => {
    const body = route.request().postDataJSON();
    expect(body.p_store).toBe(STORE);
    expect(body).not.toHaveProperty('p_printer');
    actions.push(body.p_action);
    if (body.p_action === 'set_capacity') hours = body.p_hours;
    return route.fulfill({json:{day:body.p_day,hours,used_hours:2,slots:[]}});
  });
  await page.reload();
  await page.getByText('Conferir capacidade e planejar o dia',{exact:true}).click();
  await expect(page.getByText('8 h livres na oficina')).toBeVisible();
  await expect(page.getByLabel('Nome da impressora',{exact:true})).toHaveCount(0);
  await page.getByLabel('Horas de máquina disponíveis neste dia').fill('12');
  await page.getByRole('button',{name:'Salvar capacidade do dia'}).click();
  await expect(page.getByText('10 h livres na oficina')).toBeVisible();
  expect(actions.filter(action => action !== 'get')).toEqual(['set_capacity']);
  await page.reload();
  await page.getByText('Conferir capacidade e planejar o dia',{exact:true}).click();
  await expect(page.getByLabel('Horas de máquina disponíveis neste dia')).toHaveValue('12');
});

test('capacidade rejeita acesso negado, resposta de outro dia e impressora inválida sem gravar', async ({page}) => {
  await setup(page);
  let mode = 'ok';
  const unexpected: string[] = [];
  await page.route('**/rpc/food_print_capacity_v1', route => {
    unexpected.push('v1');
    return route.fulfill({json:{}});
  });
  await page.route('**/rpc/food_print_capacity_v2', route => {
    const {p_action, p_day} = route.request().postDataJSON();
    if (p_action !== 'get') unexpected.push(p_action);
    if (mode === 'denied') return route.fulfill({status:403,json:{code:'42501',details:'PGRST202'}});
    if (mode === 'offline') return route.abort('failed');
    return route.fulfill({json:{day:mode === 'stale' ? '2000-01-01' : p_day,
      hours:8,used_hours:2,slots:[],printers:mode === 'invalid' ? [null] : []}});
  });
  await page.reload();
  await page.getByText('Conferir capacidade e planejar o dia',{exact:true}).click();
  const hours = page.getByLabel('Horas de máquina disponíveis neste dia');
  await expect(hours).toHaveValue('8');
  mode = 'denied';
  await page.getByLabel('Dia da produção',{exact:true}).fill('2030-06-15');
  await expect(page.getByText(/Seu acesso não permite consultar/)).toBeVisible();
  const retry = page.getByRole('button',{name:'Tentar consultar novamente'});
  for (const next of ['offline','stale','invalid','ok']) {
    await expect(hours).toHaveCount(0);
    mode = next;
    const response = page.waitForEvent(next === 'offline' ? 'requestfailed' : 'requestfinished', r => r.url().endsWith('food_print_capacity_v2'));
    await retry.click();
    await response;
    if (next !== 'ok') await expect(retry).toBeVisible();
  }
  await expect(hours).toHaveValue('8');
  await expect(page.getByLabel('Nome da impressora',{exact:true})).toBeVisible();
  expect(unexpected).toEqual([]);
});

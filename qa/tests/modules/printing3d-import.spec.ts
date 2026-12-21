import { strToU8, zipSync } from 'three/examples/jsm/libs/fflate.module.js';
import {readFile} from 'node:fs/promises';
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
for (const width of [320, 1366]) test(`prévia e consumo por cor no 3MF em ${width}px`, async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/admin/impressao-3d/custos');
  await page.getByText('Importar imagem ou projeto 3D', { exact: true }).click();
  const picker = page.getByLabel('Selecionar arquivo', { exact: true });
  const model = '<model unit="millimeter"><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="10" z="0"/><vertex x="0" y="0" z="10"/></vertices><triangles><triangle v1="0" v2="2" v3="1" paint_color="4"/><triangle v1="0" v2="1" v3="3" paint_color="8"/><triangle v1="0" v2="3" v3="2" paint_color="0C"/><triangle v1="1" v2="2" v3="3" paint_color="1C"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>';
  const rel = '<Relationships><Relationship Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>';
  const originalPng = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 32; canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ['#C52C18', '#FFFFFF', '#000000', '#D5B6A4'].forEach((color, index) => {
      ctx.fillStyle = color;
      ctx.fillRect(index * 8, 0, 8, 32);
    });
    return canvas.toDataURL().split(',')[1];
  }), 'base64');
  if (process.env.VENDEWEB_COLOR_3MF_FIXTURE) {
    await picker.setInputFiles(process.env.VENDEWEB_COLOR_3MF_FIXTURE);
  } else {
    await picker.setInputFiles({ name: 'quatro-cores.3mf', mimeType: 'model/3mf', buffer: Buffer.from(zipSync({
      '3D/3dmodel.model': strToU8(model),
      '_rels/.rels': strToU8(rel),
      'Metadata/project_settings.config': strToU8(JSON.stringify({
        filament_colour: ['#C52C18', '#FFFFFF', '#000000', '#D5B6A4'],
        filament_type: ['PLA', 'PLA', 'PLA', 'PLA'],
      })),
      'Metadata/plate_1.png': originalPng,
    })) });
  }
  const preview = page.getByRole('region', { name: 'Visualizar e calcular projeto em STL' });
  await expect(preview.getByRole('img', { name: /Prévia original da mesa/ })).toBeVisible();
  await expect(preview.getByRole('img', { name: /Prévia original da mesa/ })).toHaveJSProperty('complete', true);
  await expect(preview.getByRole('listitem')).toHaveCount(4);
  await expect(preview.getByText('Peso est. / peça')).toHaveCount(0);
  await expect(page.getByLabel('Filamento (g)', { exact: true })).toHaveValue('');
  await page.getByLabel('Informar peso e custo por cor').check();
  for (const [index, weight] of [22, 46, 4, 10].entries()) {
    await page.getByLabel(`Peso do filamento ${index + 1} (g)`, { exact: true }).fill(String(weight));
    await page.getByLabel(`Preço do filamento ${index + 1} (R$/kg)`, { exact: true }).fill(index === 0 ? '80' : '60');
  }
  await expect(page.getByText('82 g', { exact: true })).toBeVisible();
  await expect(page.getByText(/R\$\s*5,36/, { exact: false }).filter({ hasNot: page.locator('strong') }).first()).toBeVisible();
  await page.getByLabel('Tempo total da mesa (h)', { exact: true }).fill('6.8');
  await page.getByRole('button', { name: 'Aplicar os totais da mesa' }).click();
  await expect(page.getByLabel('Filamento (g)', { exact: true })).toHaveValue('82');
  await expect(page.getByLabel('Tempo de máquina (h)', { exact: true })).toHaveValue('6.8');
  await page.getByText('Ver detalhes do cálculo', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Total do lote' })).toContainText(/82 g · 6h\s*48/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await preview.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `qa/test-results/3mf-quatro-cores-${width}.png` });
});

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
 await setup(page);await page.setViewportSize({width:390,height:900});await page.goto('/admin/impressao-3d/custos');await page.getByText('Importar imagem ou projeto 3D',{exact:true}).click();
 await page.getByLabel('Selecionar arquivo',{exact:true}).setInputFiles({name:'teste.gcode',mimeType:'text/plain',buffer:Buffer.from('; model printing time: 2h\n; total filament weight [g] : 40')});
 await page.getByLabel('Peças produzidas na mesa').fill('2');
 await page.getByRole('button',{name:'Preencher previsão com esta mesa'}).click();await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('40');await expect(page.getByLabel('Tempo de máquina (h)',{exact:true})).toHaveValue('2');
 const filament = page.locator('.p3-setting-row').filter({has:page.getByText('Filamento',{exact:true})});
 await filament.click();
 const spool = page.getByText('Calcular pelo rolo / estoque',{exact:true});
 await spool.click();await page.getByLabel('Preço pago no rolo (R$)').fill('90');await page.getByRole('button',{name:'Usar custo deste rolo'}).click();await expect(page.getByLabel('Custo do filamento por grama (R$)',{exact:true})).toHaveValue('0.09');
 const apply=page.getByRole('button',{name:'Conferir preço sugerido',exact:true});await expect(apply).toBeDisabled();await page.getByLabel('Conferi os dados e custos da peça').check();await expect(apply).toBeEnabled();
 await page.getByText('Ver detalhes do cálculo',{exact:true}).click();
 const batch=page.getByRole('region',{name:'Total do lote'});
 const initial=await batch.innerText();
 await page.getByLabel('Peças produzidas na mesa').fill('4');
 await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('40');
 await expect(page.getByLabel('Tempo de máquina (h)',{exact:true})).toHaveValue('2');
 await expect(batch).toContainText('40 g · 2h');
 await expect(apply).toBeDisabled();
 await page.getByLabel('Peças produzidas na mesa').fill('2');
 await expect(batch).toHaveText(initial,{useInnerText:true});
 await page.getByLabel('Preço final por unidade (R$)',{exact:true}).fill('1000000000000000');await expect(page.getByRole('alert')).toContainText('preço final entre');await expect(apply).toBeDisabled();await page.getByLabel('Preço final por unidade (R$)',{exact:true}).fill('');
 await page.getByText('Importar imagem ou projeto 3D',{exact:true}).click();await spool.click();await page.screenshot({path:'qa/test-results/preview-calculadora-390.png',fullPage:true});
});
test('arquivo sem tempo exige completar o dado; divergência de filamentos bloqueia aplicação',async({page})=>{
 await setup(page);await page.goto('/admin/impressao-3d/custos');await page.getByText('Importar imagem ou projeto 3D',{exact:true}).click();
 await page.getByLabel('Selecionar arquivo',{exact:true}).setInputFiles({name:'sem-tempo.gcode',mimeType:'text/plain',buffer:Buffer.from('; total filament weight [g] : 40')});await page.getByRole('button',{name:'Preencher previsão com esta mesa'}).click();
 await expect(page.getByText(/Dados insuficientes: Tempo de impressão/)).toBeVisible();await expect(page.getByRole('button',{name:'Conferir preço sugerido',exact:true})).toBeDisabled();
 await page.getByLabel('Selecionar arquivo',{exact:true}).setInputFiles({name:'cores.gcode',mimeType:'text/plain',buffer:Buffer.from('; model printing time: 1h\n; total filament weight [g] : 40\n; filament used [g] = 10, 10')});
 await expect(page.getByText(/O peso dos filamentos difere/)).toBeVisible();await expect(page.getByRole('button',{name:'Preencher previsão com esta mesa'})).toBeDisabled();
 await page.getByLabel('Selecionar arquivo',{exact:true}).setInputFiles({name:'modelo.obj',mimeType:'text/plain',buffer:Buffer.from('v 0 0 0')});await expect(page.getByRole('alert')).toContainText('Use STL, 3MF, G-code, PNG, JPG ou WebP');
});
test('outro ramo mantém catálogo existente sem importação MakerWorld',async({page})=>{await mockBackend(page,{auth:true,enabled:true});await page.goto('/admin/produtos');await expect(page.getByRole('button',{name:'Trazer do MakerWorld',exact:true})).toHaveCount(0);await expect(page.getByText(snapshot.products[0].name,{exact:true}).filter({visible:true})).toBeVisible();});
test('importar previsão no orçamento não aplica custo sem revisão do lojista',async({page})=>{
 await setup(page);const writes:any[]=[];
 await page.route('**/rpc/food_printing3d_command_v1',r=>{writes.push(r.request().postDataJSON());return r.fulfill({json:{id:'quote-test'}});});
 await page.goto('/admin/impressao-3d/orcamentos');await page.getByRole('button',{name:'Novo orçamento',exact:true}).click();
 await page.getByRole('button',{name:'2. Calcular preço',exact:true}).click();await page.getByText('Trazer dados do arquivo',{exact:true}).click();
 await page.getByLabel('Arquivo fatiado',{exact:true}).setInputFiles({name:'previsao.gcode',mimeType:'text/plain',buffer:Buffer.from('; model printing time: 1h\n; total filament weight [g] : 20')});await page.getByRole('button',{name:'Preencher previsão com esta mesa'}).click();
 await page.getByRole('button',{name:'1. Cliente e peça',exact:true}).click();
 await page.getByLabel('Cliente ou empresa').fill('Cliente fictício');await page.getByLabel('WhatsApp',{exact:true}).fill('11999999999');await page.getByLabel('Tamanho / dimensões').fill('5 cm');await page.getByLabel('Material',{exact:true}).fill('PLA');await page.getByLabel('Cor',{exact:true}).fill('Azul');await page.getByRole('button',{name:'4. Conferir e salvar',exact:true}).click();await page.getByLabel('Prazo de entrega').fill('2027-01-10T10:00');
 await page.getByRole('form',{name:'Orçamento personalizado'}).getByLabel('Preço final por unidade (R$)',{exact:false}).filter({visible:true}).fill('20');await page.getByRole('button',{name:'Salvar orçamento',exact:true}).click();
 await expect.poll(()=>writes.length).toBe(1);expect(writes[0].p_data.quote).toBeUndefined();expect(writes[0].p_data.final_cents).toBe(2000);
});

for(const width of [320,390,768,1366])test(`orçamento guiado valida campos, mantém dados e confere total em ${width}px`,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});const writes:any[]=[];
 await page.route('**/rpc/food_printing3d_command_v1',r=>{writes.push(r.request().postDataJSON());return r.fulfill({json:{id:'guided-quote'}});});
 await page.goto('/admin/impressao-3d/orcamentos');await page.getByRole('button',{name:'Novo orçamento',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByRole('button',{name:'Continuar',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('Cliente ou empresa');expect(writes).toHaveLength(0);
 await dialog.getByLabel('Cliente ou empresa').fill('Ana Teste');await dialog.getByLabel('WhatsApp',{exact:true}).fill('11999999999');await dialog.getByLabel('Descrição da peça / projeto (opcional)').fill('Chaveiros personalizados');
 await dialog.getByRole('spinbutton',{name:/^Quantidade de peças Alterar a quantidade/}).fill('3');await dialog.getByLabel('Tamanho / dimensões').fill('5 × 3 cm');await dialog.getByLabel('Material',{exact:true}).fill('PLA');await dialog.getByLabel('Cor',{exact:true}).fill('Azul');
 await dialog.getByRole('navigation',{name:'Etapas do orçamento'}).scrollIntoViewIfNeeded();await page.screenshot({path:`qa/test-results/orcamento-cliente-${width}.png`,fullPage:true});
 await dialog.getByRole('button',{name:'Continuar',exact:true}).click();await expect(dialog.getByRole('heading',{name:'Como deseja definir o preço?'})).toBeFocused();
 await dialog.getByLabel('Filamento (g)',{exact:true}).fill('-1'); // A calculadora opcional incompleta não bloqueia um preço manual.
 await dialog.getByRole('button',{name:'Continuar',exact:true}).click();await expect(dialog.getByText('Organize a previsão do lote',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'Continuar',exact:true}).click();await dialog.getByLabel('Preço final por unidade (R$)',{exact:false}).filter({visible:true}).fill('12.50');
 await expect(dialog.getByRole('complementary',{name:'Resumo do orçamento'})).toContainText('R$ 37,50');
 await dialog.getByRole('button',{name:'Salvar orçamento',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('Prazo de entrega');expect(writes).toHaveLength(0);
 await dialog.getByLabel('Prazo de entrega').fill('2027-01-10T10:00');
 await dialog.getByRole('button',{name:'Editar cliente e peça'}).click();await expect(dialog.getByLabel('Cliente ou empresa')).toHaveValue('Ana Teste');
 await dialog.getByRole('button',{name:'4. Conferir e salvar',exact:true}).click();
 await page.screenshot({path:`qa/test-results/orcamento-revisao-${width}.png`,fullPage:true});
 expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await dialog.getByRole('button',{name:'Salvar orçamento',exact:true}).click();await expect.poll(()=>writes.length).toBe(1);
 expect(writes[0]).toMatchObject({p_action:'quote_save',p_data:{customer_name:'Ana Teste',quantity:3,final_cents:1250,status:'quote',description:'Chaveiros personalizados'}});
});

test('orçamento sem preço e validação de campo em etapa oculta',async({page})=>{
 await setup(page);const writes:any[]=[];await page.route('**/rpc/food_printing3d_command_v1',r=>{writes.push(r.request().postDataJSON());return r.fulfill({json:{id:'draft'}});});
 await page.goto('/admin/impressao-3d/orcamentos');await page.getByRole('button',{name:'Novo orçamento',exact:true}).click();const dialog=page.getByRole('dialog');
 await dialog.getByRole('button',{name:'4. Conferir e salvar',exact:true}).click();await dialog.getByLabel('Prazo de entrega').fill('2027-01-10T10:00');await dialog.getByRole('button',{name:'Salvar orçamento',exact:true}).click();
 await expect(dialog.getByRole('heading',{name:'O que vamos imprimir?'})).toBeVisible();expect(writes).toHaveLength(0);
 await dialog.getByLabel('Cliente ou empresa').fill('Ana Teste');await dialog.getByLabel('WhatsApp',{exact:true}).fill('11999999999');await dialog.getByLabel('Tamanho / dimensões').fill('5 cm');await dialog.getByLabel('Material',{exact:true}).fill('PLA');await dialog.getByLabel('Cor',{exact:true}).fill('Azul');
 await dialog.getByRole('button',{name:'4. Conferir e salvar',exact:true}).click();await dialog.getByRole('button',{name:'Salvar orçamento',exact:true}).click();await expect.poll(()=>writes.length).toBe(1);expect(writes[0].p_data.final_cents).toBeNull();
});

test('a mesma entrada converte um PNG em quadro e importa o STL gerado', async ({ page }) => {
  await setup(page);
  await page.goto('/admin/impressao-3d/custos');
  await page.getByText('Importar imagem ou projeto 3D',{exact:true}).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = 'black';
    ctx.fillRect(8, 8, 24, 24);
    return canvas.toDataURL().split(',')[1];
  });
  await page.getByLabel('Selecionar arquivo',{exact:true}).setInputFiles({ name: 'retrato.png', mimeType: 'image/png', buffer: Buffer.from(png,'base64') });
  const dialog = page.getByRole('dialog',{name:'Criar quadro em relevo'});
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('button',{name:/miniatura/i})).toHaveCount(0);
  await dialog.getByLabel('Largura (mm)').fill('100');
  await dialog.getByLabel('Altura do quadro (mm)').fill('120');
  await dialog.getByRole('button',{name:'Gerar quadro 3D'}).click();
  const result = dialog.getByRole('region',{name:'Quadro gerado'});
  await expect(result).toContainText('100 × 120 mm');
  const download = page.waitForEvent('download');
  await result.getByRole('button',{name:'Baixar STL'}).click();
  const stl = await download;
  expect(stl.suggestedFilename()).toBe('quadro-retrato.stl');
  const colorDownload = page.waitForEvent('download');
  await result.getByRole('button',{name:'Baixar 3MF com cores'}).click();
  const colorProject = await colorDownload;
  expect(colorProject.suggestedFilename()).toBe('quadro-retrato.3mf');
  expect((await readFile((await colorProject.path())!)).subarray(0, 2).toString()).toBe('PK');
  await result.getByRole('button',{name:'Usar na calculadora'}).click();
  const estimator = page.getByRole('region',{name:'Visualizar e calcular projeto em STL'});
  await expect(estimator.getByText('quadro-retrato.stl',{exact:true})).toBeVisible();
  await page.getByLabel('Selecionar arquivo',{exact:true}).setInputFiles({
    name: 'quadro-reimportado.stl',
    mimeType: 'model/stl',
    buffer: await readFile((await stl.path())!),
  });
  await expect(estimator.getByText('quadro-reimportado.stl',{exact:true})).toBeVisible();
});

test('o tipo de 3MF é identificado pelo conteúdo do arquivo', async ({ page }) => {
  await setup(page);
  await page.goto('/admin/impressao-3d/custos');
  await page.getByText('Importar imagem ou projeto 3D',{exact:true}).click();
  const picker = page.getByLabel('Selecionar arquivo',{exact:true});
  const model = '<model unit="millimeter"><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="10" z="0"/><vertex x="0" y="0" z="10"/></vertices><triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="0" v2="3" v3="2"/><triangle v1="1" v2="2" v3="3"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>';
  await picker.setInputFiles({ name: 'forma.3mf', mimeType: 'model/3mf', buffer: Buffer.from(zipSync({ '3D/3dmodel.model': strToU8(model) })) });
  await expect(page.getByRole('region',{name:'Visualizar e calcular projeto em STL'})).toContainText('forma.3mf');
  const sliceInfo = '<config><plate><metadata key="index" value="1"/><metadata key="prediction" value="3600"/><metadata key="weight" value="21"/></plate></config>';
  await picker.setInputFiles({ name: 'mesa.3mf', mimeType: 'model/3mf', buffer: Buffer.from(zipSync({ 'Metadata/slice_info.config': strToU8(sliceInfo) })) });
  await expect(page.getByText('Fonte: mesa.3mf · estimativa do fatiador')).toBeVisible();
  await expect(page.getByRole('region',{name:'Visualizar e calcular projeto em STL'})).toHaveCount(0);
  await page.getByRole('button',{name:'Preencher previsão com esta mesa'}).click();
  await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('21');
});

test('3MF com slice_info vazio ou apenas cabeçalho abre modelo original para estimativa', async ({page}) => {
  await setup(page);
  await page.goto('/admin/impressao-3d/custos');
  await page.getByText('Importar imagem ou projeto 3D',{exact:true}).click();
  const picker = page.getByLabel('Selecionar arquivo',{exact:true});
  const model = '<model unit="millimeter"><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="10" z="0"/><vertex x="0" y="0" z="10"/></vertices><triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="0" v2="3" v3="2"/><triangle v1="1" v2="2" v3="3"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>';
  const rel = '<Relationships><Relationship Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>';
  for (const [index, metadata] of ['', '<?xml version="1.0"?><config><header><header_item key="version" value="1"/></header></config>', '<config><plate index="1"/></config>'].entries()) {
    const name = 'projeto-sem-fatiamento-' + index + '.3mf';
    await picker.setInputFiles({name, mimeType:'model/3mf',buffer:Buffer.from(zipSync({'3D/3dmodel.model':strToU8(model),'_rels/.rels':strToU8(rel),'Metadata/slice_info.config':strToU8(metadata)}))});
    await expect(page.getByText(/Este projeto não inclui peso e tempo do fatiador/)).toBeVisible();
    await expect(page.getByRole('region',{name:'Visualizar e calcular projeto em STL'})).toContainText(name);
    await expect(page.getByText('Não foi possível identificar as mesas fatiadas.',{exact:false})).toHaveCount(0);
  }
  await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('');
  await page.getByLabel('Peso total da mesa (g)',{exact:true}).fill('82');
  await page.getByLabel('Tempo total da mesa (h)',{exact:true}).fill('6.8');
  await page.getByRole('button',{name:'Aplicar os totais da mesa'}).click();
  await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('82');
  // Rejeita XML inseguro, em vez de o classificar como projeto sem fatiamento.
  await picker.setInputFiles({name:'metadados-invalidos.3mf',mimeType:'model/3mf',buffer:Buffer.from(zipSync({'3D/3dmodel.model':strToU8(model),'_rels/.rels':strToU8(rel),'Metadata/slice_info.config':strToU8('<!DOCTYPE config><config/>')}))});
  await expect(page.getByRole('alert').filter({hasText:'Metadados XML inválidos.'})).toBeVisible();
});

for (const width of [320, 1366]) test(`calibração da Kobra X e margem sobre a venda em ${width}px`, async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let favorite = { printer: 'kobra-x', printer_calibration: { filament_bps: 0, time_bps: 0 } };
  await page.route('**/rest/v1/food_module_settings?**', route => route.fulfill({ json: [{
    ...settings, custom_enabled: true, print_cost_defaults: defaults, print_calculator_favorites: favorite,
  }] }));
  await page.route('**/rpc/food_set_print_calculator_favorite_v1', route => {
    const body = route.request().postDataJSON();
    expect(body.p_store).toBe(STORE);
    expect(body.p_id).toBe('kobra-x');
    expect(body.p_costs.printer_calibration).toEqual({ time_bps: 2500, filament_bps: 800 });
    favorite = { ...favorite, printer_calibration: body.p_costs.printer_calibration };
    return route.fulfill({ json: { favorites: favorite, costs: defaults } });
  });
  const settingsButton = page.locator('.p3-setting-row').filter({ hasText: 'Anycubic Kobra X' });
  const loadPlate = async () => {
    await page.getByText('Importar imagem ou projeto 3D', { exact: true }).click();
    await page.getByLabel('Selecionar arquivo', { exact: true }).setInputFiles({
      name: 'teste.gcode', mimeType: 'text/plain',
      buffer: Buffer.from('; model printing time: 2h\n; total filament weight [g] : 100'),
    });
    await page.getByRole('button', { name: 'Preencher previsão com esta mesa' }).click();
  };
  await page.goto('/admin/impressao-3d/custos');
  await settingsButton.click();
  await page.getByText('Ajustes de tempo e filamento', { exact: true }).click();
  await page.getByLabel('Tempo extra (%)', { exact: true }).fill('25');
  await page.getByLabel('Filamento extra (%)', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Definir como padrão: Anycubic Kobra X' }).click();
  await expect(page.getByText('Padrão da loja salvo.')).toBeVisible();
  await page.reload();
  await loadPlate();
  await expect(page.getByLabel('Filamento (g)', { exact: true })).toHaveValue('100');
  await expect(page.getByLabel('Tempo de máquina (h)', { exact: true })).toHaveValue('2');
  await page.getByText('Ver detalhes do cálculo', { exact: true }).click();
  const batch = page.getByRole('region', { name: 'Total do lote' });
  await expect(batch).toContainText(/108 g · 2h\s*30/);
  const profitCard = page.locator('.p3-live-summary').first().getByText('Lucro estimado', { exact: true }).locator('../..');
  await expect(profitCard).toContainText(/30% da venda/);
  await settingsButton.click();
  await page.getByText(/^Ajustes de tempo e filamento/).click();
  await page.screenshot({ path: `qa/test-results/calibracao-kobra-x-${width}.png` });
  await page.getByLabel('Peso e tempo já medidos neste cálculo').check();
  await expect(batch).toContainText('100 g · 2h');
  await page.getByLabel('Peso e tempo já medidos neste cálculo').uncheck();
  await expect(batch).toContainText(/108 g · 2h\s*30/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

for (const width of [320,1366]) test(`planeja produção por demanda, estoque e horas em ${width}px`, async ({page}) => {
  await setup(page);
  await page.route('**/rest/v1/food_module_settings?**', route => route.fulfill({ json: [{
    ...settings, custom_enabled: true, print_cost_defaults: {
      ...defaults, cents_per_gram:4, watts:0, energy_cents_kwh:0, machine_cents_hour:0,
    },
  }] }));
  await page.setViewportSize({width,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/admin/impressao-3d/custos');
  await page.getByText('Comparar quantidades por mesa',{exact:true}).click();
  const comparison=page.getByRole('region',{name:'Comparar quantidades por mesa'});
  await comparison.getByLabel('Preço de venda para comparar (R$)').fill('5');
  await comparison.getByText('Informar outra mesa',{exact:true}).click();
  const add=async(quantity:number, grams:number, hours:number, minutes:number)=>{
    await comparison.getByLabel('Peças da mesa',{exact:true}).fill(String(quantity));
    await comparison.getByLabel('Peso total da previsão (g)').fill(String(grams));
    await comparison.getByLabel('Horas da previsão').fill(String(hours));
    await comparison.getByLabel('Minutos da previsão').fill(String(minutes));
    await comparison.getByRole('button',{name:'Adicionar mesa à comparação'}).click();
  };
  await add(1,87.5,1,0);
  await add(4,250,5,0);
  await add(6,275,7,0);
  await expect(comparison.getByText('Informe a demanda prevista para receber um plano de produção.')).toBeVisible();
  const target=comparison.getByLabel('Demanda prevista (peças)');
  await target.fill('8');
  await expect(comparison.getByText('Plano com maior lucro para esta demanda')).toBeVisible();
  await expect(comparison.getByText(/Receita prevista das peças novas R\$\s*40,00/)).toBeVisible();
  await expect(comparison.getByText(/Custo de produção por peça R\$\s*2,25/)).toBeVisible();
  await expect(comparison.getByText(/Custo total R\$\s*18,00 · Lucro estimado R\$\s*22,00/)).toBeVisible();
  await expect(comparison.getByText(/Alternativa mais rápida em 8h/)).toBeVisible();
  const time=comparison.getByLabel('Horas de máquina disponíveis');
  await time.fill('8.5');
  await expect(comparison.getByText(/Custo total R\$\s*28,00 · Lucro estimado R\$\s*12,00/)).toBeVisible();
  await time.fill('7');
  await expect(comparison.getByText('As mesas registradas não cobrem a demanda com esses limites.')).toBeVisible();
  await time.fill('');
  await target.fill('5');
  await comparison.getByLabel('Sobras que aceita produzir').fill('1');
  await expect(comparison.getByText(/1 sobra\(m\) sem receita/)).toBeVisible();
  await comparison.getByLabel('Estoque livre (peças)').fill('5');
  await expect(comparison.getByText('O estoque cobre toda a demanda.')).toBeVisible();
  await comparison.getByLabel('Estoque livre (peças)').fill('2');
  await target.fill('8');
  await expect(comparison.getByText(/6 peça\(s\) novas para a demanda/)).toBeVisible();
  await expect(comparison.getByText(/Receita prevista das peças novas R\$\s*30,00/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await comparison.getByRole('button', { name: 'Usar mesa de 6 peça(s) no cálculo' }).click();
  await expect(page.getByLabel('Filamento (g)',{exact:true})).toHaveValue('275');
  await expect(page.getByRole('button',{name:'Conferir preço sugerido'})).toBeDisabled();
  await comparison.getByText('Plano com maior lucro para esta demanda').scrollIntoViewIfNeeded();
  await page.screenshot({path:`qa/test-results/planejamento-de-producao-${width}.png`});
});

test('catálogo salva, reabre e recomenda mesas sem gravar preço', async ({page}) => {
  await setup(page);
  await page.route('**/rest/v1/food_print_product_files?**',route=>route.fulfill({json:[]}));
  await page.route('**/rest/v1/food_print_product_cost_revisions?**',route=>route.fulfill({json:[]}));
  let persisted: { revision:number; scenarios:unknown[] }[]=[];
  await page.route('**/rest/v1/food_print_product_batch_scenarios?**',route=>route.fulfill({json:persisted}));
  await page.route('**/rest/v1/rpc/food_save_print_batch_scenarios_v1',route=>{
    const body=route.request().postDataJSON();
    expect(body.p_store).toBe(STORE);
    expect(body.p_product).toBe(product.id);
    expect(body.p_expected).toBe(0);
    expect(body.p_scenarios.map((scenario:{quantity:number})=>scenario.quantity)).toEqual([1,12]);
    persisted=[{revision:1,scenarios:body.p_scenarios}];
    return route.fulfill({json:1});
  });
  const priceWrites: unknown[]=[];
  await page.route('**/rest/v1/rpc/food_print_product_cost_v1',route=>{
    priceWrites.push(route.request().postDataJSON());
    return route.fulfill({json:{}});
  });
  await page.goto('/admin/produtos');
  const open=page.getByRole('button',{name:'Projeto 3D e custos'});
  await open.click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Recalcular preço'}).click();
  await dialog.getByText('Comparar quantidades por mesa',{exact:true}).click();
  await dialog.getByText('Informar outra mesa',{exact:true}).click();
  for (const [quantity, grams, hours] of [[1,82,6],[12,114.48,9]]) {
    await dialog.getByLabel('Peças da mesa',{exact:true}).fill(String(quantity));
    await dialog.getByLabel('Peso total da previsão (g)').fill(String(grams));
    await dialog.getByLabel('Horas da previsão').fill(String(hours));
    await dialog.getByRole('button',{name:'Adicionar mesa à comparação'}).click();
  }
  await dialog.getByRole('button',{name:'Salvar comparação no produto'}).click();
  await expect(dialog.getByText(/Comparação de mesas salva/)).toBeVisible();
  await dialog.getByRole('button',{name:'Fechar painel',exact:true}).click();
  await open.click();
  await expect(dialog.getByText('Maior margem com a mesa toda vendida · 12 peças')).toBeVisible();
  expect(priceWrites).toHaveLength(0);
});

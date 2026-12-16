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

const pictureFile = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGNgYGD4DwIM////ZwAAOPwH+ZoO8D8AAAAASUVORK5CYII=', 'base64'),
};

test('cria uma miniatura de família e usa o STL na calculadora do lojista', async ({ page }) => {
  await page.route('https://storage.googleapis.com/mediapipe-models/**', route => route.abort());
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/impressao-3d/custos');
  await page.getByText('Importar imagem ou projeto 3D', { exact: true }).click();
  await page.getByLabel('Selecionar arquivo', { exact: true }).setInputFiles(pictureFile);
  await page.getByRole('button', { name: 'Miniatura personalizada', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Criar miniaturas 3D' });
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByRole('button', { name: 'Adicionar pessoa' }).click();
  await dialog.getByRole('group', { name: 'Pessoa 2' }).getByLabel('Proporção da figura').selectOption('small');
  await dialog.getByRole('group', { name: 'Pessoa 2' }).getByLabel('Óculos').check();
  await dialog.getByLabel('Altura total (mm)').fill('30');
  await expect(dialog.getByRole('button', { name: 'Gerar miniatura 3D' })).toBeDisabled();
  await dialog.getByLabel('Altura total (mm)').fill('85');
  await dialog.getByRole('button', { name: 'Gerar miniatura 3D' }).click();
  const result = dialog.getByRole('region', { name: 'Miniatura gerada' });
  await expect(result).toBeVisible();
  const download = page.waitForEvent('download');
  await result.getByRole('button', { name: 'Baixar STL' }).click();
  expect((await download).suggestedFilename()).toBe('miniaturas-em-grupo.stl');
  const previewButton = result.getByRole('button', { name: 'Baixar prévia PNG' });
  const rendererUnavailable = result.getByText(/Não foi possível abrir a visualização 3D/);
  await expect(previewButton.or(rendererUnavailable)).toBeVisible();
  if (await previewButton.isVisible()) {
    const preview = page.waitForEvent('download');
    await previewButton.click();
    const image = await preview;
    expect(image.suggestedFilename()).toBe('previa-miniatura.png');
    const png = await readFile((await image.path())!);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.length).toBeGreaterThan(2500);
  }
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await result.getByRole('button', { name: 'Usar na calculadora' }).click();
  await expect(dialog).toHaveCount(0);
  const estimator = page.getByRole('region', { name: 'Visualizar e calcular projeto' });
  await expect(estimator.getByText('miniaturas-em-grupo.stl', { exact: true })).toBeVisible();
  await expect(estimator.getByText('Peso est. / peça')).toBeVisible();
  await expect(page.getByLabel('Filamento (g)', { exact: true })).not.toHaveValue('20');
});

test('lê uma foto de referência com o modelo real no navegador', async ({ page }) => {
  const photo = process.env.VENDEWEB_MINIATURE_PHOTO;
  test.skip(!photo, 'Defina uma foto de teste autorizada para executar o detector real.');
  const localModel = process.env.VENDEWEB_MINIATURE_FACE_MODEL;
  if (localModel) {
    await page.route('https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', (route) =>
      route.fulfill({ path: localModel, contentType: 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' } }));
  }
  await setup(page);
  await page.goto('/admin/impressao-3d/custos');
  await page.getByText('Importar imagem ou projeto 3D', { exact: true }).click();
  await page.getByLabel('Selecionar arquivo', { exact: true }).setInputFiles(photo!);
  await page.getByRole('button', { name: 'Miniatura personalizada', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Criar miniaturas 3D' });
  await expect(dialog.getByText('Proporções da foto aplicadas.')).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Gerar miniatura 3D' }).click();
  await expect(dialog.getByRole('region', { name: 'Miniatura gerada' })).toBeVisible();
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
  await page.getByLabel('Selecionar arquivo',{exact:true}).setInputFiles({ ...pictureFile, buffer: Buffer.from(png,'base64') });
  await expect(page.getByRole('button',{name:'Miniatura personalizada'})).toBeVisible();
  await page.getByRole('button',{name:'Quadro em relevo'}).click();
  const dialog = page.getByRole('dialog',{name:'Criar quadro em relevo'});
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

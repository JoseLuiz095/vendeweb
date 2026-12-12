import { test, expect, type Page } from '@playwright/test';
import { mockBackend, STORE, PRODUCT, product } from './fixtures';

const LOCATION = '60000000-0000-4000-8000-000000000001';
const SECOND = '20000000-0000-4000-8000-000000000002';
const INACTIVE = '20000000-0000-4000-8000-000000000003';
async function setup(page: Page, enabled = true, segment = 'food') {
  await page.route('**/*', route => new URL(route.request().url()).origin === 'http://127.0.0.1:5198' ? route.continue() : route.abort('blockedbyclient'));
  await mockBackend(page, { auth: true });
  let active = enabled, failCloseOnce = false;
  const writes: any[] = [], sessions: any[] = [], lines: any[] = [], events: any[] = [];
  const products = [product, { ...product, id: SECOND, name: 'Chaveiro teste', price: 15 }, { ...product, id: INACTIVE, name: 'Produto inativo', active: false }];
  const balances = [PRODUCT, SECOND].map(id => ({ store_id: STORE, product_id: id, location_id: LOCATION, stock_quantity: 50, stock_reserved_quantity: 2 }));
  const operations = new Map<string, any>();
  await page.route('**/rest/v1/food_products?**', r => r.fulfill({ json: products }));
  await page.route('**/rest/v1/food_product_images?**', r => r.fulfill({ json: [PRODUCT,SECOND].map((id,index)=>({id:'img-'+index,product_id:id,url:'/assets/doce-lua/hero.jpeg',sort_order:0,is_primary:true})) }));
  await page.route('**/rest/v1/rpc/food_business_status', r => r.fulfill({ json: { profile: { store_id: STORE, primary_segment: segment }, modules: [], legacy: false } }));
  await page.route('**/rest/v1/rpc/food_counter_sale_mode_v1', r => r.fulfill({ json: { enabled: active } }));
  await page.route('**/rest/v1/food_stock_locations?**', r => r.fulfill({ json: [{ id: LOCATION, store_id: STORE, name: 'Estoque principal', active: true, is_default: true }] }));
  await page.route('**/rest/v1/food_product_location_stock?**', r => r.fulfill({ json: balances }));
  await page.route('**/rest/v1/food_counter_sales?**', r => r.fulfill({ json: sessions.filter(s => new URL(r.request().url()).searchParams.get('status') === 'eq.open' ? s.status === 'open' : s.status !== 'open') }));
  await page.route('**/rest/v1/food_counter_sale_items?**', r => r.fulfill({ json: lines.filter(i => `eq.${i.session_id}` === new URL(r.request().url()).searchParams.get('session_id')) }));
  await page.route('**/rest/v1/food_counter_sale_events?**', r => r.fulfill({ json: events }));
  await page.route('**/rest/v1/rpc/food_counter_sale_command_v1', async r => {
    const body = r.request().postDataJSON(), d = body.p_data; writes.push(body);
    let result = operations.get(body.p_request_id);
    if (!result) {
      if (body.p_action === 'configure') { active = d.enabled; result = { enabled: active }; }
      else if (body.p_action === 'open') {
        const s = { id: crypto.randomUUID(), store_id: STORE, name: d.name, location_id: d.location_id, status: 'open', revision: 0, opened_at: new Date().toISOString(), closed_at: null };
        sessions.push(s); result = { id: s.id };
        for (const i of d.items) {
          const p = products.find(p => p.id === i.product_id)!;
          lines.push({ session_id: s.id, product_id: p.id, product_name: p.name, unit_price: p.price, allocated: Number(i.quantity), withdrawn: 0, remaining: null, losses: 0, gifts: 0, sold: null });
          balances.find(b => b.product_id === p.id)!.stock_quantity -= Number(i.quantity);
        }
      } else if (body.p_action === 'close') {
        const s = sessions.find(s => s.id === d.id); let expected = 0;
        for (const row of d.items) { const i = lines.find(i => i.session_id === s.id && i.product_id === row.product_id); Object.assign(i, { remaining: Number(row.remaining), losses: Number(row.losses), gifts: Number(row.gifts) }); i.sold = i.allocated - i.withdrawn - i.remaining - i.losses - i.gifts; expected += i.sold * i.unit_price; balances.find(b => b.product_id === i.product_id)!.stock_quantity += i.remaining; }
        Object.assign(s, { status: 'closed', revision: 1, expected_amount: expected, pix_received: d.pix_received, cash_received: d.cash_received, pix_checked: true, cash_checked: true, difference: Number(d.pix_received) + Number(d.cash_received) - expected, closing_note: d.note, closed_at: new Date().toISOString() });
        result = { id: s.id };
      }
      operations.set(body.p_request_id, result);
      events.unshift({ id: crypto.randomUUID(), action: body.p_action, payload: d, created_at: new Date().toISOString() });
      if (body.p_action === 'close' && failCloseOnce) { failCloseOnce = false; return r.fulfill({ status: 503, json: { message: 'Resposta perdida. Tente novamente.' } }); }
    }
    await r.fulfill({ json: result });
  });
  return { writes, sessions, products, lines, failNextClose: () => { failCloseOnce = true; } };
}
async function openPeriod(page: Page) {
  await page.getByRole('tab',{name:'Pontos sem atendente (Períodos)',exact:true}).click();
  await expect(page).toHaveURL(/modo=periodos/);
  await page.getByRole('button', { name: 'Separar produtos para um novo período' }).click();
  await page.getByLabel('Nome para identificar este período').fill('Ponto Sicoob — teste');
  await page.getByRole('spinbutton', { name: 'Separar Brigadeiro teste', exact: true }).fill('10');
  await page.getByRole('spinbutton', { name: 'Separar Chaveiro teste', exact: true }).fill('4');
  await expect(page.getByText('Produto inativo', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmar separação', exact: true }).click();
  await page.getByText('3. Conferir e encerrar este período', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Conferir e encerrar', exact: true })).toBeVisible();
}

for (const segment of ['food', 'printing3d', 'fitness']) test(`configuração opcional acessível no ramo ${segment}`, async ({ page }) => {
  const state = await setup(page, false, segment);
  await page.goto('/admin/configuracoes#settings-counter');
  const setting = page.getByRole('region', { name: 'Venda presencial sem pedido' });
  await expect(setting.getByRole('checkbox')).not.toBeChecked();
  await setting.getByRole('checkbox').check();
  await expect(setting.getByRole('link', { name: 'Abrir vendas presenciais' })).toBeVisible();
  expect(state.writes.filter(w => w.p_action === 'configure')).toHaveLength(1);
  await setting.getByRole('link', { name: 'Abrir vendas presenciais' }).click();
  await expect(page).toHaveURL(/modo=periodos/);
  await expect(page.getByRole('tab',{name:'Pontos sem atendente (Períodos)',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('heading', { name: 'Vendas presenciais', exact: true })).toBeVisible();
});

for (const width of [320, 390, 768, 1366]) test(`separação e fechamento com conferência manual em ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 }); const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const state = await setup(page); await page.goto('/admin/vendas-presenciais'); await openPeriod(page);
  await expect(page.getByText('Este controle não confirma Pix automaticamente.', { exact: false })).toBeVisible();
  await page.getByLabel('Sobras de Brigadeiro teste', { exact: true }).fill('2');
  await page.getByLabel('Sobras de Chaveiro teste', { exact: true }).fill('1');
  await page.getByLabel('Pix recebido no extrato (R$)').fill('100');
  await page.getByLabel('Dinheiro recebido e contado (R$)').fill('15');
  await expect(page.getByText(/Faltam.*10,00/)).toBeVisible();
  await page.getByLabel('Observação (obrigatória)').fill('Faltam R$ 10; conferir com o ponto.');
  await page.getByRole('button', { name: 'Revisar conferência', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Confirme a conferência');
  expect(state.writes.filter(w => w.p_action === 'close')).toHaveLength(0);
  await page.getByRole('checkbox', { name: /Conferi os Pix/ }).check();
  await page.getByRole('checkbox', { name: /Contei o dinheiro/ }).check();
  await page.getByLabel('Observação (obrigatória)').fill('Faltam R$ 10; conferir com o ponto.');
  await page.getByRole('button', { name: 'Revisar conferência', exact: true }).click();
  await expect(page.getByText('Revise antes de confirmar', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath(`counter-closing-${width}.png`), fullPage: true });
  await page.getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Conferência registrada pelo lojista' })).toBeVisible();
  await expect(page.getByText(/Faltam.*10,00/)).toBeVisible();
  const closes = state.writes.filter(w => w.p_action === 'close'); expect(closes).toHaveLength(1);
  expect(closes[0].p_data).toMatchObject({ pix_checked: true, cash_checked: true, pix_received: '100', cash_received: '15' });
  expect(errors).toEqual([]);
});

test('retry após resposta perdida conserva a chave do fechamento', async ({ page }) => {
  const state = await setup(page); await page.goto('/admin/vendas-presenciais'); await openPeriod(page);
  await page.getByLabel('Sobras de Brigadeiro teste', { exact: true }).fill('2');
  await page.getByLabel('Sobras de Chaveiro teste', { exact: true }).fill('1');
  await page.getByLabel('Pix recebido no extrato (R$)').fill('100'); await page.getByLabel('Dinheiro recebido e contado (R$)').fill('25');
  await page.getByRole('checkbox', { name: /Conferi os Pix/ }).check(); await page.getByRole('checkbox', { name: /Contei o dinheiro/ }).check();
  await page.getByRole('button', { name: 'Revisar conferência', exact: true }).click(); state.failNextClose();
  await page.getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Resposta perdida');
  await page.getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Conferência registrada pelo lojista' })).toBeVisible();
  const calls = state.writes.filter(w => w.p_action === 'close'); expect(calls).toHaveLength(2);
  expect(calls[0].p_request_id).toBe(calls[1].p_request_id);
});

test('material com seleção independente do catálogo e dois modos de Pix', async ({ page }, info) => {
  const state = await setup(page); await page.goto('/admin/vendas-presenciais'); await openPeriod(page);
  await page.getByText('2. Gerar material para o ponto', { exact: true }).click();
  const poster = page.getByRole('region', { name: 'Material para o ponto' });
  await poster.getByText('Produtos e ordem de exibição (2)', { exact: true }).click();
  await poster.getByRole('checkbox', { name: /Chaveiro teste/ }).uncheck();
  await poster.getByRole('button', { name: 'Gerar material' }).click();
  await expect(poster.getByRole('img', { name: /Prévia da tabela/ })).toHaveCount(1);
  const first = await poster.getByRole('img', { name: /Prévia da tabela/ }).getAttribute('src');
  expect(first).toMatch(/^data:image\/png;base64,/);
  await poster.getByLabel('Tipo de QR Code').selectOption('product');
  await expect(poster.getByRole('img', { name: /Prévia da tabela/ })).toHaveCount(0);
  await poster.getByRole('button', { name: 'Gerar material' }).click();
  await expect(poster.getByRole('img', { name: /Prévia da tabela/ })).toHaveCount(1);
  const second = await poster.getByRole('img', { name: /Prévia da tabela/ }).getAttribute('src'); expect(second).not.toBe(first);
  await poster.getByRole('img', { name: /Prévia da tabela/ }).screenshot({ path: info.outputPath('counter-poster-product.png') });
  const download = page.waitForEvent('download'); await poster.getByRole('link', { name: 'Baixar imagem 1' }).click();
  expect((await download).suggestedFilename()).toBe('venda-presencial-1.png');
  const popupPromise = page.waitForEvent('popup'); await poster.getByRole('button', { name: 'Imprimir / salvar PDF' }).click(); const popup = await popupPromise;
  await expect(popup.locator('img')).toHaveCount(1); await popup.close();
  expect(state.products.find(p => p.id === SECOND)!.active).toBe(true);
  expect(state.writes.filter(w => !['open'].includes(w.p_action))).toHaveLength(0);
});

test('PDV é o modo inicial e períodos mantêm acesso direto e navegação', async({page})=>{
  const state=await setup(page);
  await page.goto('/admin/vendas-presenciais');
  const pdv=page.getByRole('tab',{name:'Cobrar no balcão (PDV Express)',exact:true});
  const periods=page.getByRole('tab',{name:'Pontos sem atendente (Períodos)',exact:true});
  await expect(pdv).toHaveAttribute('aria-selected','true');
  await periods.click();
  await expect(page).toHaveURL(/modo=periodos/);
  await page.reload();
  await expect(periods).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('button',{name:'Separar produtos para um novo período'})).toBeVisible();
  await pdv.click();
  await expect(pdv).toHaveAttribute('aria-selected','true');
  await expect(page).not.toHaveURL(/modo=periodos/);
  expect(state.writes).toHaveLength(0);
});

test('banco indisponível não vira histórico vazio ou recurso ativado', async ({ page }) => {
  await setup(page);
  await page.route('**/rest/v1/rpc/food_counter_sale_mode_v1', r => r.fulfill({ status: 404, json: { message: 'Recurso ainda não instalado neste banco.' } }));
  await page.goto('/admin/vendas-presenciais?modo=periodos');
  await expect(page.getByRole('alert')).toContainText('Recurso ainda não instalado');
  await expect(page.getByRole('button', { name: 'Separar produtos para um novo período' })).toHaveCount(0);
});


test('editor reaproveita Fabric: textos, foto, transformações, rascunho e preços protegidos', async ({ page }, info) => {
  const state=await setup(page);await page.goto('/admin/vendas-presenciais');await openPeriod(page);
  await page.getByText('2. Gerar material para o ponto',{exact:true}).click();
  const poster=page.getByRole('region',{name:'Material para o ponto'});
  await expect(poster.locator('.counter-sheet-preview')).toBeVisible({timeout:15000});
  await poster.getByText('Conteúdo e aparência',{exact:true}).click();
  await poster.getByLabel('Título da arte',{exact:true}).fill('Escolha sua pipoca favorita');
  await poster.getByRole('button',{name:'Ajustar posição e tamanho',exact:true}).click();
  await poster.getByLabel('Elemento para ajustar').selectOption('headline');
  await expect(poster.getByLabel('Texto do elemento')).toHaveValue('Escolha sua pipoca favorita');
  await poster.getByLabel('Texto do elemento').fill('Leve um doce para o seu dia');
  await poster.getByLabel('Posição horizontal',{exact:true}).fill('78');
  await expect(poster.getByLabel('Posição horizontal',{exact:true})).toHaveValue('78');
  const options=await poster.getByLabel('Elemento para ajustar').locator('option').allTextContents();
  expect(options.some(text=>text.includes('Foto'))).toBe(true);
  expect(options.some(text=>text.includes('Preço')||text.includes('QR Code'))).toBe(false);
  const values=await poster.getByLabel('Elemento para ajustar').locator('option').evaluateAll(nodes=>nodes.map(n=>(n as HTMLOptionElement).value));
  expect(values.some(value=>value.startsWith('protected:'))).toBe(false);
  await poster.getByRole('button',{name:'Ver arte final',exact:true}).click();
  await poster.getByRole('button',{name:'Salvar modelo',exact:true}).click();
  await expect(poster.getByRole('status').filter({hasText:'Modelo salvo'})).toBeVisible();
  await page.screenshot({path:info.outputPath('counter-studio-desktop.png'),fullPage:true});
  await page.reload();await page.getByRole('button',{name:/Ponto Sicoob — teste/}).click();
  await page.getByText('2. Gerar material para o ponto',{exact:true}).click();
  await expect(poster.getByLabel('Título da arte',{exact:true})).toHaveValue('Escolha sua pipoca favorita');
  await expect(poster.locator('.counter-sheet-preview')).toBeVisible();
  await poster.getByRole('button',{name:'Ajustar posição e tamanho',exact:true}).click();
  await poster.getByLabel('Elemento para ajustar').selectOption('headline');
  await expect(poster.getByLabel('Texto do elemento')).toHaveValue('Leve um doce para o seu dia');
  await expect(poster.getByLabel('Posição horizontal',{exact:true})).toHaveValue('78');
  expect(state.writes.filter(w=>w.p_action!=='open')).toHaveLength(0);
});

for(const width of [390,1366])test(`arte editável responsiva, modelos e orientação ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await setup(page);await page.goto('/admin/vendas-presenciais');await openPeriod(page);
  await page.getByText('2. Gerar material para o ponto',{exact:true}).click();const poster=page.getByRole('region',{name:'Material para o ponto'});
  if(width<768)await poster.getByRole('button',{name:'Prévia',exact:true}).click();
  await expect(poster.locator('.counter-sheet-preview')).toBeVisible({timeout:15000});
  for(const template of ['Lista','Econômico','Vitrine','Editorial','Blocos de cor']){
    if(width<768)await poster.getByRole('button',{name:'Modelos',exact:true}).click();
    await poster.getByRole('button',{name:new RegExp(template)}).click();
    if(width<768)await poster.getByRole('button',{name:'Prévia',exact:true}).click();
    await expect(poster.locator('.counter-sheet-preview')).toBeVisible();
  }
  if(width<768)await poster.getByRole('button',{name:'Ajustes',exact:true}).click();
  else await poster.getByText('Conteúdo e aparência',{exact:true}).click();
  await poster.getByLabel('Orientação da folha').selectOption('landscape');if(width<768)await poster.getByRole('button',{name:'Prévia',exact:true}).click();await expect(poster.locator('.counter-sheet-preview')).toBeVisible();
  const dimensions=await poster.locator('.counter-sheet-preview').evaluate((img:HTMLImageElement)=>({w:img.naturalWidth,h:img.naturalHeight}));
  expect(dimensions.w).toBeGreaterThan(dimensions.h);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath(`counter-studio-${width}.png`),fullPage:true});expect(errors).toEqual([]);
});

test('foto indisponível informa o problema e ainda permite imprimir',async({page})=>{
  await setup(page);await page.route('**/assets/doce-lua/hero.jpeg',r=>r.fulfill({status:404,body:'not found'}));
  await page.goto('/admin/vendas-presenciais');await openPeriod(page);await page.getByText('2. Gerar material para o ponto',{exact:true}).click();
  const poster=page.getByRole('region',{name:'Material para o ponto'});
  await expect(poster.getByText(/Não foi possível carregar:/)).toBeVisible({timeout:15000});
  await expect(poster.getByRole('button',{name:'Imprimir / salvar PDF'})).toBeEnabled();
});


test('mais produtos geram páginas adicionais e a impressão inclui todas',async({page})=>{
  const state=await setup(page);await page.goto('/admin/vendas-presenciais');await openPeriod(page);
  const session=state.sessions[0];
  for(let index=4;index<=8;index++){
    const id='20000000-0000-4000-8000-'+String(index).padStart(12,'0');
    state.products.push({...product,id,name:'Produto de teste '+index,active:true});
    state.lines.push({session_id:session.id,product_id:id,product_name:'Produto de teste '+index,unit_price:10,allocated:1,withdrawn:0,remaining:null,losses:0,gifts:0,sold:null});
  }
  await page.getByRole('button',{name:'Atualizar',exact:true}).click();
  await page.getByText('2. Gerar material para o ponto',{exact:true}).click();
  const poster=page.getByRole('region',{name:'Material para o ponto'});
  await expect(poster.getByLabel('Página da prévia')).toBeVisible({timeout:15000});
  await expect(poster.getByLabel('Página da prévia').locator('option')).toHaveCount(2);
  const popupPromise=page.waitForEvent('popup');await poster.getByRole('button',{name:'Imprimir / salvar PDF'}).click();const popup=await popupPromise;
  await expect(popup.locator('img')).toHaveCount(2);await popup.close();
});

for(const width of [320,390])test(`edição rápida por toque e modelo persistido em ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:844});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const state=await setup(page);await page.goto('/admin/vendas-presenciais');await openPeriod(page);
  await page.getByText('2. Gerar material para o ponto',{exact:true}).click();const poster=page.getByRole('region',{name:'Material para o ponto'});
  await expect(poster.getByRole('button',{name:/Editorial/})).toHaveAttribute('aria-pressed','true');
  await poster.getByRole('button',{name:/Blocos de cor/}).click();
  await poster.getByRole('button',{name:'Ajustes',exact:true}).click();
  await poster.getByLabel('Título da arte',{exact:true}).fill('Escolha sua pipoca');
  await poster.getByRole('button',{name:'Foto inteira',exact:true}).click();
  await poster.getByRole('button',{name:'Letra maior',exact:true}).click();
  await poster.getByRole('button',{name:'Vinho',exact:true}).click();
  await poster.getByRole('button',{name:'Produtos',exact:true}).click();
  await poster.getByRole('button',{name:'Subir Chaveiro teste',exact:true}).click();
  await poster.getByRole('button',{name:'Ver prévia e imprimir',exact:true}).click();
  await expect(poster.locator('.counter-sheet-preview')).toBeVisible({timeout:15000});
  const touchTargets=await poster.locator('button:visible,a:visible,select:visible').evaluateAll(nodes=>nodes.filter(el=>el.getBoundingClientRect().height<44).map(el=>el.textContent));
  expect(touchTargets).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await poster.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(poster.getByRole('status').filter({hasText:'Modelo salvo'})).toBeVisible();
  await poster.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath(`quick-mobile-${width}.png`),fullPage:true});
  await poster.locator('.counter-sheet-preview').screenshot({path:info.outputPath(`blocks-print-${width}.png`)});
  await poster.getByRole('button',{name:'Edição livre (avançada)',exact:true}).click();
  await poster.getByLabel('Elemento para ajustar').selectOption('headline');
  const left=Number(await poster.getByLabel('Posição horizontal',{exact:true}).inputValue());
  await poster.getByRole('button',{name:'Mover à direita',exact:true}).click();await expect(poster.getByLabel('Posição horizontal',{exact:true})).toHaveValue(String(left+12));
  await page.reload();await page.getByRole('button',{name:/Ponto Sicoob — teste/}).click();await page.getByText('2. Gerar material para o ponto',{exact:true}).click();
  await expect(poster.getByRole('button',{name:/Blocos de cor/})).toHaveAttribute('aria-pressed','true');
  await poster.getByRole('button',{name:'Ajustes',exact:true}).click();await expect(poster.getByLabel('Título da arte',{exact:true})).toHaveValue('Escolha sua pipoca');
  await expect(poster.getByRole('button',{name:'Letra maior',exact:true})).toHaveAttribute('aria-pressed','true');
  expect(state.writes.filter(w=>w.p_action!=='open')).toHaveLength(0);expect(errors).toEqual([]);
});

test('modelos modernos: fotos, duas orientações, QR por unidade e impressão A4',async({page},info)=>{
  await setup(page);await page.goto('/admin/vendas-presenciais');await openPeriod(page);await page.getByText('2. Gerar material para o ponto',{exact:true}).click();
  const poster=page.getByRole('region',{name:'Material para o ponto'});
  for(const template of ['Editorial','Blocos de cor']){
    await poster.getByRole('button',{name:new RegExp(template)}).click();
    await expect(poster.locator('.counter-sheet-preview')).toBeVisible({timeout:15000});
    await poster.locator('.counter-sheet-preview').screenshot({path:info.outputPath(`${template}-portrait.png`)});
  }
  await poster.getByText('Conteúdo e aparência',{exact:true}).click();
  await poster.getByLabel('Orientação da folha').selectOption('landscape');await poster.getByLabel('Tipo de QR Code').selectOption('product');
  await expect(poster.locator('.counter-sheet-preview')).toBeVisible();
  const dims=await poster.locator('.counter-sheet-preview').evaluate((img:HTMLImageElement)=>[img.naturalWidth,img.naturalHeight]);expect(dims).toEqual([1754,1240]);
  const popupPromise=page.waitForEvent('popup');await poster.getByRole('button',{name:'Imprimir / salvar PDF'}).click();const popup=await popupPromise;
  await expect(popup.locator('img')).toHaveCount(1);expect(await popup.locator('style').textContent()).toContain('A4 landscape');await popup.close();
  await poster.locator('.counter-sheet-preview').screenshot({path:info.outputPath('modern-unit-landscape.png')});
});

test('nomes longos não invadem preço ou QR nos modelos prontos',async({page})=>{
  await setup(page);await page.goto('/admin/vendas-presenciais');
  const failures=await page.evaluate(async()=>{
    const modulePath='/src/components/admin/counterPosterScene.ts';const m=await import(modulePath);
    const settings={id:'test',name:'Loja de teste',visualTheme:{primaryColor:'#5E1A28'},cashPaymentEnabled:true,pixEnabled:true,pixReceiptMode:'key',pixKey:'test@example.invalid',pixReceiver:'LOJA TESTE',city:'Linhares',logoUrl:''};
    const items=Array.from({length:4},(_,i)=>({product_id:String(i),product_name:'Pipoca gourmet de leite em pó com chocolate e embalagem especial para presente',unit_price:1234.56}));
    const failures:string[]=[];
    for(const template of ['editorial','blocks'])for(const orientation of ['portrait','landscape'])for(const perProduct of [false,true]){
      const options={...m.defaultPosterOptions(settings),template,orientation,textSize:'large'};
      const result=await m.buildPosterPages(settings,'Ponto teste',items,[],perProduct,options,{},new AbortController().signal);
      for(const page of result.pages){
        const objects=page.json.objects;
        for(const name of objects.filter((o:any)=>o.name?.startsWith('product:'))){
          const next=objects.filter((o:any)=>(o.name==='protected:qr'||o.text?.startsWith('R$'))&&o.top>name.top&&o.left<name.left+name.width&&o.left+(o.width*o.scaleX)>name.left);
          if(next.some((o:any)=>name.top+name.height*name.scaleY>o.top))failures.push(`${template}/${orientation}/${perProduct}: nome sobreposto`);
        }
        for(const qr of objects.filter((o:any)=>o.name==='protected:qr')){
          if(qr.left<0||qr.top<0||qr.left+qr.width*qr.scaleX>page.width||qr.top+qr.height*qr.scaleY>page.height)failures.push('QR fora da página');
          const unit=objects.find((o:any)=>o.text==='1 unidade'&&Math.abs(o.left-qr.left)<30&&o.top>qr.top);
          if(unit&&unit.top<qr.top+qr.height*qr.scaleY)failures.push('Legenda sobre o QR');
        }
      }
    }
    return failures;
  });expect(failures).toEqual([]);
});

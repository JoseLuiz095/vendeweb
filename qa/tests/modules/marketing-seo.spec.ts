import {test,expect} from '@playwright/test';
import {mockBackend} from './fixtures';
for(const width of [320,390,1366])test(`conteúdo público permanece visível com API lenta em ${width}px`,async({page},info)=>{
 await page.setViewportSize({width,height:900});const external:string[]=[];
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin==='http://127.0.0.1:5196'||u.protocol==='data:')return r.continue();external.push(u.origin);return r.abort('blockedbyclient')});
 await mockBackend(page);
 let release!:()=>void;const gate=new Promise<void>(r=>release=r);
 await page.route('**/rest/v1/rpc/food_get_public_landing_v1',async r=>{await gate;await r.fulfill({json:{stores:[],plans:[],demo_enabled:true,demo_duration_days:21,demo_store_slug:'loja-sintetica'}})});
 await page.goto('/');await expect(page.getByRole('heading',{level:1})).toHaveText('Sua vitrine online.Seu jeito de vender.');await expect(page.getByRole('status').filter({hasText:'Consultando planos'})).toBeVisible();await expect(page.getByRole('heading',{name:'Venda online com uma operação organizada'})).toBeVisible();
 await expect(page.locator('.sales-plan-price')).toHaveCount(0);await expect(page.getByText('21 dias para experimentar',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);if(width===390)await page.screenshot({path:info.outputPath('landing-api-lenta.png'),fullPage:true});
 release();await expect(page.getByText('21 dias para experimentar',{exact:true})).toBeVisible();await expect(page.getByRole('heading',{level:1})).toHaveCount(1);expect(external).toEqual([]);
});

test.describe('Beleza e Estética na home', () => {
 const plans = [
  { id: 'essential', code: 'ESSENTIAL', name: 'Essencial', monthly_price: 49.9 },
  { id: 'starter', code: 'STARTER', name: 'Profissional', monthly_price: 79.9 },
  { id: 'professional', code: 'PROFESSIONAL', name: 'Premium', monthly_price: 129.9 },
 ];

 test.beforeEach(async ({ page }) => {
  await mockBackend(page);
  await page.route('**/rest/v1/rpc/food_get_public_landing_v1', route =>
   route.fulfill({ json: { stores: [], plans, demo_enabled: true, demo_duration_days: 21 } }));
 });

 test('simula atendimento e abre o preço publicado de Beleza e Estética', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/rest/v1/food_segment_plan_prices?*', route => route.fulfill({ json: [
   { segment: 'food', essential_cents: 4990, starter_cents: 7990, professional_cents: 11990 },
   { segment: 'services', essential_cents: 1990, starter_cents: 2990, professional_cents: 5990 },
   { segment: 'beauty', essential_cents: 2490, starter_cents: 3990, professional_cents: 6990 },
  ] }));

  await page.goto('/');
  await page.getByRole('button', { name: 'Beleza e Estética' }).click();
  const demo = page.getByRole('region', { name: /Veja como o VendeWeb funciona/ });
  await expect(demo.getByRole('link', { name: 'Começar com este segmento' })).toHaveAttribute('href', '/cadastro?plan=DEMO&segment=beauty');
  await expect(demo.getByLabel('Serviço de exemplo').locator('option')).toHaveText(['Escova · Cabelo curto', 'Escova · Cabelo longo', 'Barba e acabamento', 'Manicure']);
  await demo.getByRole('button', { name: 'Reservar horário de exemplo' }).click();
  await expect(demo.getByRole('heading', { name: 'Agenda de solicitações' })).toBeVisible();
  await expect(demo.getByText('Escova · Cabelo curto', { exact: true })).toBeVisible();
  await demo.getByRole('link', { name: 'Ver planos e preços' }).click();

  const pricing = page.getByRole('region', { name: 'Compare os planos para o seu negócio' });
  await expect(pricing.getByRole('radio', { name: /Beleza e Estética/ })).toBeChecked();
  await expect(pricing.getByRole('status')).toContainText('Mensalidades vigentes para este ramo.');
  await expect(pricing.getByText(/24,90/)).toBeVisible();
  await expect(pricing.getByText(/39,90/)).toBeVisible();
  await expect(pricing.getByText(/69,90/)).toBeVisible();
  await pricing.getByRole('radio', { name: /Alimentação/ }).click();
  await expect(pricing.getByText(/119,90/)).toBeVisible();
  await expect(page.locator('.commercial-hero-v2__visual')).toHaveCSS('animation-name', 'none');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
 });

 test('exibe os preços diferenciados publicados por ramo mesmo quando o catálogo remoto está indisponível', async ({ page }) => {
  await page.route('**/rest/v1/food_segment_plan_prices?*', route => route.fulfill({ status: 404, json: { code: 'PGRST205' } }));
  await page.goto('/#planos');
  const pricing = page.getByRole('region', { name: 'Compare os planos para o seu negócio' });
  await pricing.getByRole('radio', { name: /Influenciador digital/ }).click();
  await expect(pricing.getByRole('status')).toContainText('Influenciador digital');
  await expect(pricing.locator('.sales-plan-price')).toHaveText([/19,90/, /29,90/, /49,90/]);
  await pricing.getByRole('radio', { name: /Beleza e Estética/ }).click();
  await expect(pricing.locator('.sales-plan-price')).toHaveText([/24,90/, /39,90/, /69,90/]);
 });
});

import { test, expect } from '@playwright/test';
import { mockBackend, STORE } from './fixtures';

const PLAN='30000000-0000-4000-8000-000000000003';
const ITEM='40000000-0000-4000-8000-000000000004';

test('compra no financeiro registra estoque e despesa em uma única ação no celular',async({page})=>{
  const writes:{url:string;body:any}[]=[];
  await page.setViewportSize({width:390,height:844});
  await mockBackend(page,{auth:true});
  await page.route('**/rest/v1/food_store_subscriptions?**',r=>r.fulfill({json:[{plan_id:PLAN,status:'active',expires_at:null}]}));
  await page.route('**/rest/v1/food_plans?**',r=>r.fulfill({json:[{id:PLAN,code:'PROFESSIONAL',name:'Profissional',product_limit:100,monthly_price:0,setup_price:0,active:true}]}));
  await page.route('**/rest/v1/food_plan_features?**',r=>r.fulfill({json:[{plan_id:PLAN,feature_code:'finance',enabled:true,limit_value:null}]}));
  await page.route('**/rest/v1/food_financial_categories?**',r=>r.fulfill({json:[{id:'50000000-0000-4000-8000-000000000005',store_id:STORE,name:'Ingredientes',direction:'expense',active:true,sort_order:1}]}));
  await page.route('**/rest/v1/food_financial_entries?**',r=>r.fulfill({json:[]}));
  await page.route('**/rest/v1/food_inventory_items?**',r=>r.fulfill({json:[{id:ITEM,store_id:STORE,product_id:null,name:'Whey',sku:null,item_type:'ingredient',unit:'kg',current_quantity:2,average_unit_cost:50,last_unit_cost:50,reorder_point:1,low_stock_alert_enabled:true,active:true,notes:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString()}]}));
  await page.route('**/rest/v1/rpc/food_record_financed_purchase_v1',async r=>{
    writes.push({url:r.request().url(),body:r.request().postDataJSON()});
    await r.fulfill({json:{purchase_id:'60000000-0000-4000-8000-000000000006',financial_entry_id:'70000000-0000-4000-8000-000000000007',total_amount:80,duplicate:false}});
  });
  await page.goto('/admin/financeiro');
  await expect(page.getByRole('heading',{name:'Financeiro'})).toBeVisible();
  await expect(page.locator('.finance-entry-disclosure > .vw-collapse__trigger')).toHaveAttribute('aria-expanded','false');
  await page.getByRole('button',{name:/^Compra de material/}).click();
  await page.getByRole('combobox',{name:'Insumo',exact:true}).selectOption(ITEM);
  await page.getByLabel('Quantidade recebida').fill('2');
  await page.getByLabel('Custo total (R$)').fill('80');
  await page.getByRole('combobox',{name:'Pagamento',exact:true}).selectOption('pending');
  await page.getByRole('button',{name:'Registrar compra e atualizar estoque'}).click();
  await expect(page.getByText('Compra registrada no estoque e no financeiro.')).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].body.p_request).toMatchObject({store_id:STORE,items:[{inventory_item_id:ITEM,quantity:2,unit_cost:40}],payment_status:'pending'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('cadastra primeiro insumo durante uma compra mantendo valores e saldo zero',async({page},testInfo)=>{
  const rows:any[]=[];const writes:any[]=[];
  await page.setViewportSize({width:320,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await mockBackend(page,{auth:true});
  await page.route('**/rest/v1/food_store_subscriptions?**',r=>r.fulfill({json:[{plan_id:PLAN,status:'active',expires_at:null}]}));
  await page.route('**/rest/v1/food_plans?**',r=>r.fulfill({json:[{id:PLAN,code:'PROFESSIONAL',name:'Profissional',product_limit:100,monthly_price:0,setup_price:0,active:true}]}));
  await page.route('**/rest/v1/food_plan_features?**',r=>r.fulfill({json:[{plan_id:PLAN,feature_code:'finance',enabled:true,limit_value:null}]}));
  await page.route('**/rest/v1/food_financial_categories?**',r=>r.fulfill({json:[]}));
  await page.route('**/rest/v1/food_financial_entries?**',r=>r.fulfill({json:[]}));
  await page.route('**/rest/v1/food_inventory_items?**',async r=>{
    if(r.request().method()==='GET')return r.fulfill({json:rows});
    const body=r.request().postDataJSON();writes.push(body);
    const row={id:ITEM,product_id:null,sku:null,last_unit_cost:0,notes:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),...body};rows.push(row);
    await r.fulfill({json:[row]});
  });
  await page.goto('/admin/financeiro');
  await page.getByRole('button',{name:/^Compra de material/}).click();
  await page.getByLabel('Quantidade recebida').fill('2');
  await page.getByLabel('Custo total (R$)').fill('80');
  await page.getByRole('button',{name:'Novo insumo',exact:true}).click();
  await page.getByLabel('Nome do novo insumo').fill('PETG natural');
  await page.getByLabel('Unidade do novo insumo').selectOption('kg');
  await page.getByRole('button',{name:'Cadastrar e selecionar'}).click();
  await expect(page.getByRole('combobox',{name:'Insumo',exact:true})).toHaveValue(ITEM);
  await expect(page.getByLabel('Quantidade recebida')).toHaveValue('2');
  await expect(page.getByLabel('Custo total (R$)')).toHaveValue('80');
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({store_id:STORE,name:'PETG natural',unit:'kg',current_quantity:0,average_unit_cost:0});
  await page.screenshot({path:testInfo.outputPath('compra-novo-insumo.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

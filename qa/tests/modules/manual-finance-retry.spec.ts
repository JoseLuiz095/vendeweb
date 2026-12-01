import {test,expect} from '@playwright/test';
import {mockBackend,STORE} from './fixtures';
test('despesa manual repete a chave após resposta perdida e não usa insert direto',async({page})=>{
 await mockBackend(page,{auth:true});
 const PLAN='30000000-0000-4000-8000-000000000003';
 await page.route('**/rest/v1/food_store_subscriptions?**',r=>r.fulfill({json:[{plan_id:PLAN,status:'active'}]}));
 await page.route('**/rest/v1/food_plans?**',r=>r.fulfill({json:[{id:PLAN,code:'PROFESSIONAL',name:'Profissional',active:true}]}));
 await page.route('**/rest/v1/food_plan_features?**',r=>r.fulfill({json:[{plan_id:PLAN,feature_code:'finance',enabled:true}]}));
 const keys:string[]=[],entries:any[]=[];let direct=0;
 await page.route('**/rest/v1/food_financial_entries?**',async r=>{if(r.request().method()==='POST')direct++;await r.fulfill({json:entries});});
 await page.route('**/rest/v1/rpc/food_financial_manual_create_v1',async r=>{const b=r.request().postDataJSON();keys.push(b.p_key);if(!entries.length){entries.push({...b.p_data,id:'70000000-0000-4000-8000-000000000007',store_id:STORE,source:'manual',created_at:new Date().toISOString()});return r.abort('failed');}await r.fulfill({json:entries});});
 await page.goto('/admin/financeiro');
 await page.getByRole('button',{name:'Despesa rápida',exact:true}).click();
 const form=page.getByRole('region',{name:'Registrar despesa rápida'});
 await form.getByLabel('Descrição',{exact:true}).fill('Manutenção de teste');await form.getByLabel('Valor (R$)').fill('25');
 await form.getByRole('button',{name:'Salvar despesa'}).click();await expect.poll(()=>keys.length).toBe(1);await expect(form.getByRole('button',{name:'Salvar despesa'})).toBeEnabled();
 await form.getByRole('button',{name:'Salvar despesa'}).click();await expect(page.getByText('Despesa operacional registrada.',{exact:true})).toBeVisible();
 expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);expect(entries).toHaveLength(1);expect(direct).toBe(0);
});

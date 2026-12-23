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
 await page.getByRole('button',{name:/^Outro gasto/}).click();
 const form=page.getByRole('region',{name:'Registrar outro gasto'});
 await form.getByLabel('Descrição',{exact:true}).fill('Manutenção de teste');await form.getByLabel('Valor (R$)').fill('25');
 await form.getByRole('button',{name:'Salvar despesa'}).click();await expect.poll(()=>keys.length).toBe(1);await expect(form.getByRole('button',{name:'Salvar despesa'})).toBeEnabled();
 await form.getByRole('button',{name:'Salvar despesa'}).click();await expect(page.getByText('Despesa operacional registrada.',{exact:true})).toBeVisible();
 expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);expect(entries).toHaveLength(1);expect(direct).toBe(0);
});

test('caderneta envia somente o valor conferido e exibe o saldo atualizado',async({page})=>{
 await mockBackend(page,{auth:true});
 const PLAN='30000000-0000-4000-8000-000000000003';
 await page.route('**/rest/v1/food_store_subscriptions?**',r=>r.fulfill({json:[{plan_id:PLAN,status:'active'}]}));
 await page.route('**/rest/v1/food_plans?**',r=>r.fulfill({json:[{id:PLAN,code:'PROFESSIONAL',name:'Profissional',active:true}]}));
 await page.route('**/rest/v1/food_plan_features?**',r=>r.fulfill({json:[{plan_id:PLAN,feature_code:'finance',enabled:true}]}));
 await page.setViewportSize({width:390,height:844});
 const entry={id:'70000000-0000-4000-8000-000000000007',store_id:STORE,source:'manual',direction:'income',counterparty:'Cliente teste',amount:100,status:'pending',description:'Serviço',occurred_on:'2026-12-22',created_at:new Date().toISOString()};
 const requests:any[]=[];
 await page.route('**/rest/v1/food_financial_entries?**',r=>r.fulfill({json:[entry]}));
 await page.route('**/rest/v1/rpc/food_receive_manual_income_v1',async r=>{
   requests.push(r.request().postDataJSON());
   entry.amount=70;entry.id='80000000-0000-4000-8000-000000000008';
   await r.fulfill({json:entry.id});
 });
 await page.goto('/admin/financeiro');
 await page.getByRole('button',{name:/Caderneta · A receber/}).click();
 const form=page.locator('form').filter({has:page.getByRole('button',{name:'Confirmar recebimento'})});
 await form.locator('input[name=amount]').fill('30');
 await form.locator('select[name=method]').selectOption('pix');
 await form.getByRole('button').click();
 await expect(page.getByText(/Saldo do filtro.*70,00/)).toBeVisible();
 expect(requests).toEqual([expect.objectContaining({p_store:STORE,p_received:30,p_expected:100,p_method:'pix',p_entry:'70000000-0000-4000-8000-000000000007'})]);
});

import {test,expect} from '@playwright/test';
import {mockBackend,STORE,PRODUCT,ORG} from './fixtures';
for(const width of [320,390,768,1366])test(`combo próprio em ${width}px mantém composição e usa apenas ofertas da loja`,async({page})=>{
 await page.setViewportSize({width,height:900});await mockBackend(page,{auth:true,enabled:true});
 const writes:unknown[]=[];
 await page.route('**/food_module_offers?**',r=>r.fulfill({json:[{id:PRODUCT,store_id:STORE,organization_id:ORG,name:'Lembrança fictícia',kind:'printing3d',active:true,published:true,price_cents:1000,max_quantity:100,lead_hours:24,ready_now:false},{id:'f0000000-0000-4000-8000-000000000001',store_id:'f0000000-0000-4000-8000-000000000002',name:'Outro negócio',kind:'service',active:true,published:true,price_cents:999}]}));
 await page.route('**/food_module_catalog_sources?**',r=>r.fulfill({json:[]}));
 await page.route('**/rpc/food_evolution_command_v1',r=>{writes.push(r.request().postDataJSON());return r.fulfill({json:{id:PRODUCT}})});
 await page.goto('/admin/modulos');await page.getByRole('button',{name:'Combos',exact:true}).click();
 const panel=page.locator('section').filter({has:page.getByRole('heading',{name:'Combo da própria loja',exact:true})}).last();
 await expect(panel).toBeVisible();await expect(panel).not.toContainText('Outro negócio');
 await panel.getByLabel('Nome do combo',{exact:true}).fill('Festa fictícia');
 await panel.getByRole('checkbox',{name:/Lembrança fictícia/}).check();await panel.getByLabel('Quantidade',{exact:true}).fill('10');
 await panel.getByLabel('Desconto deste componente (%)',{exact:true}).fill('10');
 await expect(panel).toContainText('90,00');await panel.getByRole('button',{name:'Salvar versão para revisar',exact:true}).click();
 await expect.poll(()=>writes.length).toBe(1);
 expect(writes[0]).toMatchObject({p_store:STORE,p_action:'own_combo_save',p_data:{name:'Festa fictícia',items:[{offer_id:PRODUCT,quantity:10,discount_bps:1000}]}});
 expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});

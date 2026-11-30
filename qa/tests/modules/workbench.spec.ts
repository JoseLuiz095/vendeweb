import {test,expect,type Page} from '@playwright/test';
import {mockBackend,STORE} from './fixtures';
async function services(page:Page){
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'services'},legacy:false,can_initialize:false,modules:[{code:'clients',effective:true},{code:'appointments',effective:true}]}}));
 await page.goto('/admin');
 return page.getByRole('region',{name:'Rotinas e ferramentas'});
}
test('ferramentas permitem fixar, filtrar e recuperar atalhos após recarregar',async({page})=>{
 await page.setViewportSize({width:390,height:850});const hub=await services(page);
 await hub.getByLabel('Buscar ferramenta').fill('preco');await expect(hub.getByRole('link')).toHaveCount(1);
 await hub.getByRole('button',{name:'Fixar Preços e disponibilidade',exact:true}).click();
 await hub.getByLabel('Buscar ferramenta').clear();await hub.getByRole('button',{name:'Fixados (1)',exact:true}).click();
 await expect(hub.getByRole('link')).toHaveCount(1);await expect(hub.getByRole('link')).toHaveAttribute('href','/admin/produtos');
 await page.reload();const restored=page.getByRole('region',{name:'Rotinas e ferramentas'});
 await restored.getByRole('button',{name:'Fixados (1)',exact:true}).click();
 await expect(restored.getByRole('button',{name:'Desafixar Preços e disponibilidade',exact:true})).toHaveAttribute('aria-pressed','true');
 await restored.getByRole('button',{name:'Desafixar Preços e disponibilidade',exact:true}).click();
 await expect(restored.getByRole('button',{name:'Fixados (1)',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('categoria combina com busca e limpar retorna às ferramentas permitidas',async({page})=>{
 const hub=await services(page);
 await hub.getByRole('button',{name:'Gestão da loja',exact:true}).click();
 await expect(hub.getByRole('link',{name:/Agenda/})).toHaveCount(0);
 await hub.getByLabel('Buscar ferramenta').fill('agenda');
 await expect(hub.getByRole('status')).toContainText('Nenhuma ferramenta');
 await hub.getByRole('button',{name:'Limpar busca',exact:true}).click();
 await expect(hub.getByRole('link',{name:'Agenda Organizar atendimentos',exact:true})).toBeVisible();
});
test('módulos indisponíveis não viram atalhos fixados por preferência antiga',async({page})=>{
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'retail'},legacy:false,can_initialize:false,modules:[]}}));
 await page.goto('/admin');const hub=page.getByRole('region',{name:'Rotinas e ferramentas'});
 await expect(hub.getByRole('heading',{name:'Sua loja, em movimento'})).toBeVisible();
 await expect(hub.getByRole('button',{name:'Atendimentos e projetos',exact:true})).toHaveCount(0);
 await expect(hub.getByRole('link',{name:/Agenda|Campanhas/})).toHaveCount(0);
});


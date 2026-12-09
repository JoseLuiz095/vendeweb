import {test,expect} from '@playwright/test';
import {mockBackend,STORE} from './fixtures';

for(const width of [320,390,1366]){
 test(`ajuda contextual preserva a tela e o foco em ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await mockBackend(page,{auth:true});
  await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'retail'},legacy:false,can_initialize:false,modules:[]}}));
  await page.goto('/admin/produtos');
  const trigger=page.getByRole('button',{name:'Como usar esta tela'});
  await trigger.click();
  const dialog=page.getByRole('dialog',{name:'Organize sua vitrine'});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Escolha Novo produto para cadastrar uma oferta.')).toBeVisible();
  await expect(dialog.getByRole('link',{name:'Perguntar ao assistente'})).toBeVisible();
  expect(await dialog.evaluate(el=>el.getBoundingClientRect().width<=innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(/\/admin\/produtos$/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}

test('atalhos móveis não oferecem ferramentas sem módulos ativos',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'nutrition'},legacy:false,can_initialize:false,modules:[]}}));
 await page.goto('/admin');
 const dock=page.getByRole('navigation',{name:'Atalhos rápidos do negócio'});
 await expect(dock.getByRole('link',{name:'Hoje',exact:true})).toBeVisible();
 await expect(dock.getByRole('link',{name:'Agenda',exact:true})).toHaveCount(0);
 await expect(dock.getByRole('link',{name:'Pacientes',exact:true})).toHaveCount(0);
 await expect(dock.getByRole('button',{name:'Menu completo',exact:true})).toBeVisible();
});

test('abas de atendimento atualizam o atalho ativo sem confundir agenda com clientes',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:'services'},legacy:false,can_initialize:false,modules:[{code:'clients',effective:true},{code:'appointments',effective:true}]}}));
 await page.goto('/admin/operacao?tab=appointments');
 const dock=page.getByRole('navigation',{name:'Atalhos rápidos do negócio'});
 const tabs=page.getByRole('navigation',{name:'Operação por módulo'});
 await expect(tabs.getByRole('button',{name:'Agenda',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(dock.getByRole('link',{name:'Agenda',exact:true})).toHaveAttribute('aria-current','page');
 await expect(dock.getByRole('link',{name:'Clientes',exact:true})).not.toHaveAttribute('aria-current','page');
 await tabs.getByRole('button',{name:'Clientes',exact:true}).click();
 await expect(page).toHaveURL(/tab=clients/);
 await expect(dock.getByRole('link',{name:'Clientes',exact:true})).toHaveAttribute('aria-current','page');
 await expect(dock.getByRole('link',{name:'Agenda',exact:true})).not.toHaveAttribute('aria-current','page');
});

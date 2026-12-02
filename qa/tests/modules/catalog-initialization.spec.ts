import { test,expect } from '@playwright/test';
import { mockBackend,store,snapshot } from './fixtures';

for(const width of [390,1366]){
 for(const [segment,offering] of [['retail','Roupas, Acessórios'],['florist','Buquês, Plantas'],['food','Pratos, Bebidas'],['printing3d','Chaveiros, Peças']] as const){
  test(`${width}px: cadastro prepara categorias para ${segment}`,async({page})=>{
   await page.setViewportSize({width,height:900});await mockBackend(page);
   await page.goto(`/cadastro?segment=${segment}`);
   await page.getByRole('textbox',{name:'O que você pretende vender?'}).fill(offering);
   await expect(page.getByRole('textbox',{name:/^Categorias iniciais/})).toHaveValue(offering);
   await page.getByRole('textbox',{name:/^Categorias iniciais/}).fill('Minha categoria, Outra categoria');
   await expect(page.getByRole('textbox',{name:/^Categorias iniciais/})).toHaveValue('Minha categoria, Outra categoria');
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
 }
 test(`${width}px: loja existente revisa padrão sem alterar personalização`,async({page})=>{
  await page.setViewportSize({width,height:900});const backend=await mockBackend(page,{auth:true});
  await page.route('**/rest/v1/food_stores?**',route=>route.fulfill({json:[{...store,visual_theme:{businessSegment:'retail'}}]}));
  await page.route('**/rest/v1/food_categories?**',route=>route.fulfill({json:[...snapshot.categories,{id:'10000000-0000-4000-8000-000000000002',store_id:store.id,name:'Lanches',slug:'lanches',active:true,sort_order:20}]}));
  await page.goto('/admin/categorias');
  await expect(page.getByRole('heading',{name:'Confira as categorias do seu negócio'})).toBeVisible();
  await page.getByRole('button',{name:'Revisar Lanches',exact:true}).click();
  await expect(page.locator('input[name="name"]')).toHaveValue('Lanches');
  expect(backend.writes.filter(write=>/food_categories$/.test(write.url))).toHaveLength(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}

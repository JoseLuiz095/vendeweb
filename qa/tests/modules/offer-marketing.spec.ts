import {test,expect,type Page} from '@playwright/test';
import {mockBackend,STORE} from './fixtures';
async function catalog(page:Page,enabled=true){
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',route=>route.fulfill({json:{profile:{store_id:STORE,primary_segment:'retail'},legacy:false,modules:[{code:'creator',effective:enabled}]}}));
 await page.route('**/rpc/food_business_operate',route=>route.fulfill({json:{items:[]}}));
 await page.goto('/admin/produtos');
 await expect(page.getByRole('heading',{name:'Catálogo',exact:true})).toBeVisible();
}
for(const width of [320,390,768,1366])test(`divulgação deriva do produto e exige revisão em ${width}px`,async({page})=>{
 const errors:string[]=[],writes:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(request.method()==='POST'&&/instagram|facebook|food_public_checkout|food_modules_command/.test(request.url()))writes.push(request.url());});
 await page.setViewportSize({width,height:900});await catalog(page);
 const card=page.locator('.products-mobile-card').filter({hasText:'Brigadeiro teste'});
 await expect(card).toBeVisible();
 const more=card.locator('.vw-compact-actions');
 await expect(more.locator('.vw-compact-actions__trigger')).toHaveAttribute('aria-expanded','false');
 await more.locator('.vw-compact-actions__trigger').click();
 await card.getByRole('button',{name:'Divulgar Brigadeiro teste',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Divulgar oferta da loja',exact:true});
 await expect(dialog).toBeVisible();await expect(dialog.getByRole('img',{name:'Prévia Feed de Brigadeiro teste',exact:true})).toBeVisible();
 await expect(dialog.getByLabel('Legenda',{exact:true})).toHaveValue(/Brigadeiro teste/);
 await expect(dialog.getByRole('link',{name:'Baixar imagem',exact:true})).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'Copiar legenda',exact:true})).toBeDisabled();
 await dialog.getByLabel('Formato',{exact:true}).selectOption('story');
 const preview=dialog.getByRole('img',{name:'Prévia Story de Brigadeiro teste',exact:true});await expect(preview).toBeVisible();
 expect(await preview.evaluate((img:HTMLImageElement)=>[img.naturalWidth,img.naturalHeight])).toEqual([1080,1920]);
 await dialog.getByRole('checkbox',{name:/Tenho autorização/}).check();await dialog.getByRole('checkbox',{name:/Conferi imagem/}).check();
 await expect(dialog.getByRole('link',{name:'Baixar imagem',exact:true})).toHaveAttribute('download',/story\.png$/);
 await expect(dialog.getByRole('button',{name:'Copiar legenda',exact:true})).toBeEnabled();
 await dialog.getByLabel('Legenda',{exact:true}).fill('Texto revisado pelo lojista');await expect(dialog.getByRole('button',{name:'Copiar legenda',exact:true})).toBeDisabled();
 await dialog.getByText('Campanhas, métricas e Instagram',{exact:true}).click();await expect(dialog).toContainText('Não há acompanhamento nas páginas seguintes nem atribuição de pedidos');
 expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true);expect(writes).toEqual([]);expect(errors).toEqual([]);
 await dialog.getByRole('button',{name:'Fechar painel',exact:true}).click();await expect(dialog).toHaveCount(0);
});
test('divulgação opcional não aparece quando o módulo está desabilitado',async({page})=>{
 await catalog(page,false);
 const card=page.locator('.products-mobile-card').filter({hasText:'Brigadeiro teste'});
 await card.locator('.vw-compact-actions__trigger').click();
 await expect(card.getByRole('button',{name:'Divulgar Brigadeiro teste',exact:true})).toHaveCount(0);
});

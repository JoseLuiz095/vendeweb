import {test,expect} from '@playwright/test';
import {mockBackend,STORE} from './fixtures';
const profiles=[['food','Cardápio'],['confectionery','Doces e encomendas'],['retail','Produtos'],['services','Serviços à venda'],['florist','Flores e presentes'],['rentals','Catálogo para locação'],['personal','Consultorias e serviços'],['nutrition','Consultas e pacotes'],['creator','Produtos e parcerias'],['printing3d','Catálogo de peças'],['fitness','Minha loja']];
for(const [segment,label] of profiles)test(`menu essencial e completo: ${segment}`,async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:844});
 await mockBackend(page,{auth:true});
 await page.route('**/rpc/food_business_status',r=>r.fulfill({json:{profile:{store_id:STORE,primary_segment:segment},legacy:false,can_initialize:false,modules:['clients','appointments','creator','rentals'].map(code=>({code,effective:true}))}}));
 await page.goto('/admin');
 await page.getByRole('button',{name:segment==='printing3d'?'Menu completo da oficina':'Abrir menu',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'Navegação do negócio'});
 await expect(nav.getByRole('link',{name:label,exact:true})).toBeHidden();
 await expect(page.getByLabel('Buscar no menu')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Mostrar menu completo',exact:true})).toHaveCount(0);
 // Radix unmounts closed content: select the segment's catalog folder by its title.
 const folderLabels:Record<string,string>={food:'Cardápio e estoque',confectionery:'Doces e produção',retail:'Produtos e estoque',services:'Serviços à venda',florist:'Flores e presentes',rentals:'Catálogo de locação',personal:'Consultorias à venda',nutrition:'Consultas e pacotes',creator:'Ofertas e parcerias',printing3d:'Vendas',fitness:'Gestão e ferramentas'};
 const trigger=nav.getByRole('button',{name:folderLabels[segment],exact:true});
 await trigger.focus();await page.keyboard.press('Enter');
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 if(segment==='food')await page.screenshot({path:testInfo.outputPath('menu-pastas.png')});
 await expect(nav.getByRole('link',{name:label,exact:true})).toBeVisible();
 await trigger.click();await expect(trigger).toHaveAttribute('aria-expanded','false');
 await expect(nav.getByRole('link',{name:label,exact:true})).toBeHidden();
 await trigger.focus();await page.keyboard.press('Enter');
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 await expect(nav.getByRole('link',{name:label,exact:true})).toBeVisible();
 await nav.getByRole('link',{name:label,exact:true}).click();
 await page.getByRole('button',{name:segment==='printing3d'?'Menu completo da oficina':'Abrir menu',exact:true}).click();

 await expect(nav.getByRole('link',{name:label,exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

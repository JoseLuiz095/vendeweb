import {test,expect,type Page} from '@playwright/test';
import {mockBackend,STORE,PRODUCT,USER,snapshot,product} from './fixtures';

const SESSION='c0000000-0000-4000-8000-000000000001';
const now='2026-12-02T18:00:00Z';
const base={id:SESSION,state:'bot',revision:0,summary:'',assignedTo:null,messages:[] as any[]};
async function supportMock(page:Page){
 const attempts:any[]=[];let result={...base,messages:[] as any[]};
 await page.route('**/functions/v1/food-customer-support',async route=>{
  const body=route.request().postDataJSON();attempts.push(body);
  if(body.action==='send'){
   if(attempts.filter(item=>item.action==='send').length===1)return route.fulfill({status:503,json:{error:'Falha simulada'}});
   result={...result,revision:result.revision+1,messages:[...result.messages,{id:'msg',sender:'customer',body:body.message,createdAt:now}]};
  }
  if(body.action==='human')result={...result,state:'waiting'};
  return route.fulfill({json:result});
 });
 return attempts;
}
for(const width of [390,1366])test(`cliente conversa, repete envio e revisa carrinho em ${width}px`,async({page})=>{
 const {writes}=await mockBackend(page);const attempts=await supportMock(page);
 await page.setViewportSize({width,height:844});
 await page.addInitScript(({STORE,PRODUCT})=>{localStorage.setItem(`foodservice_cart_v1:${STORE}`,JSON.stringify([{id:`${PRODUCT}|base`,productId:PRODUCT,productName:'Brigadeiro teste',imageUrl:'',unitPrice:10,quantity:2,options:[]}]));},{STORE,PRODUCT});
 await page.goto('/doce-lua');
 await page.getByRole('button',{name:'Conversar com Doce Lua'}).click();
 const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading',{name:'Converse com Doce Lua'})).toBeVisible();
 await expect(dialog.getByRole('heading',{name:'Seu pedido em preparação'})).toBeVisible();
 await expect(dialog.getByText('2 × Brigadeiro teste')).toBeVisible();
 await page.getByLabel('Sua mensagem',{exact:true}).fill('Gostaria de duas unidades');
 await dialog.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(dialog.getByRole('alert')).toContainText('envio não foi confirmado');
 await dialog.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(dialog.getByText('Gostaria de duas unidades',{exact:true})).toBeVisible();
 const sends=attempts.filter(item=>item.action==='send');expect(sends).toHaveLength(2);expect(sends[0].requestId).toBe(sends[1].requestId);
 expect(sends[0].token).toMatch(/^[A-Za-z0-9_-]{43}$/);expect(page.url()).not.toContain(sends[0].token);
 await dialog.getByRole('button',{name:'Quero falar com a loja'}).click();
 await expect(dialog.getByText('Aguardando a loja',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'Revisar e confirmar pedido'}).click();
 await expect(dialog.getByRole('heading',{name:'Continue seu pedido'})).toBeVisible();
 expect(writes.filter(item=>item.url.endsWith('/food-public-checkout'))).toHaveLength(0);
 expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true);
});

test('lojista assume, responde, devolve e publica orientação revisada',async({page})=>{
 await mockBackend(page,{auth:true});await page.setViewportSize({width:390,height:844});
 let thread={...base,state:'waiting',summary:'Cliente quer conhecer os produtos',messages:[{id:'m1',sender:'customer',body:'Olá, loja',createdAt:now}]};
 const actions:any[]=[];let knowledge:any[]=[];
 await page.route('**/functions/v1/food-customer-support',route=>{
  const body=route.request().postDataJSON();actions.push(body);
  if(body.action==='inbox')return route.fulfill({json:[{id:SESSION,state:thread.state,summary:thread.summary,assigned_to:thread.assignedTo,updated_at:now,unread:1}]});
  if(body.action==='take')thread={...thread,state:'human',assignedTo:USER as any};
  if(body.action==='resume')thread={...thread,state:'bot',assignedTo:null};
  if(body.action==='staff_send')thread={...thread,messages:[...thread.messages,{id:'m2',sender:'store',body:body.message,createdAt:now}]};
  if(body.action==='knowledge')return route.fulfill({json:knowledge});
  if(body.action==='save_knowledge'){knowledge=[{id:SESSION,title:body.payload.title,body:body.message,visibility:body.payload.visibility,status:'draft',reviewed_at:null,updated_at:now}];return route.fulfill({json:{id:SESSION}});}
  if(body.action==='publish_knowledge'){knowledge[0].status='published';knowledge[0].reviewed_at=now;return route.fulfill({json:{id:SESSION}});}
  return route.fulfill({json:thread});
 });
 await page.goto('/admin/atendimento');await expect(page.getByRole('heading',{name:'Atendimento',exact:true})).toBeVisible();
 await page.getByRole('button',{name:/Cliente · c0000000/}).click();
 await expect(page.getByLabel('Responder como loja')).toBeDisabled();
 await page.getByRole('button',{name:'Assumir atendimento'}).click();
 await expect(page.getByText('A automação fica pausada enquanto você estiver responsável.')).toBeVisible();
 await page.getByLabel('Responder como loja').fill('Posso ajudar com os produtos.');await page.getByRole('button',{name:'Enviar resposta'}).click();
 await expect(page.getByText('Posso ajudar com os produtos.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Devolver ao automático'}).click();await expect(page.getByLabel('Responder como loja')).toBeDisabled();
 await page.getByRole('button',{name:'Conhecimento da loja'}).click();
 await page.getByLabel('Título',{exact:true}).fill('Retirada');await page.getByLabel('Informação conferida').fill('Confira o ponto de retirada na finalização.');
 await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Público · Rascunho')).toBeVisible();
 expect(actions.filter(item=>item.action==='publish_knowledge')).toHaveLength(0);
 await page.getByRole('button',{name:'Revisar para publicar'}).click();await page.getByRole('button',{name:'Conferi o conteúdo · publicar'}).click();
 await expect(page.getByText('Público · Publicado')).toBeVisible();expect(actions.find(item=>item.action==='publish_knowledge').payload.updatedAt).toBe(now);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('consulta pedido apenas por link privado válido e mostra status do sistema',async({page})=>{
 await mockBackend(page);const actions:any[]=[];
 await page.route('**/functions/v1/food-customer-support',route=>{
  const body=route.request().postDataJSON();actions.push(body);
  return route.fulfill({json:{...base,orders:body.action==='order_status'?[{id:'pedido-verificado',number:42,status:'preparing',paymentStatus:'paid',total:25,scheduledFor:null}]:[]}});
 });
 await page.goto('/doce-lua');await page.getByRole('button',{name:'Conversar com Doce Lua'}).click();
 const dialog=page.getByRole('dialog');await dialog.getByText('Acompanhar um pedido',{exact:true}).click();
 const input=dialog.getByLabel('Link privado do pedido');await expect(input).toHaveAttribute('type','password');
 await input.fill(`https://outro-site.example/conversa/pedido#${'b'.repeat(43)}`);await dialog.getByRole('button',{name:'Consultar este pedido'}).click();
 await expect(dialog.getByRole('alert')).toContainText('link privado válido');expect(actions.some(item=>item.action==='order_status')).toBe(false);
 await input.fill(`https://www.vendeweb.com.br/conversa/pedido#${'b'.repeat(43)}`);await dialog.getByRole('button',{name:'Consultar este pedido'}).click();
 await expect(dialog.getByRole('region',{name:'Pedidos relacionados'})).toContainText('Pedido #42');
 await expect(dialog.getByText('Pagamento: Confirmado pelo sistema')).toBeVisible();
 await expect(input).toHaveValue('');expect(actions.find(item=>item.action==='order_status').orderToken).toBe('b'.repeat(43));
 expect(page.url()).not.toContain('b'.repeat(43));
});

test('link externo abre o chat e permite preparar o pedido pelo catálogo', async ({ page }) => {
  const { writes } = await mockBackend(page);
  await supportMock(page);
  await page.route('**/rpc/food_get_public_storefront_v1', route => route.fulfill({ json: { ...snapshot, products: [{ ...product, track_stock: false }] } }));
  await page.goto('/doce-lua?atendimento=1&canal=instagram');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Converse com Doce Lua' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Escolher produtos' }).click();
  await dialog.getByRole('searchbox', { name: 'Buscar pelo nome' }).fill('Brigadeiro');
  await expect(dialog.getByRole('region', { name: 'Produtos da loja' })).toContainText('Brigadeiro teste');
  const add = dialog.getByRole('button', { name: 'Adicionar Brigadeiro teste' });
  await add.click();
  await expect(dialog.getByRole('region', { name: 'Resumo do carrinho' })).toContainText('1 × Brigadeiro teste');
  expect(writes.filter(item => item.url.endsWith('/food-public-checkout'))).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Fechar atendimento' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/doce-lua$/);
});

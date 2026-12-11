import {expect,test,type Page} from '@playwright/test';
import {mockBackend,STORE,USER} from '../modules/fixtures';
const CLIENT='a1000000-0000-4000-8000-000000000001',STUDENT='a2000000-0000-4000-8000-000000000001',OFFER='a3000000-0000-4000-8000-000000000001',ORDER='a4000000-0000-4000-8000-000000000001',WORKOUT='a5000000-0000-4000-8000-000000000001';
const RENEWED_ORDER='a4000000-0000-4000-8000-000000000002';
const offer={id:OFFER,kind:'workout',name:'Ficha individual de teste',description:'Acompanhamento fictício',price_cents:14900,workout_id:WORKOUT,service_id:null,professional_user_id:USER,professional_name:'Personal de teste',professional_council:'CREF',professional_registration:'',published:true,delivery_mode:'personalized',delivery_terms:'Preparação após conferência de recebimento.'};
const workout={id:WORKOUT,title:'Versão aprovada para teste',level:'basic',source:'custom',status:'approved',approved_at:'2026-11-30T10:00:00Z',description:'Conteúdo fictício',professional:{user_id:USER,name:'Personal de teste',council:'CREF',registration:''},exercises:[{id:'exercise-1',position:1,name:'Movimento fictício',sets:2,repetitions:'8',rest_seconds:30,load_or_effort:'Conforme ficha',instructions:'Orientação de teste',alternative:'Alternativa de teste',day:'B',media_key:''}]};
const orderBase={id:ORDER,offer_id:OFFER,client_id:CLIENT,student_name:'Ana de teste',offer_name:offer.name,price_cents:14900,state:'pending',fulfillment_state:'awaiting_payment',snapshot:offer,origin:'assisted',created_at:'2026-11-30T10:00:00Z'};
async function owner(page:Page,{failDelivery=false,unlinked=false,renewal=false,pendingRenewal=false}={}){
 await mockBackend(page,{auth:true});let orders:any[]=renewal?[{...orderBase,state:'paid',fulfillment_state:'delivered'}]:[],drafts:any[]=[];
 if(pendingRenewal)orders.push({...orderBase,id:RENEWED_ORDER});
 const calls:{name:string;body:any}[]=[];
 await page.route('**/rest/v1/food_business_clients?*',r=>r.fulfill({json:[{id:CLIENT,name:'Ana de teste',active:true}]}));
 const responses:any={food_business_status:{profile:{store_id:STORE,primary_segment:'fitness'},legacy:false,modules:['clients','training','appointments'].map(code=>({code,effective:true}))},food_fitness_ensure_owner_training:{available:true,created:false},food_fitness_professional_areas_v1:{fitness:true,training:true,nutrition:false,needs_mfa:false},food_professional_authorized_students:[],food_fitness_list_workouts:[workout],food_fitness_list_students:{students:[{client_id:CLIENT,name:'Ana de teste'}]},food_fitness_status:{professionals:[],windows:[],blocks:[],terms:[],appointments:[]},food_fitness_offers_v1:[renewal?{...offer,price_cents:15900}:offer],food_fitness_nutrition_documents_v1:[]};
 for(const [name,value] of Object.entries(responses))await page.route(`**/rpc/${name}`,r=>r.fulfill({json:value}));
 await page.route('**/rpc/food_fitness_admin_orders_v1',r=>r.fulfill({json:orders}));
 await page.route('**/rpc/food_fitness_assisted_drafts_v1',r=>r.fulfill({json:drafts}));
 await page.route('**/rpc/food_fitness_assisted_sale_v1',r=>{const body=r.request().postDataJSON();calls.push({name:'sale',body});if(unlinked){drafts=[{id:'draft-1',client_id:CLIENT,client_name:'Ana de teste',offer_id:OFFER,offer_name:offer.name,price_cents:14900,request_id:body.p_request}];return r.fulfill({json:{id:'draft-1',order_id:null,status:'account_pending'}})}const newOrder=renewal?{...orderBase,id:RENEWED_ORDER,price_cents:15900}:orderBase;orders=[...orders,newOrder];return r.fulfill({json:{id:'sale-1',order_id:newOrder.id,status:'registered'}})});
 await page.route('**/rpc/food_fitness_confirm_order_v1',r=>{const body=r.request().postDataJSON();calls.push({name:'confirm',body});orders=orders.map(o=>({...o,state:'paid',fulfillment_state:'review_pending'}));return r.fulfill({json:{id:ORDER,state:'paid'}})});
 await page.route('**/rpc/food_fitness_deliver_order_workout_v1',r=>{const body=r.request().postDataJSON();calls.push({name:'deliver',body});if(failDelivery)return r.fulfill({status:403,json:{message:'Autorização retirada. Entrega não confirmada.'}});orders=orders.map(o=>({...o,fulfillment_state:'delivered',delivered_workout_id:WORKOUT,delivered_at:'2026-11-30T11:00:00Z'}));return r.fulfill({json:{id:ORDER,workout_id:WORKOUT,state:'delivered'}})});
 return calls;
}
async function createAssisted(page:Page){
 await page.goto('/admin/pedidos?sale=new');await page.getByRole('combobox',{name:'Para quem?',exact:true}).selectOption(CLIENT);await page.getByRole('combobox',{name:'O que foi vendido?',exact:true}).selectOption(OFFER);await page.getByRole('button',{name:'Registrar venda e ver próximo passo',exact:true}).click();
}
for(const width of [320,390,768,1366])test(`guided assisted sale preserves person from payment to delivery at ${width}px`,async({page},info)=>{
 await page.setViewportSize({width,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const calls=await owner(page);await createAssisted(page);
 const detail=page.getByRole('region',{name:'Conferência da contratação'});await expect(detail).toContainText('Ana de teste');await expect(detail.getByRole('button',{name:'Confirmar recebimento com segurança'})).toBeDisabled();await detail.getByRole('checkbox',{name:/Identifiquei no extrato/}).check();await detail.getByRole('button',{name:'Confirmar recebimento com segurança'}).click();await expect(detail).toContainText('Conteúdo em preparação');await detail.getByRole('button',{name:'Preparar e revisar nesta contratação'}).click();
 const deliver=detail.getByRole('button',{name:'Disponibilizar esta versão para Ana de teste',exact:true});await expect(deliver).toBeDisabled();await detail.getByRole('checkbox',{name:/Revisei esta versão/}).check();await deliver.click();await expect(detail.getByText('Entrega concluída',{exact:true}).first()).toBeVisible();expect(calls.filter(c=>c.name==='sale')).toHaveLength(1);expect(calls.find(c=>c.name==='sale')?.body.p_client).toBe(CLIENT);expect(calls.find(c=>c.name==='deliver')?.body).toMatchObject({p_store:STORE,p_order:ORDER,p_workout:WORKOUT,p_reviewed:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();expect(errors).toEqual([]);await page.screenshot({path:info.outputPath(`delivery-${width}.png`),fullPage:true});
});
test('unlinked assisted sale stays draft without a payment or delivery claim',async({page})=>{
 const calls=await owner(page,{unlinked:true});await createAssisted(page);await expect(page.getByRole('status')).toContainText('Rascunho salvo');await expect(page.getByText('Vendas aguardando entrada ou autorização')).toBeVisible();await expect(page.getByRole('button',{name:'Confirmar recebimento com segurança'})).toHaveCount(0);expect(calls.filter(c=>c.name==='deliver'||c.name==='confirm')).toHaveLength(0);
});
test('rejected delivery keeps the selected person and does not claim availability',async({page})=>{
 await owner(page,{failDelivery:true});await createAssisted(page);const detail=page.getByRole('region',{name:'Conferência da contratação'});await detail.getByRole('checkbox',{name:/Identifiquei no extrato/}).check();await detail.getByRole('button',{name:'Confirmar recebimento com segurança'}).click();await detail.getByRole('button',{name:'Preparar e revisar nesta contratação'}).click();await detail.getByRole('checkbox',{name:/Revisei esta versão/}).check();await detail.getByRole('button',{name:'Disponibilizar esta versão para Ana de teste'}).click();await expect(detail.getByRole('alert')).toContainText('Autorização retirada');await expect(detail).toContainText('Destinatário: Ana de teste');await expect(page.getByText('Ficha disponibilizada à pessoa vinculada.',{exact:true})).toHaveCount(0);
});
test('renewal reviews the current offer and creates a separate pending sale',async({page})=>{
 const calls=await owner(page,{renewal:true});
 await page.goto('/admin/pedidos?contract='+ORDER);
 const detail=page.getByRole('region',{name:'Conferência da contratação'});
 await detail.getByRole('button',{name:'Renovar serviço'}).click();
 const form=page.getByRole('region',{name:'Venda assistida Fitness'});
 await expect(form.getByRole('combobox',{name:'Para quem?',exact:true})).toHaveValue(CLIENT);
 await expect(form.getByRole('combobox',{name:'O que foi vendido?',exact:true})).toHaveValue(OFFER);
 await expect(form.getByRole('option',{name:/159,00/})).toHaveCount(1);
 expect(calls).toHaveLength(0);
 await form.getByRole('button',{name:'Registrar renovação e ver próximo passo'}).click();
 await expect(page).toHaveURL(new RegExp(RENEWED_ORDER));
 await expect(detail.getByRole('checkbox',{name:/Identifiquei no extrato/})).toBeVisible();
 expect(calls.map(call=>call.name)).toEqual(['sale']);
 expect(calls[0].body).toMatchObject({p_store:STORE,p_client:CLIENT,p_offer:OFFER});
});
test('renewal reopens the existing pending sale for the same person and offer',async({page})=>{
 const calls=await owner(page,{renewal:true,pendingRenewal:true});
 await page.goto('/admin/pedidos?contract='+ORDER);
 const detail=page.getByRole('region',{name:'Conferência da contratação'});
 await detail.getByRole('button',{name:'Renovar serviço'}).click();
 await expect(page).toHaveURL(new RegExp(RENEWED_ORDER));
 await expect(detail.getByRole('checkbox',{name:/Identifiquei no extrato/})).toBeVisible();
 expect(calls).toHaveLength(0);
});
async function student(page:Page){
 let orders:any[]=[],delivered=false;let buys=0;
 await page.addInitScript(({STUDENT})=>{const exp=Math.floor(Date.now()/1000)+3600,encode=(x:unknown)=>btoa(JSON.stringify(x)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');const access_token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:STUDENT,session_id:'c1000000-0000-4000-8000-000000000001',role:'authenticated',aal:'aal1',exp})}.c2lnbmF0dXJl`;localStorage.setItem('foodservice.fitness.student.auth.v1',JSON.stringify({access_token,refresh_token:'test',expires_at:exp,expires_in:3600,token_type:'bearer',user:{id:STUDENT,phone:'+5527999991234',phone_confirmed_at:'2026-11-01',factors:[],aud:'authenticated',app_metadata:{},user_metadata:{}}}))},{STUDENT});
 await page.route('https://*.supabase.co/**',r=>{const p=new URL(r.request().url()).pathname;let result:any=[];
  if(p==='/auth/v1/user')result={id:STUDENT,phone:'+5527999991234',phone_confirmed_at:'2026-11-01',factors:[],aud:'authenticated',app_metadata:{},user_metadata:{}};
  else if(p.endsWith('/food_fitness_student_status_v1'))result={registered:true,store_id:STORE,client_id:CLIENT,name:'Ana de teste'};
  else if(p.endsWith('/food_fitness_student_session_v1'))result={authorized:true};
  else if(p.endsWith('/food_fitness_student_modules_v1'))result={training:true,nutrition:false,appointments:true};
  else if(p.endsWith('/food_fitness_student_workouts_v1'))result=delivered?[workout]:[];
  else if(p.endsWith('/food_fitness_offers_v1'))result=[offer];
  else if(p.endsWith('/food_fitness_nutrition_documents_v1'))result=[{id:'doc-1',title:'Ficha final de teste',status:'ready',author_name:'Nutricionista externa de teste',author_registration:'CRN informado',mime_type:'application/pdf',size_bytes:1024,original_name:'ficha.pdf',created_at:'2026-11-30T10:00:00Z',accepted_at:null,sha256:'a'.repeat(64),can_download:false}];
  else if(p.endsWith('/food_fitness_my_orders_v1'))result=orders;
  else if(p.endsWith('/food_fitness_pix_v1'))result={pix_key:'local-test@example.invalid',holder_name:'Teste sem pagamento real'};
  else if(p.endsWith('/food_fitness_student_authorize_professional'))result={active:true};
  else if(p.endsWith('/food_fitness_order_v1')){buys++;orders=[{...orderBase,origin:'site'}];result=orders[0]}
  return r.fulfill({json:result});
 });return {buys:()=>buys,paid:()=>{orders=orders.map(o=>({...o,state:'paid',fulfillment_state:'review_pending'}))},deliver:()=>{delivered=true;orders=orders.map(o=>({...o,fulfillment_state:'delivered'}))}};
}
for(const width of [320,390,768,1366])test(`student sees purchase, preparation and available workout at ${width}px`,async({page},info)=>{
 await page.setViewportSize({width,height:900});const backend=await student(page);await page.goto(`/fitness/${STORE}/treinos?oferta=${OFFER}&loja=%2Ffabriciofitness`);const buy=page.getByRole('button',{name:'Criar pedido e ver o Pix',exact:true});await expect(buy).toBeDisabled();await page.getByRole('checkbox',{name:/Autorizo Personal de teste/}).check();await buy.click();await expect(page.getByRole('heading',{name:'Minhas compras',exact:true})).toBeVisible();await expect(page.getByText('Aguardando conferência',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Copiar Pix'})).toBeVisible();expect(backend.buys()).toBe(1);
 await page.getByRole('link',{name:'Hoje',exact:true}).click();await expect(page.getByRole('heading',{name:'Olá, Ana de teste'})).toBeVisible();await expect(page.getByRole('link',{name:'Nutrição',exact:true})).toBeVisible();await expect(page.getByRole('link',{name:'Acompanhar minha compra'})).toBeVisible();backend.paid();await page.getByRole('button',{name:'Atualizar meu início'}).click();await expect(page.getByText('Conteúdo em preparação',{exact:true})).toBeVisible();await expect(page.getByRole('link',{name:'Começar ou continuar treino'})).toHaveCount(0);backend.deliver();await page.getByRole('button',{name:'Atualizar meu início'}).click();await expect(page.getByRole('link',{name:'Começar ou continuar treino'})).toBeVisible();await expect(page.getByRole('link',{name:'Voltar à minha loja'})).toHaveAttribute('href','/fabriciofitness');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();await page.screenshot({path:info.outputPath(`student-today-${width}.png`),fullPage:true});
});

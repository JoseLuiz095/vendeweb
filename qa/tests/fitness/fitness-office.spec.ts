import AxeBuilder from '@axe-core/playwright';
import {expect,test,type Page} from '@playwright/test';
import {mockBackend,STORE,USER} from '../modules/fixtures';
const CLIENT='a1000000-0000-4000-8000-000000000001',CONTRACT='b1000000-0000-4000-8000-000000000001';
async function office(page:Page,segment='fitness'){
 await mockBackend(page,{auth:true});
 const calls:{action:string;body:any}[]=[];let docs:any[]=[],failExpense=false;
 await page.route('**/rest/v1/food_business_clients?*',route=>route.fulfill({json:[{id:CLIENT,store_id:STORE,name:'Ana de teste',email:'ana@example.invalid',active:true}]}));
 await page.route('**/rpc/food_business_status',route=>route.fulfill({json:{profile:{store_id:STORE,primary_segment:segment},legacy:false,modules:['clients','training','appointments'].map(code=>({code,effective:true}))}}));
 await page.route('**/rpc/food_business_operate',route=>{const b=route.request().postDataJSON();calls.push({action:b.p_action,body:b});return route.fulfill({json:{items:b.p_action==='clients.list'?[{id:CLIENT,name:'Ana de teste',email:'ana@example.invalid',active:true}]:[]}})});
 for(const [path,json] of Object.entries({food_fitness_ensure_owner_training:{available:true,created:false},food_fitness_professional_areas_v1:{fitness:true,training:true,nutrition:false,needs_mfa:false},food_professional_authorized_students:[],food_fitness_list_workouts:[],food_fitness_list_students:{students:[]},food_fitness_status:{professionals:[],windows:[],blocks:[],terms:[],appointments:[]},food_fitness_admin_orders_v1:[{id:CONTRACT,client_id:CLIENT,student_name:'Ana de teste',offer_name:'Acompanhamento individual',state:'pending',fulfillment_state:'awaiting_payment',price_cents:15000,created_at:'2026-11-28T12:00:00Z'}],food_fitness_offers_catalog_v1:[],food_service_professional_staff:[],food_fitness_student_session_admin_list_v1:{students:[{client_id:CLIENT,name:'Ana de teste',session_active:false}]}}))await page.route(`**/rpc/${path}`,route=>route.fulfill({json}));
 await page.route('**/rest/v1/food_store_subscriptions?*',route=>route.fulfill({json:[{id:'s',store_id:STORE,plan_id:'p',status:'active',expires_at:null,started_at:'2026-11-01'}]}));
 await page.route('**/rest/v1/food_plans?*',route=>route.fulfill({json:[{id:'p',code:'PROFESSIONAL',name:'Teste',active:true}]}));
 await page.route('**/rest/v1/food_plan_features?*',route=>route.fulfill({json:[{plan_id:'p',feature_code:'finance',enabled:true}]}));
 await page.route('**/rest/v1/food_financial_entries?*',route=>{if(route.request().method()==='POST'){calls.push({action:'expense',body:route.request().postDataJSON()});if(failExpense)return route.fulfill({status:503,json:{message:'Falha simulada ao registrar despesa'}});return route.fulfill({json:[{...route.request().postDataJSON(),id:'expense',created_at:'2026-11-29'}]});}return route.fulfill({json:[{id:'product-sale',store_id:STORE,direction:'income',source:'order',order_id:'product-order',description:'Produto de teste',amount:40,occurred_on:'2026-11-29',status:'paid',document_type:'none',created_at:'2026-11-29'}]});});
 await page.route('**/rpc/food_financial_manual_create_v1',route=>{const body=route.request().postDataJSON();calls.push({action:'expense',body});if(failExpense)return route.fulfill({status:503,json:{message:'Falha simulada ao registrar despesa'}});return route.fulfill({json:[{...body.p_data,store_id:body.p_store,source:'manual',id:'expense',created_at:'2026-11-29'}]});});
 await page.route('**/rpc/food_fitness_nutrition_documents_v1',route=>route.fulfill({json:docs}));
 await page.route('**/rpc/food_fitness_nutrition_document_prepare_v1',route=>{const b=route.request().postDataJSON();calls.push({action:'prepare',body:b});docs=[{...b.p_data,id:b.p_id,status:'uploading',created_at:'2026-11-29T12:00:00Z',student_name:'Ana de teste',can_download:true}];return route.fulfill({json:{id:b.p_id,status:'uploading',object_path:`${STORE}/${USER}/${b.p_id}/original.pdf`}})});
 await page.route('**/storage/v1/object/food-fitness-nutrition-documents/**',route=>{calls.push({action:'upload',body:null});return route.fulfill({json:{Key:'original.pdf'}})});
 await page.route('**/rpc/food_fitness_nutrition_document_action_v1',route=>{const b=route.request().postDataJSON();calls.push({action:b.p_action,body:b});if(b.p_action==='publish')docs=docs.map(d=>({...d,status:'ready'}));return route.fulfill({json:docs[0]})});
 return {calls,failExpense:()=>{failExpense=true}};
}
for(const width of [320,390,768,1366])test(`integral Fitness office navigates and preserves drafts at ${width}px`,async({page},info)=>{
 await page.setViewportSize({width,height:900});const failures:string[]=[];page.on('pageerror',e=>failures.push(e.message));await office(page);await page.goto('/admin');
 await expect(page.getByTestId('fitness-office')).toBeVisible();await expect(page.getByRole('heading',{name:'Tudo pronto para o próximo atendimento?'})).toBeVisible();
 async function navigate(name:string){if(width<1050)await page.getByRole('button',{name:'Abrir menu',exact:true}).click();await page.getByRole('navigation',{name:'Navegação do negócio'}).getByRole('link',{name,exact:true}).click();}
 await navigate('Alunos e pacientes');await page.getByRole('button',{name:'Abrir atendimento',exact:true}).click();await expect(page.getByRole('heading',{name:'Ana de teste'})).toBeVisible();await page.getByRole('button',{name:'Fichas da nutricionista',exact:true}).click();await expect(page.getByRole('button',{name:'Anexar ficha final'})).toBeVisible();
 await navigate('Financeiro');await expect(page.getByRole('heading',{name:'Seu financeiro, sem trabalho duplicado'})).toBeVisible();await expect(page.getByText('R$ 150,00',{exact:true}).first()).toBeVisible();await page.getByRole('button',{name:'Registrar despesa',exact:true}).click();await page.getByRole('textbox',{name:'Descrição',exact:true}).fill('Aluguel de teste');
 await navigate('Contratações');await expect(page.getByRole('heading',{name:'Vendas e entregas'})).toBeVisible();await expect(page.getByText('Acesso por esta compra')).toBeVisible();await page.getByRole('button',{name:'Conferir recebimento',exact:true}).click();await expect(page.getByRole('button',{name:'Confirmar recebimento com segurança'})).toBeDisabled();
 await navigate('Financeiro');await expect(page.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('Aluguel de teste');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();expect(failures).toEqual([]);await page.screenshot({path:info.outputPath(`fitness-finance-${width}.png`),fullPage:true});
});
test('owner delivers immutable attributed original without granting native nutrition editing',async({page})=>{
 const {calls}=await office(page);await page.goto(`/admin/fitness/alimentacao?person=${CLIENT}`);await page.getByRole('button',{name:'Anexar ficha final'}).click();await page.getByRole('textbox',{name:'Título da ficha'}).fill('Ficha final de teste');await page.getByRole('textbox',{name:'Nutricionista autora'}).fill('Nutricionista externa de teste');await page.getByRole('textbox',{name:'CRN conforme o documento'}).fill('CRN informado 000');await page.getByLabel('Arquivo final (até 10 MB)').setInputFiles({name:'final.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nFicha final fictícia\n%%EOF')});await page.getByRole('checkbox',{name:/Recebi este arquivo final/}).check();await page.getByRole('button',{name:'Disponibilizar arquivo original'}).click();await expect(page.getByText('Arquivo final fornecido',{exact:true})).toBeVisible();const payload=calls.find(c=>c.action==='prepare')?.body.p_data;expect(payload.client_id).toBe(CLIENT);expect(payload.author_name).toBe('Nutricionista externa de teste');expect(payload.sha256).toMatch(/^[a-f0-9]{64}$/);expect(calls.filter(c=>c.action==='upload')).toHaveLength(1);expect(calls.filter(c=>c.action==='publish')).toHaveLength(1);await expect(page.getByRole('button',{name:'Novo rascunho alimentar'})).toHaveCount(0);
});
test('expense failure keeps draft and never claims success',async({page})=>{
 const backend=await office(page);backend.failExpense();await page.goto('/admin/financeiro');await page.getByRole('button',{name:'Registrar despesa',exact:true}).click();await page.getByRole('textbox',{name:'Descrição',exact:true}).fill('Aluguel de teste');await page.getByRole('spinbutton',{name:'Valor (R$)'}).fill('40');await page.getByRole('button',{name:'Registrar despesa',exact:true}).last().click();await expect(page.getByRole('alert')).toContainText('Falha simulada');await expect(page.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('Aluguel de teste');await expect(page.getByText('Despesa registrada. O histórico foi preservado.')).toHaveCount(0);
});
test('products retain their own flow and non-Fitness has no Fitness office',async({page})=>{
 await office(page);await page.goto('/admin/pedidos');
 await expect(page.getByRole('heading',{name:'Vendas e entregas',exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Consultar pedidos de produtos →',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Pedidos',exact:true,level:1})).toBeVisible();
 await page.getByRole('button',{name:/Conferir pagamentos/}).click();
 await expect(page).toHaveURL(url=>url.searchParams.get('workspace')==='products'&&url.searchParams.get('queue')==='payment');
 await expect(page.getByRole('heading',{name:'Recebimentos a conferir',exact:true})).toBeVisible();
 await expect(page.getByTestId('fitness-office')).toHaveCount(0);
 await page.getByRole('navigation',{name:'Navegação do negócio'}).getByRole('link',{name:'Financeiro',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Seu financeiro, sem trabalho duplicado',exact:true})).toBeVisible();
 await page.getByText('Documentos, categorias e outras ferramentas',{exact:true}).click();
 await page.getByRole('link',{name:'Abrir lançamentos detalhados da loja',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Financeiro',level:1,exact:true})).toBeVisible();
 await expect(page).toHaveURL(url=>url.searchParams.get('workspace')==='products');
 await expect(page.getByTestId('fitness-office')).toHaveCount(0);
 await office(page,'food');await page.goto('/admin');await expect(page.getByRole('region',{name:'Rotinas e ferramentas'})).toBeVisible();await expect(page.getByTestId('fitness-office')).toHaveCount(0);await expect(page.getByRole('navigation',{name:'Navegação do negócio'})).not.toContainText('Alunos e pacientes');
});

test('people older than the first 200 records remain reachable',async({page})=>{
 await office(page);const seen:number[]=[];
 await page.route('**/rest/v1/food_business_clients?*',route=>{const offset=Number(new URL(route.request().url()).searchParams.get('offset'));seen.push(offset);return route.fulfill({json:offset===0?Array.from({length:200},(_,i)=>({id:`person-${i}`,store_id:STORE,name:`Pessoa recente ${i}`,active:true})):[{id:CLIENT,store_id:STORE,name:'Pessoa antiga de teste',active:true}]});});
 await page.goto('/admin/fitness/pessoas');await page.getByRole('searchbox',{name:'Buscar pessoa'}).fill('Pessoa antiga');await expect(page.getByText('Pessoa antiga de teste',{exact:true})).toBeVisible();// Development StrictMode may replay the first load; both pages must be queried.
 expect([...new Set(seen)].sort((a,b)=>a-b)).toEqual([0,200]);
});

test('team session security has a usable MFA confirmation without relaxing the server guard',async({page})=>{
 await office(page);await page.route('**/rpc/food_fitness_student_session_admin_list_v1',route=>route.fulfill({status:403,json:{message:'FITNESS_ADMIN_MFA_REQUIRED'}}));
 await page.goto('/admin/fitness/equipe');await expect(page.getByRole('heading',{name:'Confirmação de segurança da conta',exact:true})).toBeVisible();
 await expect(page.getByText(/Valide o MFA/)).toBeVisible();
});

test('returning to a person preserves the selected dossier and unfinished document form',async({page})=>{
 await office(page);await page.goto(`/admin/fitness/pessoas?person=${CLIENT}`);await page.getByRole('button',{name:'Fichas da nutricionista',exact:true}).click();await page.getByRole('button',{name:'Anexar ficha final',exact:true}).click();await page.getByRole('textbox',{name:'Título da ficha'}).fill('Documento ainda não enviado');
 const nav=page.getByRole('navigation',{name:'Navegação do negócio'});await nav.getByRole('link',{name:'Financeiro',exact:true}).click();await expect(page.getByRole('heading',{name:'Seu financeiro, sem trabalho duplicado'})).toBeVisible();await nav.getByRole('link',{name:'Alunos e pacientes',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Ana de teste',exact:true})).toBeVisible();await expect(page.getByRole('textbox',{name:'Título da ficha'})).toHaveValue('Documento ainda não enviado');await expect(page.getByRole('textbox',{name:'Nutricionista autora'})).toBeVisible();
});

test('pilot shows account guidance and separates training and nutrition assessments', async ({page})=>{
 await office(page);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/admin');
 await page.getByRole('link',{name:'Cadastrar aluno',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Cadastro de aluno',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 await page.getByRole('button',{name:'Abrir atendimento',exact:true}).click();
 await expect(page.getByRole('link',{name:'Abrir portal de autorizações'})).toHaveAttribute('href', `/fitness/${STORE}/treinos#fitness-portal-authorizations`);
 await expect(page.getByRole('button',{name:'Avaliação de treino',exact:true})).toHaveCount(0);

 await page.route('**/rpc/food_fitness_professional_areas_v1', route=>route.fulfill({json:{fitness:true,training:true,nutrition:true,needs_mfa:false}}));
 await page.route('**/rpc/food_professional_authorized_students', route=>route.fulfill({json:['training','nutrition'].map(purpose=>({client_id:CLIENT,student_user_id:USER,name:'Ana de teste',purpose}))}));
 await page.getByRole('button',{name:'Atualizar',exact:true}).click();
 await page.getByRole('button',{name:'Avaliação de treino',exact:true}).click();
 await page.getByRole('button',{name:'Nova avaliação'}).click();
 await expect(page.getByRole('textbox',{name:'Título',exact:true})).toHaveValue('Avaliação de treino');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Avaliação nutricional',exact:true}).click();
 await page.getByRole('button',{name:'Nova avaliação'}).click();
 await expect(page.getByRole('textbox',{name:'Título',exact:true})).toHaveValue('Avaliação nutricional');
 await page.getByRole('button',{name:'Revisar para liberar'}).click();
 await expect(page.getByRole('checkbox',{name:/Revisei e quero liberar/})).toBeVisible();
});

test('a workout opened from a person stays scoped to that recipient and shows saved delivery',async({page})=>{
 await office(page);
 const workout='90000000-0000-4000-8000-000000000001';
 await page.route('**/rpc/food_professional_authorized_students',route=>route.fulfill({json:[{client_id:CLIENT,student_user_id:USER,name:'Ana de teste',purpose:'training'}]}));
 await page.route('**/rpc/food_fitness_list_workouts',route=>route.fulfill({json:[{id:workout,title:'Ficha de teste',level:'basic',source:'custom',status:'approved',description:'',approved_at:'2026-12-02',exercises:[]}]}));
 await page.route('**/rpc/food_fitness_list_students',route=>route.fulfill({json:{students:[{client_id:CLIENT,name:'Ana de teste'},{client_id:'90000000-0000-4000-8000-000000000002',name:'Outra pessoa'}]}}));
 await page.route('**/rest/v1/food_fitness_workout_assignments?*',route=>{
  const params=new URL(route.request().url()).searchParams;
  expect(params.get('store_id')).toBe(`eq.${STORE}`);
  expect(params.get('client_id')).toBe(`eq.${CLIENT}`);
  return route.fulfill({json:[{workout_id:workout}]});
 });
 await page.goto(`/admin/fitness/pessoas?person=${CLIENT}`);
 await page.getByRole('link',{name:'Ver fichas e modelos',exact:true}).click();
 await expect(page.getByText('Preparando treino para')).toContainText('Ana de teste');
 await expect(page.getByText('Entregue',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Atribuir ficha',exact:true})).toBeDisabled();
 await expect(page.getByRole('combobox',{name:'Aluno',exact:true})).toHaveCount(0);
});

for (const width of [320, 390, 1366]) test(`primeiro treino retoma atribuição e confirma sessão em ${width}px`, async ({page}, info) => {
 await office(page);
 await page.setViewportSize({width,height:900});
 const workout='90000000-0000-4000-8000-000000000031';
 const version='90000000-0000-4000-8000-000000000032';
 const student='90000000-0000-4000-8000-000000000033';
 let linked=false, approved=false, assigned=false, completed=false, copies=0, attempts=0;
 const model={id:workout,title:'Modelo Personal',level:'basic',source:'custom',status:'approved',description:'',exercises:[]};
 await page.route('**/rpc/food_fitness_list_workouts',route=>route.fulfill({json:[model,...(copies?[{...model,id:version,title:'Treino da Ana',status:approved?'approved':'draft'}]:[])]}));
 await page.route('**/rpc/food_fitness_list_students',route=>route.fulfill({json:{students:linked?[{client_id:CLIENT,name:'Ana de teste'}]:[]}}));
 await page.route('**/rpc/food_fitness_student_session_admin_list_v1',route=>route.fulfill({json:{students:linked?[{client_id:CLIENT,name:'Ana de teste'}]:[]}}));
 await page.route('**/rpc/food_professional_authorized_students',route=>route.fulfill({json:linked?[{client_id:CLIENT,student_user_id:student,name:'Ana de teste',purpose:'training'}]:[]}));
 await page.route('**/rpc/food_fitness_workout_revision_v1',route=>{copies++;return route.fulfill({json:{id:version}});});
 await page.route('**/rpc/food_fitness_approve_workout',route=>{approved=true;return route.fulfill({json:{id:version}});});
 await page.route('**/rest/v1/food_fitness_workout_assignments?*',route=>route.fulfill({json:assigned?[{workout_id:version}]:[]}));
 await page.route('**/rpc/food_fitness_assign_workout',route=>{
  expect(route.request().postDataJSON()).toEqual({p_store:STORE,p_workout:version,p_client:CLIENT});
  attempts++;
  if(attempts===1)return route.fulfill({status:503,json:{message:'Falha sintética ao atribuir'}});
  assigned=true;
  return route.fulfill({json:{assignment_id:version}});
 });
 await page.route('**/rpc/food_fitness_training_history_v1',route=>route.fulfill({json:[
  {workout_id:workout,status:'active',completed_at:null},
  ...(completed?[{workout_id:version,status:'completed',completed_at:'2026-12-21T14:00:00Z'}]:[]),
 ]}));

 await page.goto(`/admin/fitness/pessoas?person=${CLIENT}`);
 const start=Date.now();
 let actions=0;
 async function activate(role:'link'|'button',name:string){
  const control=page.getByRole(role,{name,exact:true});
  if(width===320){await control.focus();await page.keyboard.press('Enter');}
  else await control.click();
  actions++;
 }
 await activate('link','Ver fichas e modelos');
 await activate('button','Usar como modelo');
 await expect(page.getByRole('heading',{name:'Editar ficha'})).toBeVisible();
 await expect(page).toHaveURL(new RegExp(`ficha=${version}`));
 // Simula a retomada após interrupção e o vínculo feito pelo aluno.
 await page.reload();
 const journey=page.getByRole('region',{name:'Primeiro treino',exact:true});
 await expect(journey.getByText(/Vínculo da conta pendente/)).toBeVisible();
 await activate('button','Aprovar após revisão profissional');
 await expect(page.getByRole('button',{name:'Atribuir ficha',exact:true})).toBeDisabled();
 await expect(journey.getByText('Convite preparado para compartilhar.')).toBeVisible();
 await expect(journey.getByRole('link',{name:'Abrir WhatsApp'})).toHaveAttribute('href',/^https:\/\/wa\.me\//);
 linked=true;
 await page.reload();
 await expect(journey.getByText(/Conta vinculada/)).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());
 await activate('button','Atribuir ficha');
 await expect(page.getByRole('alert')).toContainText('Falha sintética ao atribuir');
 await expect(page.getByRole('button',{name:'Atribuir ficha',exact:true})).toBeEnabled();
 page.once('dialog',dialog=>dialog.accept());
 await activate('button','Atribuir ficha');
 await expect(journey.getByText('Treino disponível no portal.')).toBeVisible();
 const elapsed=Date.now()-start;
 expect(elapsed).toBeLessThan(180_000);
 await info.attach('medicao-sintetica', {body:JSON.stringify({width,elapsedMs:elapsed,actions,reloads:2,assignmentAttempts:attempts}),contentType:'application/json'});
 await expect(journey.getByText('Primeira sessão ainda sem registro de conclusão.')).toBeVisible();
 completed=true;
 await activate('button','Atualizar situação do treino');
 await expect(journey.getByText('Primeira sessão confirmada.')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
 linked=false;
 await page.reload();
 await expect(journey.getByText(/Vínculo da conta pendente/)).toBeVisible();
 await expect(journey.getByText('Treino disponível no portal.')).toHaveCount(0);
 expect(copies).toBe(1);
 expect(attempts).toBe(2);
});

test('medição da atribuição de um modelo a aluno autorizado',async({page},info)=>{
 await office(page);
 await page.setViewportSize({width:390,height:900});
 const baseline=process.env.FITNESS_COMPARE_BASELINE==='1';
 const model={id:'f1000000-0000-4000-8000-000000000001',title:'Modelo Personal',level:'basic',source:'custom',status:'approved',description:'',exercises:[{id:'ex-1',name:'Agachamento',day:'A',sets:3,repetitions:'10',rest_seconds:60,load_or_effort:'Leve',instructions:'Movimento controlado.',alternative:'Sentar e levantar.'}]};
 const revision={...model,id:'f1000000-0000-4000-8000-000000000002',title:'Treino de teste da Ana',status:'draft'};
 let copied=false,assigned=false;
 await page.route('**/rpc/food_fitness_list_students',r=>r.fulfill({json:{students:[{client_id:CLIENT,name:'Ana de teste'}]}}));
 await page.route('**/rpc/food_fitness_list_workouts',r=>r.fulfill({json:[
  model,...Array.from({length:20},(_,index)=>({...model,id:`extra-${index}`,title:`Ficha anterior ${index+1}`})),...(copied?[revision]:[]),
 ]}));
 await page.route('**/rpc/food_fitness_workout_revision_v1',r=>{copied=true;return r.fulfill({json:{id:revision.id}});});
 await page.route('**/rpc/food_fitness_save_workout',r=>r.fulfill({json:{id:revision.id}}));
 await page.route('**/rpc/food_fitness_approve_workout',r=>{revision.status='approved';return r.fulfill({json:{id:revision.id}});});
 await page.route('**/rpc/food_fitness_assign_workout',r=>{assigned=true;return r.fulfill({json:{assignment_id:revision.id}});});
 await page.route('**/rest/v1/food_fitness_workout_assignments?*',r=>r.fulfill({json:assigned?[{workout_id:revision.id}]:[]}));
 await page.goto(`/admin/fitness/pessoas?person=${CLIENT}`);
 await expect(page.getByRole('link',{name:'Ver fichas e modelos',exact:true})).toBeVisible();
 const start=Date.now();
 let actions=0;
 const click=async(locator:ReturnType<Page['locator']>)=>{await locator.click();actions++;};
 await click(page.getByRole('link',{name:'Ver fichas e modelos',exact:true}));
 const modelCard=page.locator('article').filter({has:page.getByRole('heading',{name:/Modelo Personal/})});
 await click(modelCard.getByRole('button',{name:'Usar como modelo',exact:true}));
 await click(page.getByRole('button',{name:'Salvar rascunho',exact:true}));
 if(baseline){
  await page.locator('.fitness-workouts input[type="search"]').fill(revision.title);
  actions++;
 }
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:/Treino de teste da Ana/})});
 await click(card.getByRole('button',{name:'Aprovar após revisão profissional',exact:true}));
 page.once('dialog',async dialog=>{actions++;await dialog.accept();});
 await click(card.getByRole('button',{name:'Atribuir ficha',exact:true}));
 await expect(card.getByText('Entregue',{exact:true})).toBeVisible();
 const sample={baseline,elapsedMs:Date.now()-start,actions};
 expect(sample.elapsedMs).toBeLessThan(180_000);
 console.log(`Medição Fitness ${JSON.stringify(sample)}`);
 await info.attach('medicao-modelo', {body:JSON.stringify(sample),contentType:'application/json'});
});

test('busca rápida, WhatsApp e dock com Treinos agilizam a rotina mobile em 390px',async({page})=>{
 await office(page);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/admin');
 const dock=page.getByRole('navigation',{name:'Atalhos Fitness'});
 await expect(dock.getByRole('link',{name:'Treinos',exact:true})).toHaveAttribute('href','/admin/fitness/treinos');
 await page.getByRole('button',{name:/Busca rápida/}).click();
 const dialog=page.getByRole('dialog',{name:'Ação e busca rápida'});
 await expect(dialog).toBeVisible();
 await dialog.getByLabel('Buscar aluno, ficha ou atalho').fill('Ana');
 await dialog.getByRole('link',{name:/Ana de teste/}).click();
 await expect(page.getByRole('heading',{name:'Ana de teste',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Enviar link no WhatsApp',exact:true})).toHaveAttribute('href',/^https:\/\/wa\.me\/\?text=/);
 await expect(page.getByRole('button',{name:'Copiar link do portal',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('oculta revisões futuras sem alerta vermelho quando RPC de 02/12 ainda não existe (PGRST202)',async({page})=>{
 await office(page);
 await page.route('**/rpc/food_fitness_review_followups_v1',route=>route.fulfill({status:404,json:{code:'PGRST202',details:'PGRST202',message:'Could not find the function public.food_fitness_review_followups_v1(p_store) in the schema cache'}}));
 await page.goto('/admin/fitness/atendimentos');
 await expect(page.getByRole('heading',{name:'Atendimentos e acompanhamento',exact:true})).toBeVisible();
 await expect(page.getByRole('alert')).toHaveCount(0);
});

test('cadastro salva uma vez e abre o treino contextualizado',async({page})=>{
 await office(page);
 const rpc='**/rpc/food_business_operate';
 const clientIds=new Set<string>();
 let attempts=0;
 await page.route(rpc,route=>{
  const body=route.request().postDataJSON();
  if(body.p_action!=='clients.save')return route.fallback();
  clientIds.add(body.p_data.id);
  attempts++;
  if(attempts===1)return route.fulfill({status:503,json:{message:'Resposta do cadastro perdida após gravar'}});
  return route.fulfill({json:{item:{id:body.p_data.id,store_id:STORE,name:'Pessoa de teste',active:true}}});
 });
 await page.goto('/admin');
 await page.getByRole('link',{name:'Cadastrar aluno',exact:true}).click();
 await page.getByRole('textbox',{name:'Nome',exact:true}).fill('Pessoa de teste');
 await page.getByRole('button',{name:'Salvar e preparar treino',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Resposta do cadastro perdida após gravar');
 await page.getByRole('button',{name:'Salvar e preparar treino',exact:true}).click();
 const [saved]=clientIds;
 expect(saved).toMatch(/^[0-9a-f-]{36}$/);
 await expect(page).toHaveURL(new RegExp('/admin/fitness/treinos\\?person='+saved+'&action=new'));
 await expect(page.getByRole('heading',{name:'Criar ficha de treino'})).toBeVisible();
 expect(clientIds.size).toBe(1);
 expect(attempts).toBe(2);
});


test('Premium: loja prioriza conferência manual sem alterar pedido',async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:900});const {calls}=await office(page);await page.goto('/admin');
 const hero=page.locator('.fp-hero');
 await expect(hero.getByRole('heading',{name:'Conferir pagamentos'})).toBeVisible();
 const audit=await new AxeBuilder({page}).include('.fp-hero').withRules(['color-contrast']).analyze();expect(audit.violations).toEqual([]);
 await page.screenshot({path:testInfo.outputPath('lojista-hoje.png'),animations:'disabled'});
 await hero.getByRole('link',{name:'Abrir pendências'}).click();
 await expect(page.getByRole('heading',{name:'Vendas e entregas'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Conferir recebimento',exact:true})).toBeVisible();
 expect(calls.filter(call=>/save|confirm|create|update|delete/i.test(call.action))).toHaveLength(0);
});

for(const width of [320,390,1366])test(`recepção consulta pagamento sem liberar acesso a ${width}px`,async({page},info)=>{
 await office(page);
 await page.setViewportSize({width,height:900});
 await page.goto('/admin/fitness/pessoas');
 const filter=page.getByLabel('Pagamento nas contratações');
 await filter.selectOption('paid');
 await expect(page.getByText('Nenhuma pessoa encontrada')).toBeVisible();
 await filter.selectOption('pending');
 await page.getByRole('searchbox',{name:'Buscar pessoa'}).fill('Ána');
 await expect(page.getByText('1 pagamento(s) a conferir · 0 recebido(s)')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
 await page.screenshot({path:info.outputPath(`recepcao-${width}.png`),fullPage:true});
 await page.getByRole('button',{name:'Abrir atendimento',exact:true}).click();
 await expect(page.getByText('Pagamento: A conferir · Aguardando pagamento')).toBeVisible();
 await page.getByRole('link',{name:'Abrir contratação',exact:true}).click();
 await expect(page).toHaveURL(url=>url.searchParams.get('contract')===CONTRACT);
 await expect(page.getByRole('button',{name:'Confirmar recebimento com segurança'})).toBeDisabled();
});

test('recepção não apresenta pagamentos vazios quando a consulta falha',async({page})=>{
 await office(page);
 await page.route('**/rpc/food_fitness_admin_orders_v1',r=>r.fulfill({status:503,json:{message:'Indisponível'}}));
 await page.goto('/admin/fitness/pessoas');
 await expect(page.getByText('Pagamentos indisponíveis. A busca continua disponível.')).toBeVisible();
 await expect(page.getByLabel('Pagamento nas contratações')).toHaveCount(0);
 await page.getByRole('button',{name:'Abrir atendimento',exact:true}).click();
 await expect(page.getByText('Não foi possível conferir os pagamentos. Atualize antes de tomar uma decisão.')).toBeVisible();
});

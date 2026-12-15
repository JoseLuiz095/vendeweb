import AxeBuilder from '@axe-core/playwright';
import {expect,test,type Page} from '@playwright/test';
const store='10000000-0000-4000-8000-000000000001',user='20000000-0000-4000-8000-000000000001',student='30000000-0000-4000-8000-000000000001';
async function professional(page:Page,kind:'training'|'nutrition',mfa=false){
 const requests:string[]=[];
 await page.addInitScript(({user})=>{const exp=Math.floor(Date.now()/1000)+3600;const encode=(v:unknown)=>btoa(JSON.stringify(v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:user,role:'authenticated',session_id:'40000000-0000-4000-8000-000000000001',aal:'aal1',exp})+'.test-signature';localStorage.setItem('foodservice.auth.v1',JSON.stringify({access_token:token,refresh_token:'qa-refresh',expires_in:3600,expires_at:exp,token_type:'bearer',user:{id:user,email:'professional@example.invalid',email_confirmed_at:'2026-11-01T00:00:00Z',aud:'authenticated',app_metadata:{},user_metadata:{},factors:[]}}));},{user});
 await page.route('https://*.supabase.co/**',route=>{const path=new URL(route.request().url()).pathname;requests.push(path);let result:unknown=[];
 if(path==='/auth/v1/user')result={id:user,email:'professional@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{},factors:[]};
 else if(path.endsWith('/food_service_professional_mine'))result=[{store_id:store,store_name:'Loja de teste',name:'Profissional de teste',kind,council:kind==='training'?'CREF':'CRN',registration:kind==='training'?'':'000001/ES',services:[]}];
 else if(path.endsWith('/food_fitness_professional_areas_v1'))result={fitness:true,training:kind==='training'&&!mfa,nutrition:kind==='nutrition'&&!mfa,needs_mfa:mfa};
 else if(path.endsWith('/food_fitness_list_workouts'))result=[{id:'50000000-0000-4000-8000-000000000001',title:'Ficha aprovada de teste',level:'basic',status:'approved',source:'custom',description:'',exercises:[]}];
 else if(path.endsWith('/food_fitness_list_students'))result={students:[]};
 else if(path.endsWith('/food_professional_authorized_students'))result=[{student_user_id:student,client_id:student,name:'Aluno autorizado de teste',purpose:kind,authorized_at:'2026-11-01T00:00:00Z'}];
 return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
 });return requests;
}
for(const width of [390,1366])test(`personal opera com conta própria e áreas separadas em ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});await professional(page,'training');await page.goto('/profissional');
 const navigation=page.getByRole('navigation',{name:'Atendimento profissional'});await expect(navigation).toBeVisible();
 await navigation.getByRole('button',{name:'Treinos e modelos',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Básico · Ficha aprovada de teste'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Criar oferta para venda',exact:true})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Cadastrar aluno',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Criar ficha de treino',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Criar ficha de treino',exact:true})).toBeVisible();
 await navigation.getByRole('button',{name:'Alunos e avaliações',exact:true}).click();
 await page.getByRole('combobox',{name:'Aluno autorizado',exact:true}).selectOption(student);
 await expect(page.getByRole('heading',{name:'Evolução do aluno'})).toBeVisible();
 await navigation.getByRole('button',{name:'Treinos e modelos',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Criar ficha de treino',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});
test('nutricionista chega ao editor alimentar sem receber editor de treino',async({page})=>{
 await professional(page,'nutrition');await page.goto('/profissional');
 await page.getByRole('button',{name:'Ver fila de entregas',exact:true}).click();
 const deliveries=page.getByRole('region',{name:'Entregas do acompanhamento conjunto'});
 await expect(deliveries.getByText('Nenhuma entrega encontrada para este perfil.')).toBeVisible();
 const navigation=page.getByRole('navigation',{name:'Atendimento profissional'});await expect(navigation).toBeVisible();
 await navigation.getByRole('button',{name:'Planos alimentares',exact:true}).click();
 await expect(page.getByRole('button',{name:'Novo rascunho alimentar'})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Criar ficha de treino',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Novo rascunho alimentar'}).click();
 await page.getByRole('combobox',{name:'Aluno autorizado',exact:true}).selectOption(student);
 await page.getByLabel('Título do plano',{exact:true}).fill('Plano de teste');
 await page.getByLabel('Validade',{exact:true}).fill('2030-12-31');
 await page.getByRole('button',{name:'Adicionar refeição/dia'}).click();
 await page.getByRole('button',{name:'Salvar rascunho alimentar'}).click();
 await expect(page.getByRole('button',{name:'Refeição 1',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByText('Confira os campos obrigatórios da refeição indicada.')).toBeVisible();
});
test('segundo fator protege o novo atendimento profissional',async({page})=>{
 const requests=await professional(page,'training',true);await page.goto('/profissional');
 await expect(page.getByRole('heading',{name:'Confirme seu segundo fator'})).toBeVisible();
 expect(requests.some(path=>path.endsWith('/food_fitness_list_workouts'))).toBeFalsy();
 await expect(page.getByRole('button',{name:'Criar ficha de treino',exact:true})).toHaveCount(0);
});

for(const width of [320,390,768,1366])test(`contracted trainer delivers own paid order without admin access at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});const requests=await professional(page,'training');const order='60000000-0000-4000-8000-000000000001',workout='50000000-0000-4000-8000-000000000001';let delivered=false;const writes:any[]=[];
 await page.route('**/rpc/food_fitness_professional_deliveries_v1',r=>r.fulfill({json:delivered?[]:[{id:order,client_id:student,student_name:'Aluno autorizado de teste',offer_name:'Ficha individual contratada'}]}));
 await page.route('**/rpc/food_fitness_list_workouts',r=>r.fulfill({json:[{id:workout,title:'Ficha aprovada do personal',level:'basic',status:'approved',source:'custom',description:'',exercises:[{id:'exercise-1',position:1,name:'Movimento fictício',sets:2,repetitions:'8',rest_seconds:45,load_or_effort:'Conforme ficha',instructions:'Orientação de teste',alternative:'Alternativa de teste',day:'B'}]}]}));
 await page.route('**/rpc/food_fitness_deliver_order_workout_v1',r=>{writes.push(r.request().postDataJSON());delivered=true;return r.fulfill({json:{id:order,workout_id:workout,state:'delivered'}})});
 await page.goto('/profissional');const navigation=page.getByRole('navigation',{name:'Atendimento profissional'});await navigation.getByRole('button',{name:'Fichas para entregar',exact:true}).click();const deliveries=page.getByRole('region',{name:'Entregas do profissional'});
 await deliveries.getByRole('button',{name:'Preparar entrega para Aluno autorizado de teste',exact:true}).click();const button=deliveries.getByRole('button',{name:'Disponibilizar esta versão para Aluno autorizado de teste',exact:true});await expect(button).toBeDisabled();await expect(deliveries.getByRole('link',{name:'Voltar à página do aluno'})).toHaveCount(0);
 await navigation.getByRole('button',{name:'Minha rotina',exact:true}).click();await navigation.getByRole('button',{name:'Fichas para entregar',exact:true}).click();await expect(button).toBeDisabled();await deliveries.getByRole('checkbox',{name:/Revisei esta versão/}).check();await button.click();await expect(deliveries.getByRole('status').filter({hasText:'Entrega de treinamento registrada'})).toBeVisible();await expect(deliveries.getByText('Nenhuma ficha personalizada aguarda sua entrega.')).toBeVisible();expect(writes).toEqual([{p_store:store,p_order:order,p_workout:workout,p_reviewed:true}]);expect(requests.some(p=>p.endsWith('/food_fitness_admin_orders_v1')||p.endsWith('/food_fitness_assisted_sale_v1'))).toBeFalsy();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});


for(const width of [320,390,768,1366])test(`Premium: avaliação visual sem perder medidas em ${width}px`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:900});await professional(page,'training');await page.goto('/profissional');
 await expect(page.locator('.fp-hero')).toBeVisible();
 const audit=await new AxeBuilder({page}).include('.fp-hero').withRules(['color-contrast']).analyze();expect(audit.violations).toEqual([]);
 await page.screenshot({path:testInfo.outputPath('personal-hoje.png'),animations:'disabled'});
 await page.locator('.fp-help summary').click();
 await page.locator('.fp-help').getByRole('button',{name:/Registrar avaliação/}).click();
 await page.getByRole('combobox',{name:'Aluno autorizado',exact:true}).selectOption(student);
 await page.getByRole('button',{name:'Nova avaliação',exact:true}).click();
 const map=page.getByRole('region',{name:'Mapa visual de medidas'});
 await expect(map).toBeVisible();
 await map.getByRole('button',{name:'Editar Cintura',exact:true}).click();
 await expect(page.locator('[data-measurement-value="0"]')).toBeFocused();
 await page.locator('[data-measurement-value="0"]').fill('82');
 await map.getByRole('button',{name:'Editar Tórax',exact:true}).click();
 await expect(page.locator('[data-measurement-value="1"]')).toBeFocused();
 await page.locator('[data-measurement-value="1"]').fill('95');
 await map.getByRole('button',{name:'Editar Cintura',exact:true}).click();
 await expect(page.locator('[data-measurement-value="0"]')).toHaveValue('82');
 await expect(page.locator('[data-measurement-value="1"]')).toHaveValue('95');
 await expect(map.getByRole('button',{name:/Cintura 82 cm/})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('avaliacao-visual.png'),animations:'disabled',fullPage:true});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('Premium: nutricionista mantém plano como rascunho e tem resumo em tempo real',async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:900});await professional(page,'nutrition');await page.goto('/profissional');
 await expect(page.locator('.fp-hero')).toBeVisible();await page.screenshot({path:testInfo.outputPath('nutricionista-hoje.png'),animations:'disabled'});
 await page.locator('.fp-help summary').click();
 await page.locator('.fp-help').getByRole('button',{name:/Preparar plano/}).click();
 await page.getByRole('button',{name:'Novo rascunho alimentar'}).click();
 const summary=page.getByRole('complementary',{name:'Resumo do plano alimentar'});
 await expect(summary).toContainText('Rascunho');
 await page.getByLabel('Título do plano',{exact:true}).fill('Plano de teste premium');
 await expect(summary).toContainText('Plano de teste premium');
 await page.getByRole('button',{name:'Adicionar refeição/dia'}).click();
 await expect(summary.getByText('Refeições',{exact:true}).locator('..').getByText('2',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Aprovar após revisão CRN'})).toHaveCount(0);
 await page.screenshot({path:testInfo.outputPath('nutricionista-editor.png'),animations:'disabled',fullPage:true});
});

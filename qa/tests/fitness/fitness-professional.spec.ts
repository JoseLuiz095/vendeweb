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
 await navigation.getByRole('button',{name:'Fichas de treino',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Ficha aprovada de teste · Básico'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Criar oferta para venda',exact:true})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Cadastrar aluno',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Criar ficha de treino',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Criar ficha de treino',exact:true})).toBeVisible();
 await navigation.getByRole('button',{name:'Alunos e evolução',exact:true}).click();
 await page.getByRole('combobox',{name:'Aluno autorizado',exact:true}).selectOption(student);
 await expect(page.getByRole('heading',{name:'Evolução do aluno'})).toBeVisible();
 await navigation.getByRole('button',{name:'Fichas de treino',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Criar ficha de treino',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});
test('nutricionista chega ao editor alimentar sem receber editor de treino',async({page})=>{
 await professional(page,'nutrition');await page.goto('/profissional');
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

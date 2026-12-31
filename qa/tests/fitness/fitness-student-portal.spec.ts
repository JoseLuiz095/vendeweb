import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const store = '10000000-0000-4000-8000-000000000001';
const user = '20000000-0000-4000-8000-000000000001';
const client = '30000000-0000-4000-8000-000000000001';

type SyncFixture = { mode?: 'fail' | 'lose-response' | 'conflict' | 'revoked'; writes: number; attempts: number };
async function mockStudent(page: Page, mediaKey = '', exercises?: Array<{
  id:string; position:number; name:string; sets:number; repetitions:string; rest_seconds:number;
  load_or_effort:string; instructions:string; alternative:string; media_key:string; day?:string;
}>, sync: SyncFixture = {writes:0,attempts:0}) {
  await page.addInitScript(({user}) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const payload = { sub: user, session_id: '40000000-0000-4000-8000-000000000001', role: 'authenticated', aal: 'aal1', exp };
    const encode=(value:unknown)=>btoa(JSON.stringify(value)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    const token = encode({alg:'HS256',typ:'JWT'}) + '.' + encode(payload) + '.synthetic-signature';
    localStorage.setItem('foodservice.fitness.student.auth.v1', JSON.stringify({
      access_token: token, refresh_token: 'test-refresh', expires_at: exp, expires_in: 3600,
      token_type: 'bearer', user: { id: user, phone: '+5527999991234', phone_confirmed_at:'2026-11-01T00:00:00Z', factors:[], aud: 'authenticated', app_metadata: {}, user_metadata: {} },
    }));
  }, {user});
  const sessions: Record<string, {id:string;workout_id:string;day:string;status:string;started_at:string;prescription:{title:string;exercises:unknown[]};results:Record<string,unknown>[]}> = {};
  await page.route('https://*.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    let result: unknown = [];
    if(path.endsWith('/food_fitness_student_modules_v1')) result={training:true,nutrition:false,appointments:true};
    else if(path.endsWith('/food_fitness_training_session_v1')){
      const body=route.request().postDataJSON();const day=body.p_day;
      if(body.p_action==='open'&&!sessions[day]) sessions[day]={id:body.p_session,workout_id:body.p_workout,day,status:'active',started_at:'2026-11-29T12:00:00Z',prescription:{title:'Ficha aprovada de teste',exercises:[]},results:[]};
      if(body.p_action==='finish'&&sessions[day])sessions[day].status='completed';
      result=sessions[day]||null;
    }else if(path.endsWith('/food_fitness_training_set_v1') || path.endsWith('/food_fitness_training_sync_set_v1')){
      const queued = path.endsWith('/food_fitness_training_sync_set_v1');
      if (queued) {
        sync.attempts++;
        if (sync.mode === 'fail') return route.abort('internetdisconnected');
        if (sync.mode === 'revoked') return route.fulfill({status:403,json:{message:'Acesso revogado'}});
        if (sync.mode === 'conflict') return route.fulfill({status:409,json:{message:'Série registrada em outro aparelho'}});
      }
      const body=route.request().postDataJSON();const current=Object.values(sessions).find(x=>x.id===body.p_session)!;
      if(body.p_action==='undo')current.results=current.results.filter(x=>x.exercise_id!==body.p_exercise||x.set_number!==body.p_set);
      else if(!current.results.some(x=>x.exercise_id===body.p_exercise&&x.set_number===body.p_set)){
        current.results.push({exercise_id:body.p_exercise,set_number:body.p_set,load_kg:body.p_load,repetitions:body.p_repetitions,perception:body.p_perception,recorded_at:'2026-11-29T12:00:00Z'});
        if (queued) sync.writes++;
      }
      if (queued && sync.mode === 'lose-response') {
        sync.mode = 'fail';
        return route.abort('connectionreset');
      }
      result=current;
    }else if (path === '/auth/v1/user') result = { id: user, phone: '+5527999991234', phone_confirmed_at:'2026-11-01T00:00:00Z', factors:[], aud: 'authenticated', app_metadata: {}, user_metadata: {} };
    else if (path.endsWith('/food_fitness_student_status_v1')) result = { registered: true, store_id: store, client_id: client, name: 'Aluno fictício' };
    else if (path.endsWith('/food_fitness_student_session_v1')) result = { authorized: true };
    else if (path.endsWith('/food_fitness_offers_v1') || path.endsWith('/food_fitness_my_orders_v1')) result = [];
    else if (path.endsWith('/food_fitness_pix_v1')) result = {};
    else if (path.endsWith('/food_fitness_my_appointments')) result = { appointments: [{ id: 'appointment-1', starts_at: '2026-11-05T13:00:00Z', status: 'scheduled' }] };
    else if (path.endsWith('/food_fitness_student_workouts_v1')) result = [{
      id: 'workout-1', level: 'basic', title: 'Ficha aprovada de teste', description: 'Conteúdo fictício',
      status: 'approved', source: 'custom', professional: {user_id:'professional-1',name:'Profissional fictício',council:'CREF',registration:'000001-G/ES'},
      exercises: exercises ?? [{ id:'exercise-1',position:1,name:'Movimento de teste',sets:2,repetitions:'8',rest_seconds:2,load_or_effort:'Conforme ficha',instructions:'Orientação revisada.',alternative:'Alternativa revisada.',media_key:mediaKey }],
    }];
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
  });
  await page.route('https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js', route => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    headers: { 'access-control-allow-origin': '*' },
    body: `window.__fitnessAnimationCalls=[];customElements.define('model-viewer',class extends HTMLElement{connectedCallback(){setTimeout(()=>this.dispatchEvent(new Event('load')),20)}play(options){window.__fitnessAnimationCalls.push(options)}pause(){window.__fitnessAnimationCalls.push('paused')}});`,
  }));
}

async function recordSeries(page:Page,number:number){
 const start=page.getByRole('button',{name:'Iniciar treino',exact:true});
 if(await start.isVisible())await start.click();
 await expect(page.getByText('Treino em andamento · séries confirmadas no servidor',{exact:true})).toBeVisible();
 await page.getByLabel('Repetições feitas',{exact:true}).fill('8');
 await page.getByRole('button',{name:`Registrar série ${number}`,exact:true}).click();
 await expect(page.getByRole('button',{name:`Registrar série ${Math.min(number+1,2)}`,exact:true})).toBeVisible();
 await expect(page.getByText(new RegExp(`^Sincronizado · ${number} `))).toBeVisible();
}

for (const width of [320, 390, 768, 1280]) test(`student portal restores a saved workout sequence at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await mockStudent(page);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await expect(page.getByRole('navigation',{name:'Áreas do aluno'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Ficha aprovada de teste'})).toBeVisible();
  await page.getByRole('link',{name:'Mais',exact:true}).click();
  await page.getByRole('link',{name:'Agenda',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Minha agenda'})).toBeVisible();
  await expect(page.getByText(/quinta-feira, 5 de novembro de 2026.*10:00/)).toBeVisible();
  await page.getByRole('link',{name:'Treino',exact:true}).click();
  await recordSeries(page,1);
  await expect(page.getByText('1 de 2 séries marcadas nesta sessão')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 de 2 séries marcadas nesta sessão · Dia A',{exact:true})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
});

test('workout sequence stays within the selected training day', async ({page}) => {
  await mockStudent(page,'',[
    {id:'exercise-a1',position:1,name:'Movimento A1',sets:1,repetitions:'8',rest_seconds:0,load_or_effort:'Leve',instructions:'Orientação revisada.',alternative:'Alternativa revisada.',media_key:'',day:'A'},
    {id:'exercise-a2',position:2,name:'Movimento A2',sets:1,repetitions:'8',rest_seconds:0,load_or_effort:'Leve',instructions:'Orientação revisada.',alternative:'Alternativa revisada.',media_key:'',day:'A'},
    {id:'exercise-b1',position:3,name:'Movimento B1',sets:1,repetitions:'8',rest_seconds:0,load_or_effort:'Leve',instructions:'Orientação revisada.',alternative:'Alternativa revisada.',media_key:'',day:'B'},
  ]);
  await page.goto('/fitness/' + store + '/treinos#fitness-portal-workouts');
  await expect(page.getByRole('heading',{name:'Movimento A1'})).toBeVisible();
  await page.getByRole('button',{name:'Próximo exercício'}).click();
  await expect(page.getByRole('heading',{name:'Movimento A2'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Próximo exercício'})).toHaveCount(0);
  await page.getByLabel('Dia de treino').selectOption('B');
  await expect(page.getByRole('heading',{name:'Movimento B1'})).toBeVisible();
});

test('cartões permitem avançar e voltar na sequência', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await mockStudent(page, '', [
    {id:'a',position:1,name:'Supino reto com barra',sets:3,repetitions:'12',rest_seconds:60,load_or_effort:'Conforme ficha',instructions:'Orientação do profissional.',alternative:'Alternativa indicada.',media_key:'repdb:bench-press',day:'A'},
    {id:'b',position:2,name:'Crucifixo com halteres',sets:3,repetitions:'10',rest_seconds:60,load_or_effort:'Conforme ficha',instructions:'Orientação do profissional.',alternative:'Alternativa indicada.',media_key:'',day:'A'},
  ]);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await expect(page.getByRole('heading',{name:'Supino reto com barra'})).toBeVisible();
  await page.getByRole('button',{name:'Próximo exercício'}).click();
  await expect(page.getByRole('heading',{name:'Crucifixo com halteres'})).toBeVisible();
  await page.getByRole('button',{name:'Exercício anterior'}).click();
  await expect(page.getByRole('heading',{name:'Supino reto com barra'})).toBeVisible();
});

test('student sees a looping exercise animation and reduced motion starts paused', async ({page}) => {
  await page.setViewportSize({width:390,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await mockStudent(page,'desk:mini-squat');
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await expect(page.getByRole('heading',{name:'Ficha aprovada de teste'})).toBeVisible();
  await page.getByText('Ver demonstração do exercício',{exact:true}).click();
  const viewer = page.locator('model-viewer');
  await expect(viewer).toHaveAttribute('src','/assets/fitness-desk-break.glb');
  await expect(viewer).toHaveAttribute('animation-name','mini-squat');
  await expect(viewer).toHaveAttribute('aria-label',/demonstração animada/);
  await expect(page.getByRole('button',{name:'Reproduzir demonstração'})).toBeVisible();
  expect(await page.evaluate(() => ((window as Window & {__fitnessAnimationCalls?:unknown[]}).__fitnessAnimationCalls || []).some(call => typeof call === 'object'))).toBeFalsy();
  await page.getByRole('button',{name:'Reproduzir demonstração'}).click();
  await viewer.scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => ((window as Window & {__fitnessAnimationCalls?:unknown[]}).__fitnessAnimationCalls || []).some(call => typeof call === 'object' && (call as {repetitions?:number}).repetitions === Infinity))).toBeTruthy();
  await page.getByRole('button',{name:'Pausar demonstração'}).click();
  await expect.poll(() => page.evaluate(() => (window as Window & {__fitnessAnimationCalls?:unknown[]}).__fitnessAnimationCalls?.at(-1))).toBe('paused');
});

test('student can open and close the interactive 3D view', async ({page}) => {
  await mockStudent(page, 'desk:mini-squat');
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByText('Ver demonstração do exercício',{exact:true}).click();
  await page.getByRole('button', {name:'Abrir visualização 3D interativa'}).click();
  await expect(page.getByRole('region', {name:'Visualização 3D interativa'})).toBeVisible();
  await expect(page.getByText('Modelo carregado. Use os controles para girar e reproduzir.')).toBeVisible({timeout: 20_000});
  await page.getByRole('button', {name:'Girar à direita'}).click();
  await page.getByRole('button', {name:'Reproduzir movimento 3D'}).click();
  await expect(page.getByRole('button', {name:'Pausar movimento 3D'})).toBeVisible();
  await expect(page.getByRole('button', {name:'Fechar visualização 3D interativa'})).toBeVisible();
  await page.getByRole('button', {name:'Fechar visualização 3D interativa'}).click();
  await expect(page.getByRole('region', {name:'Visualização 3D interativa'})).toHaveCount(0);
});

test('student sees both 2D reference poses assigned by the professional',async({page})=>{
  await mockStudent(page,'repdb:bench-press');
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByText('Ver demonstração do exercício',{exact:true}).click();
  await expect(page.getByRole('img',{name:'Supino reto com barra · posição inicial'})).toHaveAttribute('src','/assets/fitness-exercises/bench-press-start.webp');
  await expect(page.getByRole('img',{name:'Supino reto com barra · posição principal do movimento'})).toHaveAttribute('src','/assets/fitness-exercises/bench-press-peak.webp');
  await expect(page.getByRole('link',{name:'Ilustrações de exercício por RepDB'})).toHaveAttribute('href','https://repdb.co');
});

test('indica quando a ilustração de execução não carrega',async({page})=>{
  await mockStudent(page,'repdb:bench-press');
  await page.route('**/assets/fitness-exercises/bench-press-start.webp',route=>route.abort());
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByText('Ver demonstração do exercício',{exact:true}).click();
  await expect(page.getByText('Imagem indisponível. Consulte as instruções do profissional.')).toBeVisible();
  await expect(page.getByRole('img',{name:'Supino reto com barra · posição principal do movimento'})).toBeVisible();
});

test('Fitness timers: execução independente, pausa e aviso único de descanso', async ({page}) => {
  await page.clock.install();
  await page.addInitScript(() => { Object.defineProperty(navigator,'vibrate',{configurable:true,value:(pattern:unknown)=>{ (window as Window & {qaVibrations?:unknown[]}).qaVibrations??=[];(window as Window & {qaVibrations:unknown[]}).qaVibrations.push(pattern);return true; }}); });
  await mockStudent(page);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByLabel('Vibrar ao terminar o descanso').check();
  await page.getByRole('button',{name:'Iniciar execução',exact:true}).click();
  await page.clock.fastForward(2100);
  await page.getByRole('button',{name:'Pausar execução',exact:true}).click();
  const execution=page.getByRole('timer',{name:/Tempo de execução/});
  const paused=await execution.textContent();
  await page.clock.fastForward(4000);
  await expect(execution).toHaveText(paused!);
  await expect(page.getByRole('timer',{name:'Descanso: 0 segundos restantes',exact:true})).toBeVisible();
  await recordSeries(page,1);
  await expect(page.getByRole('timer',{name:'Descanso: 2 segundos restantes',exact:true})).toBeVisible();
  await page.clock.fastForward(2100);
  await expect(page.getByText('✓ Descanso concluído',{exact:true})).toBeVisible();
  await expect(execution).toHaveText(paused!);
  await page.clock.fastForward(4000);
  expect(await page.evaluate(()=>(window as Window & {qaVibrations?:unknown[]}).qaVibrations?.filter(Array.isArray).length)).toBe(1);
  await page.getByRole('button',{name:'Entendi',exact:true}).click();
  await expect(page.getByText('✓ Descanso concluído',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Zerar execução',exact:true}).click();
  await expect(execution).toHaveText('0:00');
});

test('Fitness timers: preserva descanso entre exercícios e limpa ao trocar de dia', async ({page}) => {
  await page.clock.install();
  const exercise=(id:string,day:string,position:number)=>({id,day,position,name:`Movimento ${id}`,sets:2,repetitions:'8',rest_seconds:2,load_or_effort:'Leve',instructions:'Orientação revisada.',alternative:'Alternativa revisada.',media_key:''});
  await mockStudent(page,'',[exercise('A1','A',1),exercise('B1','B',2),exercise('A2','A',3),exercise('B2','B',4)]);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await expect(page.getByRole('heading',{name:'Movimento A1'})).toBeVisible();
  await recordSeries(page,1);
  await page.getByRole('button',{name:'Iniciar execução',exact:true}).click();
  await page.clock.fastForward(1000);
  await page.getByRole('button',{name:'Próximo exercício'}).click();
  await expect(page.getByRole('heading',{name:'Movimento A2'})).toBeVisible();
  await expect(page.getByRole('timer',{name:'Tempo de execução: 0 segundos',exact:true})).toHaveText('0:00');
  await page.clock.fastForward(3000);
  await expect(page.getByText('✓ Descanso concluído',{exact:true})).toBeVisible();
  await page.getByLabel('Dia de treino').selectOption('B');
  await expect(page.getByText('✓ Descanso concluído',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Movimento B1'})).toBeVisible();
  await page.getByRole('button',{name:'Próximo exercício'}).click();
  await expect(page.getByRole('heading',{name:'Movimento B2'})).toBeVisible();
  await page.getByLabel('Dia de treino').selectOption('A');
  await expect(page.getByRole('heading',{name:'Movimento A1'})).toBeVisible();
  await expect(page.getByText('1 de 4 séries marcadas nesta sessão · Dia A')).toBeVisible();
});

test('Fitness timers: aviso funciona sem vibração e descanso cancelado não alerta', async ({page}) => {
  await page.clock.install();
  await page.addInitScript(()=>Object.defineProperty(navigator,'vibrate',{configurable:true,value:undefined}));
  await mockStudent(page);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await expect(page.getByLabel(/Vibrar ao terminar o descanso/)).toBeDisabled();
  await recordSeries(page,1);
  await page.getByRole('button',{name:'Pausar descanso',exact:true}).click();
  await page.clock.fastForward(4000);
  await expect(page.getByText('✓ Descanso concluído',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Continuar descanso',exact:true}).click();
  await page.getByRole('button',{name:'Encerrar descanso',exact:true}).click();
  await page.clock.fastForward(4000);
  await expect(page.getByText('✓ Descanso concluído',{exact:true})).toHaveCount(0);
  await recordSeries(page,2);
  await page.clock.fastForward(2100);
  await expect(page.getByText('✓ Descanso concluído',{exact:true})).toBeVisible();
});

test('registro de série orienta a correção sem perder os campos em telas estreitas', async ({page}, info) => {
  await page.setViewportSize({width:320,height:760});
  await mockStudent(page);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click();
  const load = page.getByLabel('Carga usada (kg, opcional)', {exact:true});
  const reps = page.getByLabel('Repetições feitas', {exact:true});
  const save = page.getByRole('button',{name:'Registrar série 1',exact:true});
  await load.fill('12.5');
  await reps.fill('12');
  await expect(save).toBeEnabled();
  for (const width of [320,360,390,430,768,1024,1366,1920]) {
    await page.setViewportSize({width,height:760});
    await load.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    if (width===320 || width===1366) await page.screenshot({path:info.outputPath(`serie-${width}.png`),animations:'disabled'});
    const fields = await page.locator('.fitness-record-fields input').evaluateAll(nodes => nodes.map(node=>node.getBoundingClientRect().bottom));
    expect(fields[0]).toBe(fields[1]);
    expect(await page.locator('.fp-timer-ring').evaluate(ring => {
      const card = ring.closest('.fitness-timer-card')!.getBoundingClientRect();
      const rect = ring.getBoundingClientRect();
      return rect.left >= card.left && rect.right <= card.right;
    })).toBeTruthy();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  }
  await page.setViewportSize({width:320,height:760});
  await reps.fill('1.5');
  await expect(save).toBeDisabled();
  await expect(reps).toHaveAttribute('aria-invalid','true');
  await expect(reps).toHaveAccessibleDescription(/inteiro/);
  await reps.fill('12');
  await load.fill('2001');
  await expect(load).toHaveAccessibleDescription(/2.000 kg/);
  await expect(save).toBeDisabled();
  await load.fill('12.5');
  await expect(reps).toHaveValue('12');
  await save.click();
  await expect(page.getByText(/1 série confirmada/)).toBeVisible();
});

test('atalhos de meta e ajuste de descanso aceleram a execução do aluno em 390px', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await mockStudent(page, '', [
    { id: 'ex-1', position: 1, name: 'Agachamento goblet', sets: 2, repetitions: '8 a 10', rest_seconds: 60, load_or_effort: 'Moderada', instructions: 'Postura neutra.', alternative: 'Livre.', media_key: '', day: 'A' },
  ]);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click();
  await page.getByRole('button',{name:'+2,5 kg',exact:true}).click();
  await expect(page.getByLabel('Carga usada (kg, opcional)',{exact:true})).toHaveValue('2.5');
  await page.getByRole('button',{name:'Usar meta (8 reps)',exact:true}).click();
  await expect(page.getByLabel('Repetições feitas',{exact:true})).toHaveValue('8');
  await page.getByRole('button',{name:'Registrar série 1',exact:true}).click();
  await page.getByRole('button',{name:'+15 s',exact:true}).click();
  await expect(page.getByRole('timer',{name:/Descanso: 7[345] segundos restantes/})).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  const shortcut = page.getByRole('button',{name:/^Descanso ·/});
  await expect(shortcut).toBeInViewport();
  await shortcut.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Descanso',exact:true})).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
});


for(const width of [320,390,768,1366])test(`Premium: ajuda contextual e treino em ${width}px`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:900});await mockStudent(page);await page.goto(`/fitness/${store}/treinos#fitness-portal-home`);
 await expect(page.getByRole('heading',{name:'Seu treino está aqui.'})).toBeVisible();
 await page.locator('.fp-help .vw-collapse__trigger').click();
 await page.getByLabel('O que você deseja fazer?').fill('treino');
 const help=page.locator('.fp-help');
 await expect(help.getByRole('link',{name:/Meu treino/})).toBeVisible();
 await expect(help.getByRole('link',{name:/Alimentação/})).toHaveCount(0);
 await page.screenshot({path:testInfo.outputPath('aluno-hoje.png'),animations:'disabled'});
 await help.getByRole('link',{name:/Meu treino/}).click();
 await expect(page.getByRole('heading',{name:'Ficha aprovada de teste'})).toBeVisible();
 await expect(page.locator('.fp-timer-ring')).toBeVisible();
 await expect(page.getByLabel('Som ao terminar o descanso')).not.toBeChecked();
 await recordSeries(page,1);
 await expect(page.locator('.fitness-series-dots .is-done')).toHaveCount(1);
 await page.getByRole('button',{name:'Tema escuro'}).click();
 await expect(page.locator('.fitness-premium')).toHaveAttribute('data-fitness-theme','dark');
 const audit=await new AxeBuilder({page}).include('.fitness-sync-status').withRules(['color-contrast']).analyze();expect(audit.violations).toEqual([]);
 await page.screenshot({path:testInfo.outputPath('aluno-treino-escuro.png'),animations:'disabled'});
 await page.getByRole('button',{name:'Tema claro'}).click();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('Premium: registros de alimentação e lembrete semanal explícito',async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:900});await mockStudent(page);
 await page.route('**/rpc/food_fitness_student_modules_v1',r=>r.fulfill({json:{training:true,nutrition:true,appointments:true}}));
 await page.route('**/rpc/food_fitness_nutrition_list_v1',r=>r.fulfill({json:[{id:'plan-synthetic',student_user_id:user,title:'Plano de teste',valid_until:'2030-12-31',status:'approved',professional_name:'Nutricionista de teste',registration:'000001',reported_restrictions:'',notes:'',meals:[{day:'',name:'Almoço',time:'12:00',instructions:'Orientação fictícia',seasonings:'',items:[{name:'Alimento de teste',group:'',amount:1,unit:'unit',weight_state:'prepared',household_measure:'Medida da ficha',alternatives:'Troca autorizada de teste'}]}]}]}));
 await page.route('**/rpc/food_fitness_student_reminders_list',r=>r.fulfill({json:{reminders:[],inbox:[]}}));
 await page.route('**/rpc/food_fitness_student_authorization_list',r=>r.fulfill({json:{professionals:[]}}));
 const reminders:unknown[]=[];
 await page.route('**/rpc/food_fitness_student_reminder_save',r=>{reminders.push(r.request().postDataJSON());return r.fulfill({json:{id:'reminder-synthetic'}})});
 await page.goto(`/fitness/${store}/treinos#fitness-portal-nutrition`);
 await expect(page.getByRole('heading',{name:'Plano de teste',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Somar 1 copo de água'}).click();
 await expect(page.locator('.fp-cup.is-filled')).toHaveCount(1);
 await page.getByRole('button',{name:'✓ Fiz esta refeição',exact:true}).click();
 await expect(page.getByRole('progressbar',{name:'Refeições registradas nesta ficha'})).toHaveAttribute('value','1');
 await page.reload();
 await expect(page.locator('.fp-cup.is-filled')).toHaveCount(1);
 await expect(page.getByRole('button',{name:'✓ Refeição concluída hoje',exact:true})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('aluno-alimentacao.png'),animations:'disabled',fullPage:true});
 await page.goto(`/fitness/${store}/treinos#fitness-portal-profile`);
 await page.getByText('Meus lembretes · 0',{exact:true}).click();
 await page.getByRole('button',{name:'Uma vez por semana'}).click();
 await expect(page.getByRole('checkbox',{name:'Segunda',exact:true})).toBeChecked();
 await expect(page.getByRole('checkbox',{name:'Terça',exact:true})).not.toBeChecked();
 expect(reminders).toHaveLength(0);
 await page.getByRole('button',{name:'Adicionar lembrete'}).click();
 await expect(page.getByText(/Lembrete pessoal salvo/)).toBeVisible();
 expect(reminders).toEqual([expect.objectContaining({p_store:store,p_weekdays:[1],p_channel:'in_app'})]);
});

for (const width of [320, 390]) test(`abre e retoma o treino em até dois toques a ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:844});
  await mockStudent(page);
  const url = `/fitness/${store}/treinos`;
  await page.goto(url);
  await page.getByRole('link',{name:'Treino',exact:true}).click();
  const start = page.getByRole('button',{name:'Iniciar treino',exact:true});
  await start.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Movimento de teste'})).toBeFocused();
  await page.goto(url);
  await page.getByRole('link',{name:'Treino',exact:true}).click();
  await page.getByRole('button',{name:'Retomar treino'}).click();
  await expect(page.getByRole('heading',{name:'Movimento de teste'})).toBeFocused();
  await expect(page.getByText(/Próxima série 1 de 2/)).toBeVisible();
});

test('fila recupera a série após recarga e reenvia após resposta perdida sem nova escrita', async ({page}) => {
  const sync: SyncFixture = {mode:'lose-response',writes:0,attempts:0};
  await mockStudent(page,'',undefined,sync);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click();
  await page.getByRole('button',{name:/Fiz a série 1/}).click();
  await expect(page.getByText(/Série 1 · Pendente/)).toBeVisible();
  await expect.poll(() => sync.writes).toBe(1);
  await page.reload();
  await expect(page.getByText(/Série 1 · Pendente/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Concluir treino e salvar'})).toBeDisabled();
  sync.mode = undefined;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Sincronizado · 1 série confirmada')).toBeVisible();
  expect(sync.writes).toBe(1);
  expect(sync.attempts).toBeGreaterThan(1);
});

test('fila offline preserva a série e sinaliza conflito sem concluir', async ({page,context}) => {
  const sync: SyncFixture = {mode:'conflict',writes:0,attempts:0};
  await mockStudent(page,'',undefined,sync);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click();
  await expect(page.getByRole('button',{name:'Retomar treino'})).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button',{name:/Fiz a série 1/}).click();
  await expect(page.getByText(/Série 1 · Pendente/)).toBeVisible();
  expect(sync.attempts).toBe(0);
  await context.setOffline(false);
  await expect(page.getByText(/Série 1 · Precisa de atenção/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Concluir treino e salvar'})).toBeDisabled();
  await page.getByRole('button',{name:'Descartar registro local desta série'}).click();
  await expect(page.getByText(/Série 1 · Precisa de atenção/)).toHaveCount(0);
  expect(sync.writes).toBe(0);
});

test('oculta e limpa fila se a autorização for revogada na sincronização', async ({page}) => {
  const sync: SyncFixture = {mode:'revoked',writes:0,attempts:0};
  await mockStudent(page,'',undefined,sync);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click();
  await page.getByRole('button',{name:/Fiz a série 1/}).click();
  await expect(page.getByText(/A autorização do treino precisa ser conferida novamente/)).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('pending-set')))).toEqual([]);
  expect(sync.writes).toBe(0);
});

test('limpa a fila local na troca de loja e separa outra conta', async ({page}) => {
  const sync: SyncFixture = {mode:'fail',writes:0,attempts:0};
  await mockStudent(page,'',undefined,sync);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click();
  await page.getByRole('button',{name:/Fiz a série 1/}).click();
  await expect(page.getByText(/Série 1 · Pendente/)).toBeVisible();
  const queued = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(key => key.includes('pending-set'))!;
    return {key, value:localStorage.getItem(key)!};
  });
  expect(queued.value).not.toContain('synthetic-signature');
  const otherStore = store.slice(0,-1) + '2';
  const otherUser = user.slice(0,-1) + '2';
  await page.evaluate(({queued,store,user,otherStore,otherUser}) => {
    localStorage.setItem(queued.key.replace(store,otherStore).replace(user,otherUser), queued.value);
  }, {queued,store,user,otherStore,otherUser});
  await page.goto(`/fitness/${otherStore}/treinos#fitness-portal-home`);
  await expect(page.getByRole('navigation',{name:'Áreas do aluno'})).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('pending-set')))).toEqual([]);
});

test('desconectar a conta limpa séries mesmo com o envio indisponível', async ({page}) => {
  const sync: SyncFixture = {mode:'fail',writes:0,attempts:0};
  await mockStudent(page,'',undefined,sync);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click();
  await page.getByRole('button',{name:/Fiz a série 1/}).click();
  await expect(page.getByText(/Série 1 · Pendente/)).toBeVisible();
  await page.goto(`/fitness/${store}/treinos#fitness-portal-profile`);
  await page.getByRole('button',{name:'Sair do Fitness',exact:true}).click();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('pending-set')))).toEqual([]);
});

test('sugere carga confirmada e registra ajuda somente na série escolhida', async ({page}) => {
  await mockStudent(page);
  await page.goto(`/fitness/${store}/treinos#fitness-portal-workouts`);
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click();
  await page.getByLabel('Carga usada (kg, opcional)').fill('20');
  await page.getByRole('button',{name:'Pedir ajuda nesta série'}).click();
  await expect(page.getByText(/O pedido de ajuda será registrado/)).toBeVisible();
  await recordSeries(page,1);
  await page.reload();
  await expect(page.getByText(/Última carga confirmada · sugestão/)).toBeVisible();
  await expect(page.getByLabel('Carga usada (kg, opcional)')).toHaveValue('');
  await page.getByRole('button',{name:'Usar 20 kg'}).click();
  await expect(page.getByLabel('Carga usada (kg, opcional)')).toHaveValue('20');
  await expect(page.getByRole('button',{name:'Pedir ajuda nesta série'})).toHaveAttribute('aria-pressed','false');
  await recordSeries(page,2);
  await page.getByRole('button',{name:'Concluir treino e salvar'}).click();
  await expect(page.getByText('✓ Sessão registrada')).toBeVisible();
});

for(const width of [320,390,1366])test(`planos vigentes separados e diário por plano a ${width}px`,async({page},info)=>{
 await page.setViewportSize({width,height:900});
 if(width===390)await page.clock.setFixedTime(new Date('2026-12-23T02:59:00Z'));
 await mockStudent(page);
 await page.route('**/rpc/food_fitness_student_modules_v1',r=>r.fulfill({json:{training:true,nutrition:true,appointments:true}}));
 const base={student_user_id:user,valid_until:'2030-12-31',status:'approved',professional_name:'Nutricionista teste',registration:'000001',reported_restrictions:'',notes:'',meals:[{day:'',name:'Almoço',time:'12:00',instructions:'Orientação fictícia',seasonings:'',items:[{name:'Alimento de teste',group:'',amount:1,unit:'unit',weight_state:'prepared',household_measure:'',alternatives:''}]}]};
 await page.route('**/rpc/food_fitness_nutrition_list_v1',r=>r.fulfill({json:[{...base,id:'plan-1',title:'Plano atual'},{...base,id:'plan-2',title:'Plano alternativo'},{...base,id:'plan-old',title:'Plano vencido',valid_until:'2020-01-01'}]}));
 await page.goto(`/fitness/${store}/treinos#fitness-portal-nutrition`);
 const select=page.getByLabel('Plano alimentar vigente',{exact:true});
 await expect(select).toHaveValue('plan-1');
 await expect(page.getByRole('heading',{name:'Plano atual',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Somar 1 copo de água'}).click();
 await select.selectOption('plan-2');
 await expect(page.getByRole('heading',{name:'Plano alternativo',exact:true})).toBeVisible();
 await expect(page.locator('.fp-cup.is-filled')).toHaveCount(0);
 await select.selectOption('plan-1');
 await expect(page.locator('.fp-cup.is-filled')).toHaveCount(1);
 await expect(select.locator('option')).toHaveCount(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
 await page.screenshot({path:info.outputPath(`plano-vigente-${width}.png`),fullPage:true});
 if(width===390){
  await page.clock.setFixedTime(new Date('2026-12-23T03:01:00Z'));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.fp-cup.is-filled')).toHaveCount(0);
  await page.getByRole('button',{name:'Somar 1 copo de água'}).click();
  await expect(page.locator('.fp-cup.is-filled')).toHaveCount(1);
 }

});

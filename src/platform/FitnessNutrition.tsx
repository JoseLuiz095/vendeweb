import { FitnessDraftSummary } from '../fitness/FitnessPremium';
import { useEffect, useState, type FormEvent } from 'react';
import { nutritionApi, type Meal, type MealItem, type NutritionPlan } from '../services/fitnessNutritionApi';
import { professionalApi, type AuthorizedStudent } from './professionalApi';
import { FitnessMealView, weightStates } from './FitnessMealView';
import { FitnessNutritionPdfButton } from '../fitness/FitnessNutritionPdfButton';
import {
  applyNutritionTemplate,
  classifyMealSlot,
  NUTRITION_QUICK_TEMPLATES,
} from '../fitness/fitnessDidacticCatalog';
import { fitnessPartnerComboApi, todayBrazilDate } from '../services/fitnessPartnerComboApi';
import './fitnessJourneys.css';
import '../fitness/fitness-didactic-mobile.css';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

const blankItem=():MealItem=>({name:'',group:'',amount:0,unit:'g',weight_state:'prepared',household_measure:'',alternatives:''});
const blankMeal=():Meal=>({day:'',name:'',time:'',instructions:'',seasonings:'',items:[blankItem()]});
const blankPlan=():NutritionPlan=>({id:'',student_user_id:'',title:'',valid_until:'',meals:[blankMeal()],reported_restrictions:'',notes:'',status:'draft'});

function StudentMeals({ meals, store, plan, today }: { meals: Meal[]; store: string; plan: NutritionPlan; today:string }) {
  const [selected, setSelected] = useState(0);
  const [daily, setDaily] = useState(() => fitnessPartnerComboApi.getDailyMealProgress(store, plan.id));
  useEffect(()=>{setDaily(current=>current.date===today?current:fitnessPartnerComboApi.getDailyMealProgress(store,plan.id));},[store,plan.id,today]);
  const currentDay=()=>daily.date===todayBrazilDate()?daily:fitnessPartnerComboApi.getDailyMealProgress(store,plan.id);
  if (!meals.length) return <p>Nenhuma refeição cadastrada.</p>;
  const index = Math.min(selected, meals.length - 1);
  const activeMealKey = `${index}:${meals[index]?.name || ''}`;
  const isMealDone = daily.completedMeals.includes(activeMealKey);
  const registeredMeals=meals.filter((meal,i)=>daily.completedMeals.includes(`${i}:${meal.name||''}`)).length;

  const toggleMealDone = (mealKey: string) => {
    const current=currentDay();
    const nextMeals = current.completedMeals.includes(mealKey)
      ? current.completedMeals.filter((k) => k !== mealKey)
      : [...current.completedMeals, mealKey];
    setDaily(fitnessPartnerComboApi.saveDailyMealProgress(store, { ...current, completedMeals: nextMeals }, plan.id));
  };

  const adjustWater = (delta: number) => {
    const current=currentDay();
    setDaily(fitnessPartnerComboApi.saveDailyMealProgress(store, { ...current, waterCups: Math.max(0, current.waterCups + delta) }, plan.id));
  };

  return <div className="fo-stack">
    <div className="fitness-water-bar" aria-label="Controle diário de água">
      <strong>💧 Água hoje: {daily.waterCups} {daily.waterCups===1?'copo':'copos'}</strong>
      <div className="fp-cups" aria-hidden="true">{Array.from({length:Math.min(30,Math.max(6,daily.waterCups))},(_,i)=><span key={i} className={'fp-cup'+(i<daily.waterCups?' is-filled':'')}/>)}</div>
      <small>Registro neste navegador. Siga a orientação individual da nutricionista.</small>
      <div className="fo-water-stepper">
        <button type="button" aria-label="Diminuir copo de água" disabled={daily.waterCups <= 0} onClick={() => adjustWater(-1)}>-</button>
        <button type="button" aria-label="Somar 1 copo de água" onClick={() => adjustWater(1)}>+1 copo</button>
      </div>
    </div>

    <div className="fp-meal-progress"><strong>{registeredMeals} de {meals.length} refeições marcadas hoje</strong><progress aria-label="Refeições registradas nesta ficha" max={meals.length} value={registeredMeals}/></div>
    <div className="fitness-meal-slot-tabs" role="group" aria-label="Escolher refeição do dia">
      {meals.map((meal, i) => {
        const slot = classifyMealSlot(meal);
        const mealKey = `${i}:${meal.name || ''}`;
        const done = daily.completedMeals.includes(mealKey);
        return (
          <button
            key={i}
            type="button"
            className={`fitness-meal-slot-tab ${done ? 'is-done' : ''}`}
            aria-pressed={index === i}
            onClick={() => setSelected(i)}
          >
            <span>{slot.icon} {slot.shortLabel}{done ? ' ✓' : ''}</span>
          </button>
        );
      })}
    </div>

    <label>Refeição <select value={index} onChange={event => setSelected(Number(event.target.value))}>{meals.map((meal,i)=><option key={i} value={i}>{meal.day} · {meal.name} {meal.time}</option>)}</select></label>
    <FitnessMealView meal={meals[index]} compact mealDone={isMealDone} onToggleDone={() => toggleMealDone(activeMealKey)}/>
    <div className="fitness-session-actions">
      <button type="button" className="secondary-button" disabled={index===0} onClick={()=>setSelected(index-1)}>Refeição anterior</button>
      <button type="button" className="secondary-button" disabled={index===meals.length-1} onClick={()=>setSelected(index+1)}>Próxima refeição</button>
    </div>
    <FitnessNutritionPdfButton plan={plan} scope={plan.id} />
  </div>;
}

export function FitnessNutrition({store,token,editor=false}:{store:string;token?:string;editor?:boolean}) {
  const [plans,setPlans]=useState<NutritionPlan[]>([]),[students,setStudents]=useState<AuthorizedStudent[]>([]);
  const [selectedMeal,setSelectedMeal]=useState(0),[selectedPlan,setSelectedPlan]=useState(''),[today,setToday]=useState(todayBrazilDate);
  useEffect(()=>{
    if(editor)return;
    const refresh=()=>setToday(todayBrazilDate());
    const timer=window.setInterval(refresh,30_000);
    window.addEventListener('focus',refresh);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[editor]);
  const [draft,setDraft]=useState<NutritionPlan|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const reload=async()=>{const rows=await nutritionApi.list(store,token);if(!Array.isArray(rows))throw new Error('Resposta de planos inválida.');setPlans(rows);};
  useEffect(()=>{
    let active=true;setLoading(true);setError('');setPlans([]);setDraft(null);setStudents([]);setSelectedPlan('');
    void Promise.all([nutritionApi.list(store,token),editor?professionalApi.authorizedStudents(store):Promise.resolve([])]).then(([rows,people])=>{if(active){setPlans(rows);setStudents(people.filter(p=>p.purpose==='nutrition'));}}).catch(cause=>{if(active)setError((cause as Error).message);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[store,token,editor]);
  const act=async(fn:()=>Promise<unknown>,success:string)=>{if(busy)return;setBusy(true);setError('');setNotice('');try{await fn();await reload();setDraft(null);setNotice(success);}catch(cause){setError((cause as Error).message);}finally{setBusy(false);}};
  useEffect(()=>{if(!draft)return;const warn=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[draft]);
  const save=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();
    const invalid=Array.from(event.currentTarget.elements).find((el):el is HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement=>(el instanceof HTMLInputElement||el instanceof HTMLSelectElement||el instanceof HTMLTextAreaElement)&&el.willValidate&&!el.checkValidity());
    if(invalid){const field=invalid.closest<HTMLElement>('[data-meal-index]');if(field)setSelectedMeal(Number(field.dataset.mealIndex));setError('Confira os campos obrigatórios da refeição indicada.');requestAnimationFrame(()=>{invalid.focus();invalid.reportValidity()});return;}
    if(draft)void act(()=>nutritionApi.save(store,draft),'Rascunho salvo. A aprovação continua sendo uma ação separada.');};
  const updateMeal=(index:number,patch:Partial<Meal>)=>setDraft(current=>current&&({...current,meals:current.meals.map((m,i)=>i===index?{...m,...patch}:m)}));
  const updateItem=(mi:number,ii:number,patch:Partial<MealItem>)=>{if(draft)updateMeal(mi,{items:draft.meals[mi].items.map((item,i)=>i===ii?{...item,...patch}:item)});};
  // The server returns only authorized, approved, unexpired plans to a student, newest first.
  // Keep multiple simultaneously valid prescriptions available without combining their meals.
  const available=editor?plans:plans.filter(plan=>plan.status==='approved'&&plan.valid_until>=today);
  const chosen=available.find(plan=>plan.id===selectedPlan)||available[0];
  const visible=editor?plans:chosen?[chosen]:[];
  return <section className="fitness-nutrition" aria-label={editor?'Editor de planos alimentares':'Planos alimentares autorizados'}>
    {editor&&<><h2>Planos alimentares</h2><p>Somente a nutricionista com CRN ativo e autorização do aluno pode preparar e aprovar um plano. Não há cálculo ou prescrição automática.</p><button className="secondary-button" type="button" disabled={busy||!students.length} onClick={()=>{setSelectedMeal(0);setDraft(blankPlan())}}>Novo rascunho alimentar</button>{!loading&&!students.length&&<p>Nenhum aluno autorizou esta profissional para Nutrição. Configure o vínculo CRN e solicite consentimento no portal.</p>}</>}
    {error&&<p role="alert">{error} <button type="button" onClick={()=>void reload().catch(cause=>setError((cause as Error).message))}>Tentar novamente</button></p>}
    {notice&&<p role="status">{notice}</p>}
    {loading?<p role="status">Consultando planos autorizados…</p>:!error&&!available.length&&<p>Nenhum plano alimentar individual está disponível. A publicação exige nutricionista habilitada, sua autorização específica e revisão profissional.</p>}
    {draft&&<form className="fitness-workout-edit" noValidate onSubmit={save}>
      <FitnessDraftSummary items={[{label:'Título',value:draft.title||'Sem título'},{label:'Refeições',value:draft.meals.length},{label:'Alimentos',value:draft.meals.reduce((sum,meal)=>sum+meal.items.length,0)}]} label="Resumo do plano alimentar"/>
      <label>Aluno autorizado<select required disabled={Boolean(draft.id)} value={draft.student_user_id} onChange={e=>setDraft({...draft,student_user_id:e.target.value})}><option value="">Selecione</option>{students.map(s=><option key={s.student_user_id} value={s.student_user_id}>{s.name}</option>)}</select></label>
      <div className="fitness-preset-chips" role="group" aria-label="Modelos rápidos de cardápio">
        <span className="fitness-preset-chips__label">Modelos prontos (1 toque):</span>
        {NUTRITION_QUICK_TEMPLATES.map(template=><button key={template.id} type="button" className="fitness-preset-chip" disabled={busy} onClick={()=>{setSelectedMeal(0);setDraft(current=>current?applyNutritionTemplate(current,template.id):current);setNotice(`Modelo "${template.label}" preenchido. Revise as porções e quantidades antes de salvar.`);}}>{template.label}</button>)}
      </div>
      <label>Título do plano<input required minLength={3} maxLength={120} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
      <label>Validade<input required type="date" value={draft.valid_until} onChange={e=>setDraft({...draft,valid_until:e.target.value})}/></label>
      <label>Alergias/intolerâncias informadas<textarea maxLength={2000} value={draft.reported_restrictions} onChange={e=>setDraft({...draft,reported_restrictions:e.target.value})}/></label>
      <nav className="fitness-meal-picker" aria-label="Editar refeição">{draft.meals.map((meal,i)=><button key={i} type="button" aria-pressed={Math.min(selectedMeal,draft.meals.length-1)===i} onClick={()=>setSelectedMeal(i)}>{meal.name||`Refeição ${i+1}`}</button>)}</nav>
      {draft.meals.map((meal,mi)=><fieldset data-meal-index={mi} hidden={mi!==Math.min(selectedMeal,draft.meals.length-1)} key={mi}><legend>Refeição {mi+1}</legend>
        <label>Dia<input required maxLength={30} value={meal.day} onChange={e=>updateMeal(mi,{day:e.target.value})}/></label>
        <label>Refeição<input required minLength={2} maxLength={120} value={meal.name} onChange={e=>updateMeal(mi,{name:e.target.value})}/></label>
        <label>Horário<input type="time" value={meal.time} onChange={e=>updateMeal(mi,{time:e.target.value})}/></label>
        {meal.items.map((item,ii)=><fieldset key={ii}><legend>Alimento {ii+1}</legend>
          <label>Alimento<input required minLength={2} maxLength={120} value={item.name} onChange={e=>updateItem(mi,ii,{name:e.target.value})}/></label>
          <label>Grupo<input maxLength={120} value={item.group} onChange={e=>updateItem(mi,ii,{group:e.target.value})}/></label>
          <label>Quantidade prescrita<input required type="number" min="0.01" max="10000" step="0.01" value={item.amount||''} onChange={e=>updateItem(mi,ii,{amount:Number(e.target.value)})}/></label>
          <label>Unidade<select value={item.unit} onChange={e=>updateItem(mi,ii,{unit:e.target.value as MealItem['unit']})}><option value="g">Gramas</option><option value="ml">Mililitros</option><option value="unit">Unidades</option></select></label>
          <label>Estado do peso<select value={item.weight_state} onChange={e=>updateItem(mi,ii,{weight_state:e.target.value as MealItem['weight_state']})}>{Object.entries(weightStates).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
          <label>Medida caseira<input maxLength={500} value={item.household_measure} onChange={e=>updateItem(mi,ii,{household_measure:e.target.value})}/></label>
          <label>Alternativas/equivalências aprovadas<textarea maxLength={1000} value={item.alternatives} onChange={e=>updateItem(mi,ii,{alternatives:e.target.value})}/></label>
          <button type="button" className="text-link" disabled={meal.items.length<=1} onClick={()=>updateMeal(mi,{items:meal.items.filter((_,i)=>i!==ii)})}>Remover alimento {ii+1}</button>
        </fieldset>)}
        <button type="button" className="secondary-button" disabled={meal.items.length>=30} onClick={()=>updateMeal(mi,{items:[...meal.items,blankItem()]})}>Adicionar alimento</button>
        <label>Modo de preparo<textarea maxLength={2000} value={meal.instructions} onChange={e=>updateMeal(mi,{instructions:e.target.value})}/></label>
        <label>Temperos permitidos/restritos, somente se prescritos<textarea maxLength={1000} value={meal.seasonings} onChange={e=>updateMeal(mi,{seasonings:e.target.value})}/></label>
        <button type="button" className="text-link" disabled={draft.meals.length<=1} onClick={()=>setDraft({...draft,meals:draft.meals.filter((_,i)=>i!==mi)})}>Remover refeição {mi+1}</button>
      </fieldset>)}
      <button type="button" className="secondary-button" disabled={draft.meals.length>=42} onClick={()=>{setSelectedMeal(draft.meals.length);setDraft({...draft,meals:[...draft.meals,blankMeal()]})}}>Adicionar refeição/dia</button>
      <SmoothCollapse variant="bare" title="Prévia da refeição selecionada para o aluno"><FitnessMealView meal={draft.meals[Math.min(selectedMeal,draft.meals.length-1)]} compact/></SmoothCollapse>
      <label>Observações profissionais<textarea maxLength={2000} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
      <div className="business-actions"><button className="primary-button" disabled={busy}>Salvar rascunho alimentar</button><button type="button" className="secondary-button" onClick={()=>{if(window.confirm('Descartar alterações não salvas no plano alimentar?'))setDraft(null)}}>Fechar editor</button></div>
    </form>}
    {!editor&&available.length>1&&<label className="fitness-current-plan">Plano alimentar vigente<select aria-label="Plano alimentar vigente" value={chosen?.id||''} onChange={e=>setSelectedPlan(e.target.value)}>{available.map(plan=><option key={plan.id} value={plan.id}>{plan.title} · {plan.professional_name} · até {plan.valid_until}</option>)}</select></label>}
    {visible.map(plan=><article className="fitness-workout-card" key={plan.id}><h3>{plan.title}</h3><p>{plan.status==='approved'?'Aprovado':plan.status==='draft'?'Rascunho':'Revogado'} · Validade: {plan.valid_until}</p><p>{plan.professional_name} · CRN {plan.registration}</p>{plan.reported_restrictions&&<p>Restrições informadas: {plan.reported_restrictions}</p>}{editor?<SmoothCollapse variant="bare" title={`Ver refeições do plano · ${plan.meals.length}`}>{plan.meals.map((meal,index)=><FitnessMealView key={index} meal={meal}/>)}</SmoothCollapse>:<StudentMeals key={store+":"+plan.id} meals={plan.meals} store={store} plan={plan} today={today}/>}{plan.notes&&<p>{plan.notes}</p>}
      {editor&&plan.status==='draft'&&<div className="business-actions"><button className="secondary-button" disabled={busy} onClick={()=>setDraft(structuredClone(plan))}>Editar plano</button><button className="primary-button" disabled={busy} onClick={()=>{if(window.confirm('Você é a nutricionista responsável e revisou todas as porções, restrições e instruções?'))void act(()=>nutritionApi.approve(store,plan.id),'Plano aprovado pela nutricionista.');}}>Aprovar após revisão CRN</button></div>}
    </article>)}
  </section>;
}


import { FitnessAssessmentMap } from '../fitness/FitnessAssessmentMap';
import { useAuth } from '../contexts/AuthContext';
import { fitnessJointApi, isMissingFitnessRpcError } from '../services/fitnessJointApi';
import {FitnessReviewQueue,ScheduleAssessmentReview} from '../fitness/FitnessReviewQueue';
import { ASSESSMENT_MEASUREMENT_PRESETS } from '../fitness/workoutQuickPresets';
import { useSearchParams } from 'react-router-dom';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { fitnessFollowupApi, type Assessment, type TrainingSession } from '../services/fitnessFollowupApi';
import { professionalApi, type AuthorizedStudent } from './professionalApi';
import './fitnessJourneys.css';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
const date=(v:string)=>new Date(v).toLocaleString('pt-BR');
const TrainingInsights=lazy(()=>import('../fitness/FitnessInsights').then(module=>({default:module.FitnessTrainingInsights})));
const AssessmentTrends=lazy(()=>import('../fitness/FitnessInsights').then(module=>({default:module.FitnessAssessmentTrends})));
const perceptions={expected:'Como esperado',easy:'Mais fácil',hard:'Mais difícil',guidance:'Preciso de orientação'};

export function FitnessEvolution({store,token,student}:{store:string;token?:string;student?:string}){
 const [items,setItems]=useState<TrainingSession[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{let live=true;setLoading(true);setItems([]);setError('');setNotice('');fitnessFollowupApi.history(store,student,token).then(rows=>{if(!Array.isArray(rows))throw new Error('Histórico inválido.');if(live)setItems(rows);}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false}},[store,student,token,revision]);
 return <section className="business-card fitness-followup"><div className="business-card-heading"><div><h2>{student?'Evolução do aluno':'Minha evolução'}</h2><p>O que foi realizado, sem alterar a orientação da ficha.</p></div><button type="button" className="secondary-button" onClick={()=>setRevision(v=>v+1)}>Atualizar</button></div>
 {loading?<p role="status">Consultando histórico…</p>:error?<p role="alert">{error}</p>:!items.length?<p>Nenhum treino registrado com o acesso atual. Comece pela ficha atribuída.</p>:<>
 <div className="fp-history-summary" aria-label="Resumo de registros"><div><strong>{items.filter(s=>s.status==='completed').length}</strong><span>Treinos concluídos</span></div><div><strong>{items.reduce((sum,s)=>sum+s.results.length,0)}</strong><span>Séries registradas</span></div><div><strong>{items.filter(s=>s.status==='active').length}</strong><span>Em andamento</span></div></div>
 <Suspense fallback={<p role="status">Preparando gráficos…</p>}><TrainingInsights key={`${store}:${student||'self'}:${token||''}`} items={items}/></Suspense>
 <div className="fitness-followup-list">{items.map(s=><article className="fitness-workout-card" key={s.id}><div className="business-card-heading"><h3>{s.prescription.title} · Treino {s.day}</h3><span className="business-badge">{s.status==='completed'?'Concluído':'Em andamento'}</span></div><small>{date(s.started_at)} · {s.results.length} séries salvas</small><SmoothCollapse variant="bare" title="Ver séries e percepção"><ul className="fitness-records">{s.results.map(r=><li key={`${r.exercise_id}:${r.set_number}`}><strong>{s.prescription.exercises.find(e=>e.id===r.exercise_id)?.name} · série {r.set_number}</strong><span>{r.load_kg===null?'Sem carga informada':`${r.load_kg} kg`} · {r.repetitions} repetições · {perceptions[r.perception]}</span></li>)}</ul></SmoothCollapse>{s.review&&<div className="business-message"><strong>Revisão profissional</strong><p>{s.review}</p></div>}{student&&<form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const value=String(new FormData(form).get('review')||'').trim();if(!value||busy)return;setBusy(true);setError('');const due=String(new FormData(form).get('next_due')||'');void (due?fitnessJointApi.schedule(store,student,'training','session',s.id,new Date(due).toISOString(),value).then(()=>fitnessFollowupApi.history(store,student,token).then(rows=>{setItems(rows);setNotice('Revisão e próxima tarefa salvas na mesma operação.');})):fitnessFollowupApi.review(store,s.id,value).then(next=>{setItems(prev=>prev.map(row=>row.id===next.id?next:row));setNotice('Revisão salva e disponível ao aluno autorizado.');})).catch(e=>setError(isMissingFitnessRpcError(e)?'O agendamento de próximas revisões aguarda atualização do banco. Para salvar apenas a revisão, deixe o prazo em branco.':e.message)).finally(()=>setBusy(false));}}><label>Orientação após revisão<textarea name="review" required maxLength={2000} defaultValue={s.review}/></label>{s.status==='completed'&&<label>Prazo da próxima revisão (opcional)<input type="datetime-local" name="next_due" disabled={busy}/></label>}<button className="secondary-button" disabled={busy}>Salvar revisão profissional</button></form>}</article>)}</div></>}{notice&&<p role="status">{notice}</p>}
 </section>;
}

export function FitnessAssessments({store,token,student,kind='training',onDraftChange}:{store:string;token?:string;student?:string;kind?:'training'|'nutrition';onDraftChange?:(dirty:boolean)=>void}){
 const [items,setItems]=useState<Assessment[]>([]),[draft,setDraft]=useState<Assessment|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{let live=true;setItems([]);setDraft(null);setLoading(true);setError('');fitnessFollowupApi.assessments(store,student,token).then(rows=>{if(!Array.isArray(rows))throw new Error('Resposta de avaliações inválida.');if(live)setItems(rows);}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[store,student,token,revision]);
 const {user}=useAuth();
 const favoritesKey=`fitness-assessment-fields:${store}:${user?.id||''}:${kind}`;
 const visibleItems=student?items.filter(item=>item.kind===kind):items;
 const [review,setReview]=useState(false);const assessmentForm=useRef<HTMLFormElement>(null);
 useEffect(()=>{setNotice('')},[store,student,token,kind]);
 const measurementFields=()=>{
  try{
   const fields:unknown=JSON.parse(localStorage.getItem(favoritesKey)||'null');
   if(Array.isArray(fields)&&fields.length&&fields.length<=30&&fields.every(field=>typeof field?.name==='string'&&typeof field?.unit==='string')){
    return fields.map(({name,unit})=>({name,unit,value:''}));
   }
  }catch{/* Keep the standard form available when local storage is blocked. */}
  return [{name:'',value:'',unit:''}];
 };
 const hasDraft=Boolean(draft);useEffect(()=>{onDraftChange?.(hasDraft);if(!hasDraft)return;const warn=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[hasDraft,onDraftChange]);
 const newDraft=()=>{
  setReview(false);
  setError('');
  setDraft({id:crypto.randomUUID(),student_user_id:student!,kind,title:kind==='training'?'Avaliação de treino':'Avaliação nutricional',measured_on:new Date().toLocaleDateString('en-CA'),measurements:measurementFields(),interpretation:'',released:false});
 };
 return <section className="business-card fitness-followup"><div className="business-card-heading"><h2>{student?'Avaliações do aluno':'Minhas avaliações'}</h2>{student&&<button type="button" className="primary-button" onClick={newDraft} disabled={busy||Boolean(draft)}>Nova avaliação</button>}</div><p>{student?'Registre as medidas e a interpretação do seu atendimento. Nenhum protocolo ou cálculo é aplicado automaticamente.':'Somente resultados revisados e liberados pelo profissional.'}</p>
 {error&&<p role="alert">{error} {!draft&&<button type="button" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</button>}</p>}{notice&&<p role="status">{notice}</p>}
 {draft&&<form ref={assessmentForm} className="fitness-assessment-form" onSubmit={e=>{e.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');void fitnessFollowupApi.saveAssessment(store,draft).then(()=>{setReview(false);setDraft(null);setRevision(v=>v+1);setNotice('Avaliação salva.');}).catch(e=>setError(e.message)).finally(()=>setBusy(false));}}>
 <label>Título<input required minLength={3} maxLength={120} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label><label>Data da avaliação<input type="date" required value={draft.measured_on} onChange={e=>setDraft({...draft,measured_on:e.target.value})}/></label>
 <div className="fitness-preset-chips" role="group" aria-label="Modelos rápidos de medidas"><span className="fitness-preset-chips__label">Modelos de medidas:</span>{ASSESSMENT_MEASUREMENT_PRESETS.map(preset=><button key={preset.id} type="button" className="fitness-preset-chip" onClick={()=>{
  const existingValues=new Map(draft.measurements.map(m=>[m.name.trim().toLowerCase(),m.value]));
  setDraft({...draft,measurements:preset.fields.map(f=>({name:f.name,unit:f.unit,value:existingValues.get(f.name.toLowerCase())||''}))});
 }}>{preset.label}</button>)}</div>
 <FitnessAssessmentMap measurements={draft.measurements} onSelect={name=>{
  const existing=draft.measurements.findIndex(m=>m.name.trim().toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR'));
  const empty=draft.measurements.findIndex(m=>!m.name.trim()&&!m.value.trim());
  const index=existing>=0?existing:empty>=0?empty:draft.measurements.length;
  if(index>=30)return;
  if(existing<0){const measurements=[...draft.measurements];measurements[index]={name,value:'',unit:'cm'};setDraft({...draft,measurements});}
  requestAnimationFrame(()=>assessmentForm.current?.querySelector<HTMLInputElement>('[data-measurement-value="'+index+'"]')?.focus());
 }}/>
 {draft.measurements.map((m,i)=><fieldset className="fitness-measurement-row" key={i}><legend>Medida {i+1}</legend><label>Nome<input required maxLength={100} value={m.name} onChange={e=>setDraft({...draft,measurements:draft.measurements.map((x,j)=>i===j?{...x,name:e.target.value}:x)})}/></label><label>Valor<input data-measurement-value={i} required maxLength={80} value={m.value} onChange={e=>setDraft({...draft,measurements:draft.measurements.map((x,j)=>i===j?{...x,value:e.target.value}:x)})}/></label><label>Unidade<input maxLength={30} value={m.unit} onChange={e=>setDraft({...draft,measurements:draft.measurements.map((x,j)=>i===j?{...x,unit:e.target.value}:x)})}/></label>{draft.measurements.length>1&&<button type="button" onClick={()=>setDraft({...draft,measurements:draft.measurements.filter((_,j)=>i!==j)})}>Remover medida {i+1}</button>}</fieldset>)}
 <button type="button" className="secondary-button" disabled={draft.measurements.length>=30} onClick={()=>setDraft({...draft,measurements:[...draft.measurements,{name:'',value:'',unit:''}]})}>Adicionar medida</button><SmoothCollapse key={review?'review':'draft'} defaultOpen={review} variant="bare" keepMounted title="Mais detalhes"><button type="button" className="secondary-button" disabled={busy||!draft.measurements.some(measure=>measure.name.trim())} onClick={()=>{
  const fields=draft.measurements.filter(measure=>measure.name.trim()).map(({name,unit})=>({name:name.trim(),unit:unit.trim()}));
  try{localStorage.setItem(favoritesKey,JSON.stringify(fields));setNotice('Medidas favoritas salvas neste navegador.');}catch{setError('Não foi possível guardar as medidas favoritas neste navegador.');}
 }}>Guardar nomes e unidades como favoritos</button><label>Interpretação profissional<textarea required={draft.released} maxLength={3000} value={draft.interpretation} onChange={e=>setDraft({...draft,interpretation:e.target.value})}/></label></SmoothCollapse>{review&&<label className="fitness-check"><input type="checkbox" checked={draft.released} onChange={e=>setDraft({...draft,released:e.target.checked})}/><span>Revisei e quero liberar estes resultados ao aluno. Após liberar, esta versão será preservada.</span></label>}<div className="business-actions">
 {!review&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>setReview(true)}>Revisar para liberar</button>}<button className="primary-button" disabled={busy}>{busy?'Salvando…':draft.released?'Salvar e liberar resultado revisado':'Salvar rascunho'}</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>{if(window.confirm('Descartar a edição não salva desta avaliação?'))setDraft(null)}}>Cancelar</button></div></form>}
 {!loading&&!error&&<Suspense fallback={<p role="status">Preparando comparação…</p>}><AssessmentTrends key={`${store}:${student||'self'}:${token||''}`} items={visibleItems}/></Suspense>}
 {loading?<p role="status">Consultando avaliações…</p>:!error&&!visibleItems.length?<p>Nenhuma avaliação disponível com estas autorizações.</p>:visibleItems.map(a=><article className="fitness-workout-card" key={a.id}><h3>{a.title}</h3><p>{new Date(a.measured_on+'T12:00:00').toLocaleDateString('pt-BR')} · {a.kind==='nutrition'?'Nutrição':'Treinamento'} · {a.released?'Liberada ao aluno':'Rascunho'}</p><dl className="fitness-assessment-values">{a.measurements.map((m,i)=><div key={i}><dt>{m.name}</dt><dd>{m.value} {m.unit}</dd></div>)}</dl>{a.interpretation&&<p>{a.interpretation}</p>}<small>{a.professional_name}{a.registration?` · ${a.registration}`:''}</small>{student&&a.released&&<ScheduleAssessmentReview store={store} student={student} purpose={a.kind} context={a.id}/>}
{student&&!a.released&&<button type="button" className="secondary-button" disabled={busy||Boolean(draft)} onClick={()=>{setReview(false);setDraft(structuredClone(a));}}>Continuar rascunho</button>}</article>)}
 </section>;
}

export function FitnessProfessionalFollowup({store,kind='training',initialTab='evolution',syncNavigation=false}:{store:string;kind?:'training'|'nutrition';initialTab?:'evolution'|'assessment';syncNavigation?:boolean}){
 const [params,setParams]=useSearchParams();
 const [hasDraft,setHasDraft]=useState(false);
 const [students,setStudents]=useState<AuthorizedStudent[]>([]),[student,setStudent]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[tab,setTab]=useState<'evolution'|'assessment'>(initialTab);
 useEffect(()=>{let live=true;setLoading(true);setStudents([]);setStudent('');setHasDraft(false);setError('');void professionalApi.authorizedStudents(store).then(rows=>{if(live)setStudents(rows.filter(s=>s.purpose===kind))}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[store,kind]);
 const activeTab=tab;
 const selected=students.find(s=>s.student_user_id===student);
 useEffect(()=>{if(!syncNavigation||loading)return;const requested=params.get('aluno-profissional')||'';const nextStudent=students.some(person=>person.student_user_id===requested)?requested:'';const nextTab=kind==='nutrition'||params.get('acompanhamento-profissional')==='assessment'?'assessment':'evolution';if(nextStudent===student&&nextTab===tab)return;if(hasDraft&&!window.confirm('Trocar de atendimento e descartar a avaliação não salva?')){const current=new URLSearchParams(params);if(student)current.set('aluno-profissional',student);else current.delete('aluno-profissional');current.set('acompanhamento-profissional',tab);setParams(current,{replace:true});return;}setHasDraft(false);setStudent(nextStudent);setTab(nextTab);},[syncNavigation,loading,students,params,kind,student,tab,hasDraft,setParams]);
 const changeStudent=(id:string)=>{if(hasDraft&&!window.confirm('Descartar a avaliação não salva e trocar de aluno?'))return;setHasDraft(false);setStudent(id);if(syncNavigation){const next=new URLSearchParams(params);if(id)next.set('aluno-profissional',id);else next.delete('aluno-profissional');setParams(next);}};
 const changeTab=(next:'evolution'|'assessment')=>{if(next===activeTab)return;if(hasDraft&&!window.confirm('Descartar a avaliação não salva?'))return;setHasDraft(false);setTab(next);if(syncNavigation){const query=new URLSearchParams(params);query.set('acompanhamento-profissional',next);setParams(query);}};
 return <section className="fitness-followup"><FitnessReviewQueue key={store} store={store}/><h2>{kind==='nutrition'?'Pacientes e avaliações':'Alunos e acompanhamento'}</h2>{loading?<p role="status">Consultando autorizações…</p>:error?<p role="alert">{error}</p>:!students.length?<p>Nenhum aluno autorizou este perfil. A autorização é concedida pelo próprio aluno em Perfil e avisos.</p>:<label>Aluno autorizado<select value={selected?.student_user_id||''} onChange={e=>changeStudent(e.target.value)}><option value="">Selecione</option>{students.map(s=><option key={s.student_user_id} value={s.student_user_id}>{s.name}</option>)}</select></label>}
 {selected&&<div key={`${store}:${selected.student_user_id}:${kind}`}><nav className="fitness-area-nav" aria-label="Acompanhamento">{kind==='training'&&<button type="button" aria-pressed={activeTab==='evolution'} onClick={()=>changeTab('evolution')}>Evolução do treino</button>}<button type="button" aria-pressed={kind==='nutrition'||activeTab==='assessment'} onClick={()=>changeTab('assessment')}>Avaliações</button></nav>{kind==='training'&&activeTab==='evolution'?<FitnessEvolution store={store} student={selected.student_user_id}/>:<FitnessAssessments store={store} student={selected.student_user_id} kind={kind} onDraftChange={setHasDraft}/>}</div>}
 </section>;
}


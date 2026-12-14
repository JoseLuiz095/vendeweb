import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fitnessFollowupApi, type SetResult, type TrainingSession } from '../services/fitnessFollowupApi';
import { FitnessMuscles } from './FitnessMuscles';
import { FitnessMovement } from './FitnessMovement';
import { FitnessSessionTimers } from './FitnessSessionTimers';
import { fitnessIllustrationByKey } from './fitnessExerciseIllustrationLibrary';
import type { FitnessWorkout } from '../services/fitnessApi';
import { parseTargetReps } from '../fitness/workoutQuickPresets';
import './fitnessStudentSession.css';
import '../fitness/fitness-premium.css';
import '../fitness/fitness-didactic-mobile.css';

/** Timers are local; authenticated student results are confirmed by the scoped server API. */
export function FitnessWorkoutSession({ workout, store, token }: { workout: FitnessWorkout; store?:string; token?:string }) {
  const [current, setCurrent] = useState(0);
  const [completed, setCompleted] = useState<Record<string, number>>({});
  const [restTrigger, setRestTrigger] = useState(0);
  const [timerRevision, setTimerRevision] = useState(0);
  const [day, setDay] = useState('');
  const [saved,setSaved]=useState<TrainingSession|null>(null),[syncing,setSyncing]=useState(false),[syncError,setSyncError]=useState(''),[syncRevision,setSyncRevision]=useState(0);
  const [load,setLoad]=useState(''),[repetitions,setRepetitions]=useState(''),[perception,setPerception]=useState<SetResult['perception']>('expected');
  const requestId=useRef<string>(crypto.randomUUID());
  const requestContext=useRef('');
  const activeContext=useRef('');
  const persistent=Boolean(store&&token);

  const days = [...new Set(workout.exercises.map(item => item.day || 'A'))];
  const selectedDay = days.includes(day) ? day : days[0];
  const visible = workout.exercises.filter(item => (item.day || 'A') === selectedDay);
  const exercise = visible[current] || visible[0];
  useEffect(() => { setCurrent(0); setCompleted({}); setRestTrigger(0); setDay(''); }, [workout.id]);
  const syncContext=`${store}:${workout.id}:${selectedDay}:${token}`; activeContext.current=syncContext;
  useEffect(()=>{
    setLoad('');setRepetitions('');setPerception('expected');setSaved(null);setSyncError('');
    const requestScope=`${store}:${workout.id}:${selectedDay}`;if(requestContext.current!==requestScope){requestContext.current=requestScope;requestId.current=crypto.randomUUID();}
    if(!store||!token||!selectedDay){setSyncing(false);return;}
    let live=true;setSyncing(true);
    fitnessFollowupApi.session(store,workout.id,selectedDay,requestId.current,'status',token).then(value=>{
      if(value!==null&&(!value.id||!Array.isArray(value.results)))throw new Error('Não foi possível verificar o registro do treino.');
      if(!live)return;
      setSaved(value);
      if(!value)return;
      requestId.current=value.id;
      if(value.status!=='active')return;
      const dayExercises=workout.exercises.filter(item=>(item.day||'A')===selectedDay);
      const pending=dayExercises.findIndex(item=>{
        const recorded=value.results.filter(result=>result.exercise_id===item.id);
        return recorded.length<item.sets;
      });
      setCurrent(pending<0?Math.max(0,dayExercises.length-1):pending);
      setRestTrigger(0);
      setTimerRevision(previous=>previous+1);
    }).catch(e=>{if(live)setSyncError(e.message)}).finally(()=>{if(live)setSyncing(false)});
    return()=>{live=false};
  },[store,token,workout.id,workout.exercises,selectedDay,syncRevision]);
  const synchronize=async(action:()=>Promise<TrainingSession|null>,rest=false)=>{
    if(syncing)return;const context=activeContext.current;setSyncing(true);setSyncError('');
    try{const result=await action();if(!result?.id||!Array.isArray(result.results))throw new Error('O servidor não confirmou o registro. Tente novamente.');if(activeContext.current===context){setSaved(result);requestId.current=result.id;if(rest)setRestTrigger(v=>v+1);}}
    catch(e){if(activeContext.current===context)setSyncError((e as Error).message);}
    finally{if(activeContext.current===context)setSyncing(false)}
  };

  if (!exercise) return <p>Esta ficha ainda não possui exercícios. Peça orientação ao profissional.</p>;
  const done = persistent?(saved?.results.filter(r=>r.exercise_id===exercise.id).length||0):(completed[exercise.id] || 0);
  const total = visible.reduce((count, item) => count + item.sets, 0);
  const progress = persistent?(saved?.results.length||0):visible.reduce((count, item) => count + (completed[item.id] || 0), 0);
  const targetReps = parseTargetReps(exercise.repetitions);
  const adjustLoad = (delta: number) => {
    const currentLoad = load === '' ? 0 : Number(load);
    if (!Number.isFinite(currentLoad)) return;
    const next = Math.max(0, Math.min(2000, Math.round((currentLoad + delta) * 2) / 2));
    setLoad(String(next));
  };
  const changeExercise = (index: number) => { setLoad('');setRepetitions('');setPerception('expected');setCurrent(index); setTimerRevision(value => value + 1); };
  const completeSetOneTap = async () => {
    if (done >= exercise.sets || syncing) return;
    if (!persistent) {
      setCompleted(previous => ({ ...previous, [exercise.id]: Math.min(exercise.sets, (previous[exercise.id] || 0) + 1) }));
      setRestTrigger(value => value + 1);
      return;
    }
    if (saved?.status === 'completed') return;
    const repsValue = repetitions !== '' && Number.isInteger(Number(repetitions)) && Number(repetitions) >= 0 && Number(repetitions) <= 1000
      ? Number(repetitions)
      : (targetReps ?? 10);
    const loadValue = load !== '' && Number.isFinite(Number(load)) && Number(load) >= 0 && Number(load) <= 2000
      ? Number(load)
      : null;
    await synchronize(async () => {
      let currentSession = saved;
      if (!currentSession) {
        const opened = await fitnessFollowupApi.session(store!, workout.id, selectedDay, requestId.current, 'open', token!);
        if (!opened?.id) return null;
        currentSession = opened;
      }
      return fitnessFollowupApi.set(
        store!,
        currentSession.id,
        { exercise_id: exercise.id, set_number: done + 1, load_kg: loadValue, repetitions: repsValue, perception, recorded_at: '' },
        'save',
        token!,
      );
    }, true);
  };
  const contextKey = `${workout.id}:${selectedDay}:${exercise.id}:${timerRevision}`;
  return <div className="fitness-session fitness-session-app" aria-label={`Sequência de ${workout.title}`}>
    {days.length>1&&<div className="fitness-day-pills" role="group" aria-label="Escolher dia do treino">{days.map(item=><button key={item} type="button" className="fitness-day-pill" aria-pressed={selectedDay===item} disabled={syncing} onClick={()=>{setDay(item);changeExercise(0);}}>Treino {item}</button>)}</div>}
    <div className="fitness-day-heading"><label>Dia de treino<select disabled={syncing} value={selectedDay} onChange={event => { setDay(event.target.value); changeExercise(0); }}>{days.map(item => <option key={item} value={item}>Dia {item}</option>)}</select></label><span>Exercício {visible.indexOf(exercise) + 1} de {visible.length}</span></div>
    {persistent&&<div className="fitness-sync-status">{syncing?<p role="status">Conferindo registro no servidor…</p>:saved?<p role="status">{saved.status==='completed'?'Treino concluído e salvo':'Treino em andamento · séries confirmadas no servidor'}</p>:<p>Toque em “Fiz a série” abaixo ou inicie com histórico para salvar suas séries.</p>}
      {!saved&&<button type="button" className="primary-button" disabled={syncing||Boolean(syncError)} onClick={()=>void synchronize(()=>fitnessFollowupApi.session(store!,workout.id,selectedDay,requestId.current,'open',token!))}>Iniciar treino com histórico</button>}
      {syncError&&<p role="alert">Não foi possível confirmar: {syncError} <button type="button" className="secondary-button" disabled={syncing} onClick={()=>setSyncRevision(v=>v+1)}>Conferir novamente</button></p>}
      {saved?.status==='completed'&&<button type="button" className="secondary-button" disabled={syncing} onClick={()=>{setSaved(null);requestId.current=crypto.randomUUID();setRestTrigger(0);setTimerRevision(v=>v+1)}}>Começar novo treino neste dia</button>}
    </div>}
    <p className="fitness-session-progress">{progress} de {total} séries marcadas nesta sessão · Dia {selectedDay}</p>
    <progress aria-label={`Progresso do dia ${selectedDay}`} max={total || 1} value={progress}/>
    {saved?.status==='completed'&&<div className="fp-session-complete" role="status"><strong>✓ Sessão registrada</strong><p>{progress} séries confirmadas neste treino. Seu profissional pode consultar o histórico autorizado.</p></div>}
    <div className="fitness-session-focus">
      {current<visible.length-1&&<p className="fp-next-exercise"><strong>A seguir:</strong> {visible[current+1].name}</p>}
      <h4>{exercise.name}</h4>
      <FitnessMovement kind={exercise.media_key}/>
      <dl className="fitness-session-metrics"><div><dt>Séries</dt><dd>{exercise.sets}</dd></div><div><dt>Repetições</dt><dd>{exercise.repetitions}</dd></div><div><dt>Descanso</dt><dd>{exercise.rest_seconds}<small> s</small></dd></div></dl>
      <p className="fitness-session-load"><strong>Carga/esforço</strong><span>{exercise.load_or_effort}</span></p>
      <div className="fitness-series-dots" aria-label={`${done} de ${exercise.sets} séries concluídas`}>{Array.from({ length: exercise.sets }, (_, i) => <span key={i} className={i < done ? 'is-done' : ''} aria-hidden="true">{i < done ? '✓' : i + 1}</span>)}</div>
      {done < exercise.sets && (!persistent || saved?.status !== 'completed') && <button type="button" className="primary-button fitness-one-tap-cta" disabled={syncing} onClick={()=>void completeSetOneTap()}><Check size={20} aria-hidden="true"/>{`Fiz a série ${done + 1} de ${exercise.sets} (1 toque)`}</button>}
      {persistent&&<><div className="fitness-perception-pills" role="group" aria-label="Como sentiu este exercício">{([['easy','😊 Fácil'],['expected','👍 Como esperado'],['hard','Difícil'],['guidance','🥵 Pedir ajuda']] as const).map(([val,label])=><button key={val} type="button" className="fitness-perception-pill" aria-pressed={perception===val} disabled={syncing||saved?.status==='completed'} onClick={()=>setPerception(val)}>{label}</button>)}</div>
      <div className="fitness-record-fields"><label>Carga usada (kg, opcional)<input type="number" min="0" max="2000" step="0.5" value={load} onChange={e=>setLoad(e.target.value)} disabled={syncing||saved?.status==='completed'}/></label><label>Repetições feitas<input type="number" min="0" max="1000" required value={repetitions} onChange={e=>setRepetitions(e.target.value)} disabled={syncing||saved?.status==='completed'}/></label><label>Como foi?<select value={perception} onChange={e=>setPerception(e.target.value as SetResult['perception'])}><option value="expected">Como esperado</option><option value="easy">Mais fácil</option><option value="hard">Mais difícil</option><option value="guidance">Preciso de orientação</option></select></label></div>
      {saved?.status==='active'&&done<exercise.sets&&<div className="fitness-set-chips" aria-label="Atalhos de preenchimento da série">
        <button type="button" className="fitness-set-chip" disabled={syncing} onClick={()=>adjustLoad(-2.5)}>-2,5 kg</button>
        <button type="button" className="fitness-set-chip" disabled={syncing} onClick={()=>adjustLoad(2.5)}>+2,5 kg</button>
        <button type="button" className="fitness-set-chip" disabled={syncing} onClick={()=>adjustLoad(5)}>+5 kg</button>
        {targetReps!==null&&<button type="button" className="fitness-set-chip is-primary" disabled={syncing} onClick={()=>setRepetitions(String(targetReps))}>Usar meta ({targetReps} reps)</button>}
      </div>}</>}
      <button type="button" className="secondary-button fitness-complete-set" disabled={done >= exercise.sets||syncing||(persistent&&(!saved||saved.status!=='active'||repetitions===''||!Number.isInteger(Number(repetitions))||Number(repetitions)<0||Number(repetitions)>1000||(load!==''&&(!Number.isFinite(Number(load))||Number(load)<0||Number(load)>2000))))} onClick={() => {
        if(persistent&&saved){void synchronize(()=>fitnessFollowupApi.set(store!,saved.id,{exercise_id:exercise.id,set_number:done+1,load_kg:load===''?null:Number(load),repetitions:Number(repetitions),perception,recorded_at:''},'save',token!),true);}
        else {setCompleted(previous => ({ ...previous, [exercise.id]: Math.min(exercise.sets, (previous[exercise.id] || 0) + 1) }));setRestTrigger(value => value + 1);}
      }}>{persistent?`Registrar série ${Math.min(done+1,exercise.sets)}`:`Marcar série ${Math.min(done + 1, exercise.sets)} concluída`}</button>
      {done>=exercise.sets&&current<visible.length-1&&<button type="button" className="primary-button fitness-next-exercise-cta" disabled={syncing} onClick={()=>changeExercise(current+1)}>Exercício concluído! Ir para {visible[current+1].name} →</button>}
      <FitnessSessionTimers contextKey={contextKey} restSeconds={exercise.rest_seconds} restTrigger={restTrigger}/>
      <details><summary>Como executar e cuidados</summary><p><strong>Execução:</strong> {exercise.instructions}</p><p><strong>Alternativa:</strong> {exercise.alternative}</p>{exercise.equipment && <p>Equipamento: {exercise.equipment}</p>}{exercise.tempo && <p>Ritmo: {exercise.tempo}</p>}{exercise.range_of_motion && <p>Amplitude: {exercise.range_of_motion}</p>}{exercise.common_mistakes && <p>Erros comuns: {exercise.common_mistakes}</p>}{exercise.precautions && <p>Cuidados: {exercise.precautions}</p>}{exercise.professional_notes && <p>Notas profissionais: {exercise.professional_notes}</p>}</details>
      <details><summary>Músculos trabalhados</summary><FitnessMuscles primary={exercise.primary_muscles} secondary={exercise.secondary_muscles}/></details>
      <div className="fitness-session-actions">
        {done > 0 && saved?.status!=='completed' && <button type="button" className="secondary-button" disabled={syncing} onClick={() => {
          if(persistent&&saved){const last=saved.results.filter(r=>r.exercise_id===exercise.id).sort((a,b)=>b.set_number-a.set_number)[0];if(last)void synchronize(()=>fitnessFollowupApi.set(store!,saved.id,last,'undo',token!));}
          else setCompleted(previous => ({ ...previous, [exercise.id]: Math.max(0, (previous[exercise.id] || 0) - 1) }));setTimerRevision(value => value + 1);
        }}>Desfazer última série</button>}
        {current > 0 && <button type="button" className="secondary-button" disabled={syncing} onClick={() => changeExercise(current - 1)}>Exercício anterior</button>}
        {current < visible.length - 1 && <button type="button" className="secondary-button" disabled={syncing} onClick={() => changeExercise(current + 1)}>Próximo exercício</button>}
      </div>
      {!persistent&&progress===total&&<p role="status">Dia {selectedDay} concluído nesta tela. Seu progresso ainda não é salvo no servidor.</p>}
      {persistent&&saved?.status==='active'&&progress>0&&<div className="fitness-persistent-actions"><button type="button" className="primary-button" disabled={syncing} onClick={()=>{if(progress<total&&!window.confirm('Concluir o treino com as séries registradas até agora?'))return;void synchronize(()=>fitnessFollowupApi.session(store!,workout.id,selectedDay,saved.id,'finish',token!));}}>Concluir treino e salvar</button></div>}
    </div>
    <details className="fitness-session-exercises"><summary>Exercícios do dia {selectedDay} · {visible.length}</summary><nav className="fitness-session-steps fitness-sequence-cards" aria-label="Exercícios da ficha">
      {visible.map((item, index) => { const image = item.media_key ? fitnessIllustrationByKey.get(item.media_key) : undefined; return <button type="button" key={item.id} aria-current={index === current ? 'step' : undefined} disabled={syncing} onClick={() => changeExercise(index)}>
        {image && <img src={`/assets/fitness-exercises/${image.id}-${image.pose === 'single' ? 'main' : 'start'}.webp`} alt="" loading="lazy"/>}<span><strong>{index + 1}. {item.name}</strong><small>{persistent?(saved?.results.filter(r=>r.exercise_id===item.id).length||0):(completed[item.id] || 0)}/{item.sets} séries</small></span>
      </button>; })}
    </nav></details>
    <p className="business-muted fitness-session-note">{persistent?'As séries confirmadas ficam salvas. Cronômetros são locais; vibração depende do aparelho.':'Marcações e cronômetros valem somente nesta sessão e somem ao recarregar.'}</p>
  </div>;
}


import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { fitnessFollowupApi, type SetResult, type TrainingSession } from '../services/fitnessFollowupApi';
import { FitnessMuscles } from './FitnessMuscles';
import { FitnessMovement } from './FitnessMovement';
import { FitnessSessionTimers } from './FitnessSessionTimers';
import { fitnessIllustrationByKey } from './fitnessExerciseIllustrationLibrary';
import type { FitnessWorkout } from '../services/fitnessApi';
import { SupabaseHttpError } from '../lib/supabaseRest';
import { clearPendingWorkoutSets, pendingWorkoutScope, readPendingWorkoutSets, writePendingWorkoutSet, type PendingWorkoutSet } from '../fitness/pendingWorkoutSets';
import { parseTargetReps } from '../fitness/workoutQuickPresets';
import './fitnessStudentSession.css';
import '../fitness/fitness-premium.css';
import '../fitness/fitness-didactic-mobile.css';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

/** Timers are local; authenticated student results are confirmed by the scoped server API. */
export function FitnessWorkoutSession({ workout, store, token, studentUserId }: { workout: FitnessWorkout; store?:string; token?:string; studentUserId?:string }) {
  const exerciseHeading = useRef<HTMLHeadingElement>(null);
  const fieldId = useId();
  const [historicalLoads, setHistoricalLoads] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState(0);
  const [completed, setCompleted] = useState<Record<string, number>>({});
  const [restTrigger, setRestTrigger] = useState(0);
  const [timerRevision, setTimerRevision] = useState(0);
  const [pending, setPending] = useState<PendingWorkoutSet[]>([]);
  const [queueRevision, retryQueue] = useState(0);
  const [queueError, setQueueError] = useState('');
  const queueScope = store && studentUserId ? pendingWorkoutScope(store, studentUserId) : '';
  const [day, setDay] = useState('');
  const [saved,setSaved]=useState<TrainingSession|null>(null),[syncing,setSyncing]=useState(false),[syncError,setSyncError]=useState(''),[syncRevision,setSyncRevision]=useState(0);
  const [load,setLoad]=useState(''),[repetitions,setRepetitions]=useState(''),[perception,setPerception]=useState<SetResult['perception']>('expected');
  const [checkedContext, setCheckedContext] = useState('');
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
    setLoad('');setRepetitions('');setPerception('expected');setSaved(null);setSyncError('');setCheckedContext('');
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
    }).catch(e=>{
      if (!live) return;
      if (queueScope && e instanceof SupabaseHttpError && (e.status === 401 || e.status === 403)) {
        clearPendingWorkoutSets(queueScope);
        setPending([]);
      }
      setSyncError(e.message);
    }).finally(()=>{if(live){setSyncing(false);setCheckedContext(syncContext);}});
    return()=>{live=false};
  },[store,token,workout.id,workout.exercises,selectedDay,syncRevision,queueScope,syncContext]);
  useEffect(() => {
    setPending(queueScope ? readPendingWorkoutSets(queueScope, workout.id, selectedDay) : []);
    setQueueError('');
    if (!queueScope) return;
    const retry = () => retryQueue(value => value + 1);
    const refresh = (event: StorageEvent) => {
      if (event.storageArea === localStorage) setPending(readPendingWorkoutSets(queueScope, workout.id, selectedDay));
    };
    window.addEventListener('online', retry);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('storage', refresh);
    };
  }, [queueScope, workout.id, selectedDay]);

  useEffect(() => {
    if (!store || !token || !queueScope || !navigator.onLine || checkedContext !== syncContext) return;
    const entries = readPendingWorkoutSets(queueScope, workout.id, selectedDay);
    if (!entries.some(entry => !entry.needsAttention)) return;
    let live = true;
    const refresh = () => setPending(readPendingWorkoutSets(queueScope, workout.id, selectedDay));
    setQueueError('');
    void (async () => {
      for (const entry of entries) {
        if (!live || !navigator.onLine || entry.needsAttention) continue;
        try {
          // Status revalidates access even if the previous upload reached the server.
          const session = await fitnessFollowupApi.session(store, workout.id, selectedDay, entry.session, 'status', token);
          if (!live || !readPendingWorkoutSets(queueScope, workout.id, selectedDay).some(item => item.id === entry.id)) return;
          if (session?.id !== entry.session) {
            writePendingWorkoutSet(queueScope, { ...entry, needsAttention: true });
            refresh();
            continue;
          }
          const result = await fitnessFollowupApi.syncSet(store, entry.session, entry.item, entry.removedAt, token);
          if (!live) return;
          const confirmed = result?.id === entry.session && result.results?.some(item =>
            item.exercise_id === entry.item.exercise_id && item.set_number === entry.item.set_number &&
            item.load_kg === entry.item.load_kg && item.repetitions === entry.item.repetitions &&
            item.perception === entry.item.perception);
          if (!confirmed) throw new Error('Série ainda sem confirmação do servidor.');
          setSaved(result);
          writePendingWorkoutSet(queueScope, entry, true);
          refresh();
        } catch (error) {
          if (!live) return;
          if (error instanceof SupabaseHttpError && (error.status === 401 || error.status === 403)) {
            clearPendingWorkoutSets(queueScope);
            setSaved(null);
            setSyncError('A autorização do treino precisa ser conferida novamente.');
            refresh();
            return;
          }
          if (error instanceof SupabaseHttpError && (error.status === 400 || error.status === 409)) {
            writePendingWorkoutSet(queueScope, { ...entry, needsAttention: true });
            const latest = await fitnessFollowupApi.session(store, workout.id, selectedDay, entry.session, 'status', token).catch(() => null);
            if (!live) return;
            if (latest?.id === entry.session) setSaved(latest);
            refresh();
          } else {
            setQueueError('Aguardando conexão para reenviar as séries.');
            return;
          }
        }
      }
    })();
    return () => { live = false; };
  }, [store, token, queueScope, workout.id, selectedDay, queueRevision, checkedContext, syncContext]);

  useEffect(() => {
    setHistoricalLoads({});
    if (!store || !token) return;
    let live = true;
    void fitnessFollowupApi.history(store, undefined, token).then(history => {
      if (!live || !Array.isArray(history)) return;
      const loads: Record<string, number> = {};
      const results = history.flatMap(session => session.results)
        .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
      for (const result of results) {
        if (result.load_kg !== null) loads[result.exercise_id] ??= result.load_kg;
      }
      setHistoricalLoads(loads);
    }).catch(() => { /* Suggestions are optional. */ });
    return () => { live = false; };
  }, [store, token]);
  const focusExercise = () => exerciseHeading.current?.focus();
  const synchronize=async(action:()=>Promise<TrainingSession|null>,rest=false)=>{
    if(syncing)return;const context=activeContext.current;setSyncing(true);setSyncError('');
    try{const result=await action();if(!result?.id||!Array.isArray(result.results))throw new Error('O servidor não confirmou o registro. Tente novamente.');if(activeContext.current===context){setSaved(result);requestId.current=result.id;if(rest)setRestTrigger(v=>v+1);}}
    catch(e){if(activeContext.current===context)setSyncError((e as Error).message);}
    finally{if(activeContext.current===context)setSyncing(false)}
  };

  if (!exercise) return <p>Esta ficha ainda não possui exercícios. Peça orientação ao profissional.</p>;
  const pendingHere = pending.filter(entry => entry.session === saved?.id && entry.day === selectedDay);
  const confirmedSlots = saved?.results.filter(result => result.exercise_id === exercise.id) ?? [];
  const occupied = new Set([
    ...confirmedSlots.map(result => result.set_number),
    ...pendingHere.filter(entry => entry.item.exercise_id === exercise.id).map(entry => entry.item.set_number),
  ]);
  const done = persistent ? occupied.size : (completed[exercise.id] || 0);
  const nextSet = Array.from({ length: exercise.sets }, (_, index) => index + 1).find(number => !occupied.has(number)) ?? exercise.sets;
  const displayedSet = persistent ? nextSet : Math.min(done + 1, exercise.sets);
  const total = visible.reduce((count, item) => count + item.sets, 0);
  const progress = persistent?(saved?.results.length||0):visible.reduce((count, item) => count + (completed[item.id] || 0), 0);
  const targetReps = parseTargetReps(exercise.repetitions);
  const adjustLoad = (delta: number) => {
    const currentLoad = load === '' ? 0 : Number(load);
    if (!Number.isFinite(currentLoad)) return;
    const next = Math.max(0, Math.min(2000, Math.round((currentLoad + delta) * 2) / 2));
    setLoad(String(next));
  };
  const changeExercise = (index: number) => { setLoad('');setRepetitions('');setPerception('expected');setCurrent(index); };
  const recordSet = (allowTarget: boolean) => {
    if (done >= exercise.sets || syncing) return;
    if (!persistent) {
      setCompleted(previous => ({ ...previous, [exercise.id]: Math.min(exercise.sets, (previous[exercise.id] || 0) + 1) }));
      setRestTrigger(value => value + 1);
      return;
    }
    if (saved?.status !== 'active' || syncError) return;
    const repsValue = repetitions === '' && allowTarget ? (targetReps ?? 10) : Number(repetitions);
    const item = { exercise_id: exercise.id, set_number: nextSet, load_kg: load === '' ? null : Number(load), repetitions: repsValue, perception };
    if (!queueScope) {
      void synchronize(() => fitnessFollowupApi.set(store!, saved.id, { ...item, recorded_at: '' }, 'save', token!), true);
      return;
    }
    const entry: PendingWorkoutSet = {
      id: crypto.randomUUID(), workout: workout.id, day: selectedDay, session: saved.id, item,
      removedAt: saved.removed_sets?.find(result => result.exercise_id === exercise.id && result.set_number === nextSet)?.removed_at ?? null,
      needsAttention: false,
    };
    try {
      writePendingWorkoutSet(queueScope, entry);
      setPending(readPendingWorkoutSets(queueScope, workout.id, selectedDay));
      setRestTrigger(value => value + 1);
      setPerception('expected');
      retryQueue(value => value + 1);
    } catch {
      setQueueError('Não foi possível guardar a série neste aparelho.');
    }
  };
  const invalidLoad = load !== '' && (!Number.isFinite(Number(load)) || Number(load) < 0 || Number(load) > 2000);
  const invalidRepetitions = repetitions !== '' && (!Number.isInteger(Number(repetitions)) || Number(repetitions) < 0 || Number(repetitions) > 1000);
  const blockRecord = syncing || Boolean(syncError) || (persistent && (saved?.status !== 'active' || invalidLoad || invalidRepetitions));
  const contextKey = `${workout.id}:${selectedDay}:${timerRevision}`;
  const suggestedLoad = saved?.results.filter(result => result.exercise_id === exercise.id && result.load_kg !== null)
    .reduce<SetResult | undefined>((latest, result) => !latest || result.recorded_at >= latest.recorded_at ? result : latest, undefined)?.load_kg
    ?? historicalLoads[exercise.id];
  return <div className="fitness-session fitness-session-app" aria-label={`Sequência de ${workout.title}`}>
    {days.length>1&&<div className="fitness-day-pills" role="group" aria-label="Escolher dia do treino">{days.map(item=><button key={item} type="button" className="fitness-day-pill" aria-pressed={selectedDay===item} disabled={syncing} onClick={()=>{setDay(item);changeExercise(0);}}>Treino {item}</button>)}</div>}
    <div className="fitness-day-heading"><label>Dia de treino<select disabled={syncing} value={selectedDay} onChange={event => { setDay(event.target.value); changeExercise(0); }}>{days.map(item => <option key={item} value={item}>Dia {item}</option>)}</select></label><span>Exercício {visible.indexOf(exercise) + 1} de {visible.length}</span></div>
    {persistent&&<div className="fitness-sync-status">{syncing?<p role="status">Conferindo registro no servidor…</p>:saved?<p role="status">{saved.status==='completed'?'Treino concluído e salvo':'Treino em andamento · séries confirmadas no servidor'}</p>:<p>Seu treino está pronto para começar.</p>}
      {!saved&&<button type="button" className="primary-button" disabled={syncing||Boolean(syncError)} onClick={()=>void synchronize(()=>fitnessFollowupApi.session(store!,workout.id,selectedDay,requestId.current,'open',token!)).then(focusExercise)}>Iniciar treino</button>}
      {saved?.status === 'active' && <button type="button" className="primary-button" onClick={focusExercise}>Retomar treino</button>}
      <p><strong>{exercise.name}</strong> · {done < exercise.sets ? `Próxima série ${displayedSet} de ${exercise.sets}` : 'Séries do exercício concluídas'}</p>
      {suggestedLoad !== undefined && <p>Última carga confirmada · sugestão <button type="button" className="secondary-button" onClick={() => { setLoad(String(suggestedLoad)); focusExercise(); }}>Usar {suggestedLoad.toLocaleString('pt-BR')} kg</button></p>}
      {syncError&&<p role="alert">Não foi possível confirmar: {syncError} <button type="button" className="secondary-button" disabled={syncing} onClick={()=>setSyncRevision(v=>v+1)}>Conferir novamente</button></p>}
      {saved?.status==='completed'&&<button type="button" className="secondary-button" disabled={syncing} onClick={()=>{setSaved(null);requestId.current=crypto.randomUUID();setRestTrigger(0);setTimerRevision(v=>v+1)}}>Começar novo treino neste dia</button>}
          {queueError && <p role="status">{queueError}</p>}
      {pending.map(entry => <div key={entry.id}>
        <p role="status">{visible.find(item => item.id === entry.item.exercise_id)?.name} · Série {entry.item.set_number} · {entry.needsAttention ? 'Precisa de atenção' : 'Pendente'}</p>
        {entry.needsAttention && <button type="button" className="secondary-button" onClick={() => {
          writePendingWorkoutSet(queueScope, entry, true);
          setPending(readPendingWorkoutSets(queueScope, workout.id, selectedDay));
        }}>Descartar registro local desta série</button>}
      </div>)}
      {pending.some(entry => !entry.needsAttention) && <button type="button" className="secondary-button" onClick={() => retryQueue(value => value + 1)}>Tentar sincronizar séries</button>}
      {progress > 0 && pending.length === 0 && <p role="status">Sincronizado · {progress} {progress === 1 ? 'série confirmada' : 'séries confirmadas'}</p>}
    </div>}
    <p className="fitness-session-progress">{progress} de {total} séries marcadas nesta sessão · Dia {selectedDay}</p>
    <progress aria-label={`Progresso do dia ${selectedDay}`} max={total || 1} value={progress}/>
    {saved?.status==='completed'&&<div className="fp-session-complete" role="status"><strong>✓ Sessão registrada</strong><p>{progress} séries confirmadas neste treino. Seu profissional pode consultar o histórico autorizado.</p></div>}
    <div className="fitness-session-focus">
      {current<visible.length-1&&<p className="fp-next-exercise"><strong>A seguir:</strong> {visible[current+1].name}</p>}
      <h4 ref={exerciseHeading} tabIndex={-1}>{exercise.name}</h4>
      <SmoothCollapse key={exercise.id} variant="bare" title="Ver demonstração do exercício"><FitnessMovement kind={exercise.media_key}/></SmoothCollapse>
      <dl className="fitness-session-metrics"><div><dt>Séries</dt><dd>{exercise.sets}</dd></div><div><dt>Repetições</dt><dd>{exercise.repetitions}</dd></div><div><dt>Descanso</dt><dd>{exercise.rest_seconds}<small> s</small></dd></div></dl>
      <p className="fitness-session-load"><strong>Carga/esforço</strong><span>{exercise.load_or_effort}</span></p>
      <div className="fitness-series-dots" aria-label={`${done} de ${exercise.sets} séries concluídas`}>{Array.from({ length: exercise.sets }, (_, i) => <span key={i} className={(persistent ? occupied.has(i + 1) : i < done) ? 'is-done' : ''} aria-hidden="true">{(persistent ? occupied.has(i + 1) : i < done) ? '✓' : i + 1}</span>)}</div>
      {done < exercise.sets && (!persistent || saved?.status === 'active') && <button type="button" className="primary-button fitness-one-tap-cta" disabled={blockRecord} onClick={() => recordSet(true)}><Check size={20} aria-hidden="true"/>{`Fiz a série ${displayedSet} de ${exercise.sets} (1 toque)`}</button>}
      {persistent&&<><div className="fitness-perception-pills" role="group" aria-label="Como sentiu este exercício">{([['easy','😊 Fácil'],['expected','👍 Como esperado'],['hard','Difícil'],['guidance','Pedir ajuda nesta série']] as const).map(([val,label])=><button key={val} type="button" className="fitness-perception-pill" aria-pressed={perception===val} disabled={syncing||saved?.status==='completed'} onClick={()=>setPerception(val)}>{label}</button>)}</div>
      <div className="fitness-record-fields">
        <label>Carga usada (kg, opcional)
          <input type="number" inputMode="decimal" min="0" max="2000" step="0.5" value={load}
            aria-invalid={invalidLoad} aria-describedby={invalidLoad ? `${fieldId}-load` : undefined}
            onChange={e=>setLoad(e.target.value)} disabled={syncing||saved?.status==='completed'}/>
        </label>
        <label>Repetições feitas
          <input type="number" inputMode="numeric" min="0" max="1000" required value={repetitions}
            aria-invalid={invalidRepetitions} aria-describedby={invalidRepetitions ? `${fieldId}-reps` : undefined}
            onChange={e=>setRepetitions(e.target.value)} disabled={syncing||saved?.status==='completed'}/>
        </label>
        {invalidLoad && <p role="alert" id={`${fieldId}-load`}>Use uma carga de 0 a 2.000 kg ou deixe em branco.</p>}
        {invalidRepetitions && <p role="alert" id={`${fieldId}-reps`}>Informe um número inteiro de 0 a 1.000 repetições.</p>}
      </div>
      {perception === 'guidance' && <p role="status">O pedido de ajuda será registrado com esta série no histórico do professor.</p>}
      {saved?.status==='active'&&done<exercise.sets&&<div className="fitness-set-chips" aria-label="Atalhos de preenchimento da série">
        <button type="button" className="fitness-set-chip" disabled={syncing} onClick={()=>adjustLoad(-2.5)}>-2,5 kg</button>
        <button type="button" className="fitness-set-chip" disabled={syncing} onClick={()=>adjustLoad(2.5)}>+2,5 kg</button>
        <button type="button" className="fitness-set-chip" disabled={syncing} onClick={()=>adjustLoad(5)}>+5 kg</button>
        {targetReps!==null&&<button type="button" className="fitness-set-chip is-primary" disabled={syncing} onClick={()=>setRepetitions(String(targetReps))}>Usar meta ({targetReps} reps)</button>}
      </div>}</>}
      <button type="button" className="secondary-button fitness-complete-set" disabled={done >= exercise.sets || blockRecord || (persistent && repetitions === '')} onClick={() => recordSet(false)}>
        {persistent ? `Registrar série ${displayedSet}` : `Marcar série ${displayedSet} concluída`}
      </button>
      {done>=exercise.sets&&current<visible.length-1&&<button type="button" className="primary-button fitness-next-exercise-cta" disabled={syncing} onClick={()=>changeExercise(current+1)}>Exercício concluído! Ir para {visible[current+1].name} →</button>}
      <FitnessSessionTimers contextKey={contextKey} exerciseKey={exercise.id} restSeconds={exercise.rest_seconds} restTrigger={restTrigger}/>
      <SmoothCollapse variant="bare" title="Como executar e cuidados"><p><strong>Execução:</strong> {exercise.instructions}</p><p><strong>Alternativa:</strong> {exercise.alternative}</p>{exercise.equipment && <p>Equipamento: {exercise.equipment}</p>}{exercise.tempo && <p>Ritmo: {exercise.tempo}</p>}{exercise.range_of_motion && <p>Amplitude: {exercise.range_of_motion}</p>}{exercise.common_mistakes && <p>Erros comuns: {exercise.common_mistakes}</p>}{exercise.precautions && <p>Cuidados: {exercise.precautions}</p>}{exercise.professional_notes && <p>Notas profissionais: {exercise.professional_notes}</p>}</SmoothCollapse>
      <SmoothCollapse variant="bare" title="Músculos trabalhados"><FitnessMuscles primary={exercise.primary_muscles} secondary={exercise.secondary_muscles}/></SmoothCollapse>
      <div className="fitness-session-actions">
        {done > 0 && saved?.status!=='completed' && <button type="button" className="secondary-button" disabled={syncing || pending.length > 0} onClick={() => {
          if(persistent&&saved){const last=saved.results.filter(r=>r.exercise_id===exercise.id).sort((a,b)=>b.set_number-a.set_number)[0];if(last)void synchronize(()=>fitnessFollowupApi.set(store!,saved.id,last,'undo',token!));}
          else setCompleted(previous => ({ ...previous, [exercise.id]: Math.max(0, (previous[exercise.id] || 0) - 1) }));setTimerRevision(value => value + 1);
        }}>Desfazer última série</button>}
        {current > 0 && <button type="button" className="secondary-button" disabled={syncing} onClick={() => changeExercise(current - 1)}>Exercício anterior</button>}
        {current < visible.length - 1 && <button type="button" className="secondary-button" disabled={syncing} onClick={() => changeExercise(current + 1)}>Próximo exercício</button>}
      </div>
      {!persistent&&progress===total&&<p role="status">Dia {selectedDay} concluído nesta tela. Seu progresso ainda não é salvo no servidor.</p>}
      {persistent && saved?.status === 'active' && (progress > 0 || pending.length > 0) && <div className="fitness-persistent-actions">
        {pending.length > 0 && <p role="status">Resolva as séries locais antes de concluir o treino.</p>}
        <button type="button" className="primary-button" disabled={syncing || pending.length > 0} onClick={() => {
          if (progress < total && !window.confirm('Concluir o treino com as séries registradas até agora?')) return;
          void synchronize(async () => {
            const result = await fitnessFollowupApi.session(store!, workout.id, selectedDay, saved.id, 'finish', token!);
            if (result?.status !== 'completed') throw new Error('A conclusão ainda não foi confirmada.');
            return result;
          });
        }}>Concluir treino e salvar</button>
      </div>}

    </div>
    <SmoothCollapse className="fitness-session-exercises" variant="bare" title={`Exercícios do dia ${selectedDay} · ${visible.length}`}><nav className="fitness-session-steps fitness-sequence-cards" aria-label="Exercícios da ficha">
      {visible.map((item, index) => { const image = item.media_key ? fitnessIllustrationByKey.get(item.media_key) : undefined; return <button type="button" key={item.id} aria-current={index === current ? 'step' : undefined} disabled={syncing} onClick={() => changeExercise(index)}>
        {image && <img src={`/assets/fitness-exercises/${image.id}-${image.pose === 'single' ? 'main' : 'start'}.webp`} alt="" loading="lazy"/>}<span><strong>{index + 1}. {item.name}</strong><small>{persistent?(saved?.results.filter(r=>r.exercise_id===item.id).length||0):(completed[item.id] || 0)}/{item.sets} séries</small></span>
      </button>; })}
    </nav></SmoothCollapse>
    <p className="business-muted fitness-session-note">{persistent?'As séries confirmadas ficam salvas. Cronômetros são locais; vibração depende do aparelho.':'Marcações e cronômetros valem somente nesta sessão e somem ao recarregar.'}</p>
  </div>;
}


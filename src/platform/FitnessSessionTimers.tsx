import { useEffect, useRef, useState, type CSSProperties } from 'react';
import '../fitness/fitness-premium.css';
import { remainingRestSeconds } from './fitnessRestTimer';

type Props = {
  contextKey: string;
  exerciseKey: string;
  restSeconds: number;
  restTrigger: number;
  onDismissRest?: () => void;
};
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Rest belongs to the training day. Execution time belongs to the exercise. */
export function FitnessSessionTimers(props: Props) {
  const [vibration, setVibration] = useState(false);
  const [sound,setSound]=useState(false);
  const audio=useRef<AudioContext|null>(null);
  const soundEnabled=useRef(false);
  const [soundNotice,setSoundNotice]=useState('');
  const changeSound=(enabled:boolean)=>{
    soundEnabled.current=enabled;setSound(enabled);setSoundNotice('');
    if(!enabled)return;
    try{audio.current??=new AudioContext();void audio.current.resume().catch(()=>setSoundNotice('Som indisponível; confira o aviso visual.'));}
    catch{soundEnabled.current=false;setSound(false);setSoundNotice('Som indisponível; confira o aviso visual.');}
  };
  const playSound=()=>{
    if(!soundEnabled.current||document.visibilityState!=='visible')return;
    try{
      const context=audio.current;if(!context||context.state!=='running'){setSoundNotice('Som indisponível; confira o aviso visual.');return;}
      const oscillator=context.createOscillator(),gain=context.createGain();
      oscillator.type='sine';oscillator.frequency.value=660;gain.gain.setValueAtTime(.06,context.currentTime);gain.gain.exponentialRampToValueAtTime(.001,context.currentTime+.25);
      oscillator.connect(gain);gain.connect(context.destination);oscillator.start();oscillator.stop(context.currentTime+.25);
      oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
    }catch{setSoundNotice('Som indisponível; confira o aviso visual.');}
  };
  useEffect(()=>()=>{if(audio.current)void audio.current.close().catch(()=>{});audio.current=null;},[]);
  return <SessionTimers key={props.contextKey} {...props} vibration={vibration} setVibration={setVibration} sound={sound} setSound={changeSound} playSound={playSound} soundNotice={soundNotice}/>;
}

function SessionTimers({ exerciseKey, restSeconds, restTrigger, onDismissRest, vibration, setVibration, sound, setSound, playSound, soundNotice }: Props & { vibration: boolean; setVibration: (enabled: boolean) => void; sound:boolean;setSound:(enabled:boolean)=>void;playSound:()=>void;soundNotice:string }) {
  const [exerciseSeconds, setExerciseSeconds] = useState(0);
  const [exerciseRunning, setExerciseRunning] = useState(false);
  const exerciseElapsed = useRef(0);
  const exerciseStart = useRef(0);
  const restControls = useRef<HTMLHeadingElement>(null);
  const [restDuration, setRestDuration] = useState(0);
  useEffect(() => {
    exerciseElapsed.current = 0;
    exerciseStart.current = 0;
    setExerciseSeconds(0);
    setExerciseRunning(false);
  }, [exerciseKey]);
  const [restRemaining, setRestRemaining] = useState(0);
  const [restRunning, setRestRunning] = useState(false);
  const [restFinished, setRestFinished] = useState(false);
  const restDeadline = useRef(0);
  const restPaused = useRef(0);
  const previousTrigger = useRef(restTrigger);
  const vibrationEnabled = useRef(vibration);
  const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const [vibrationNotice, setVibrationNotice] = useState('');

  useEffect(() => {
    if (!exerciseRunning) return;
    const update = () => setExerciseSeconds(Math.floor((exerciseElapsed.current + Math.max(0, Date.now() - exerciseStart.current)) / 1000));
    const timer = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    update();
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [exerciseRunning]);

  useEffect(() => {
    const increased = restTrigger > previousTrigger.current;
    previousTrigger.current = restTrigger;
    if (!increased) return;
    if (exerciseRunning) {
      exerciseElapsed.current += Math.max(0,Date.now()-exerciseStart.current);
      setExerciseSeconds(Math.floor(exerciseElapsed.current/1000));
      setExerciseRunning(false);
    }
    const duration = Number.isFinite(restSeconds) ? Math.max(0, Math.floor(restSeconds)) : 0;
    restDeadline.current = Date.now() + duration * 1000;
    restPaused.current = 0;
    setRestDuration(duration);
    setRestRemaining(duration);
    setRestFinished(false);
    setVibrationNotice('');
    setRestRunning(duration > 0);
  }, [restTrigger, restSeconds]);

  useEffect(() => {
    if (!restRunning) return;
    let finished = false;
    const update = () => {
      if (finished) return;
      const remaining = remainingRestSeconds(restDeadline.current, Date.now());
      setRestRemaining(remaining);
      if (remaining === 0) {
        finished = true;
        setRestRunning(false);
        setRestFinished(true);
        playSound();
        // Hidden documents cannot vibrate reliably. The visible completion stays
        // available on return; never request camera access or repeated alerts.
        if (vibrationEnabled.current && document.visibilityState === 'visible' && typeof navigator.vibrate === 'function') {
          try {
            if (!navigator.vibrate([200, 100, 200])) setVibrationNotice('O aparelho não confirmou a vibração. Confira o aviso na tela.');
          } catch { setVibrationNotice('A vibração está indisponível. Confira o aviso na tela.'); }
        }
      }
    };
    const timer = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    update();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pageshow', update);
    };
  }, [restRunning, restTrigger]);

  useEffect(() => () => {
    if (vibrationEnabled.current && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(0); } catch { /* Device capability is optional. */ }
    }
  }, []);

  const clearRest = () => {
    restDeadline.current = 0; restPaused.current = 0;
    setRestRemaining(0); setRestRunning(false); setRestFinished(false);
    onDismissRest?.();
  };
  const shiftRest = (deltaSeconds: number) => {
    if (restRemaining <= 0) return;
    if (restRunning) {
      restDeadline.current = Math.max(Date.now(), restDeadline.current + deltaSeconds * 1000);
      setRestRemaining(remainingRestSeconds(restDeadline.current, Date.now()));
    } else {
      restPaused.current = Math.max(0, restPaused.current + deltaSeconds * 1000);
      const next = Math.ceil(restPaused.current / 1000);
      if (next === 0) clearRest();
      else setRestRemaining(next);
    }
  };
  const pauseExercise = () => {
    exerciseElapsed.current += Math.max(0, Date.now() - exerciseStart.current);
    setExerciseSeconds(Math.floor(exerciseElapsed.current / 1000));
    setExerciseRunning(false);
  };

  return <section className="fitness-session-timers" aria-label="Cronômetros do treino">
    {(restRemaining > 0 || restFinished) && <button type="button" className="secondary-button fitness-rest-shortcut" onClick={() => restControls.current?.focus()}>
      {restFinished ? 'Descanso concluído' : `Descanso${restRunning ? '' : ' pausado'} · ${clock(restRemaining)}`}
    </button>}
    <div className="fitness-timer-card">
      <h5>Execução</h5>
      <output className="fitness-timer-value" role="timer" aria-live="off" aria-label={`Tempo de execução: ${exerciseSeconds} segundos`}>{clock(exerciseSeconds)}</output>
      <div className="fitness-session-actions">
        <button type="button" className="secondary-button" onClick={() => {
          if (exerciseRunning) pauseExercise();
          else { exerciseStart.current = Date.now(); setExerciseRunning(true); }
        }}>{exerciseRunning ? 'Pausar execução' : exerciseSeconds > 0 ? 'Continuar execução' : 'Iniciar execução'}</button>
        <button type="button" className="text-link" onClick={() => {
          exerciseElapsed.current = 0; exerciseStart.current = 0;
          setExerciseRunning(false); setExerciseSeconds(0);
        }}>Zerar execução</button>
      </div>
    </div>
    <div className="fitness-timer-card">
      <h5 ref={restControls} tabIndex={-1}>Descanso</h5>
      <div className="fp-timer-ring" style={{'--fp-ring':`${restFinished?100:restDuration>0?Math.max(0,Math.min(100,restRemaining/restDuration*100)):0}%`} as CSSProperties}><output className="fitness-timer-value" role="timer" aria-live="off" aria-label={`Descanso: ${restRemaining} segundos restantes`}>{clock(restRemaining)}</output></div>
      <p className="business-muted">{restFinished ? 'Descanso encerrado' : restRemaining > 0 ? restRunning ? 'Contando descanso' : 'Descanso pausado' : restSeconds > 0 ? `Começa ao concluir uma série · ${restSeconds} s` : 'Sem descanso definido na ficha'}</p>
      {restRemaining > 0 && <div className="fitness-session-actions">
        <button type="button" className="secondary-button" onClick={() => {
          if (restRunning) {
            restPaused.current = Math.max(0, restDeadline.current - Date.now());
            setRestRemaining(Math.ceil(restPaused.current / 1000)); setRestRunning(false);
          } else {
            restDeadline.current = Date.now() + restPaused.current; setRestRunning(true);
          }
        }}>{restRunning ? 'Pausar descanso' : 'Continuar descanso'}</button>
        <button type="button" className="secondary-button" onClick={() => shiftRest(-15)}>-15 s</button>
        <button type="button" className="secondary-button" onClick={() => shiftRest(15)}>+15 s</button>
        <button type="button" className="text-link" onClick={clearRest}>Encerrar descanso</button>
      </div>}
    </div>
    <label className="fitness-check fitness-timer-preference"><input type="checkbox" disabled={!canVibrate} checked={vibration} onChange={event => {
      const enabled = event.target.checked;
      vibrationEnabled.current = enabled; setVibration(enabled); setVibrationNotice('');
    }}/><span>Vibrar ao terminar o descanso{!canVibrate && ' · indisponível neste navegador'}</span></label>
    <label className="fitness-check fitness-timer-preference"><input type="checkbox" checked={sound} disabled={typeof AudioContext==='undefined'} onChange={event=>setSound(event.target.checked)}/><span>Som ao terminar o descanso</span></label>
    {soundNotice&&<p role="status">{soundNotice}</p>}
    <p className="business-muted fitness-timer-limit">Mantenha esta tela aberta. Som e vibração dependem do aparelho; não há alerta garantido com a tela bloqueada.</p>
    {restFinished && <div className="fitness-rest-finished" role="status">
      <strong>✓ Descanso concluído</strong><p>Confira a próxima série quando estiver pronto.</p>
      <button type="button" className="primary-button" onClick={clearRest}>Entendi</button>
    </div>}
    {vibrationNotice && <p role="status">{vibrationNotice}</p>}
  </section>;
}


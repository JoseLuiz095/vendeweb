import { FitnessPremiumShell, FitnessPremiumHero, FitnessContextHelp } from '../fitness/FitnessPremium';
import {FitnessJointTasks} from '../fitness/FitnessJointTasks';
import {FitnessReviewQueue} from '../fitness/FitnessReviewQueue';
import { useSearchParams } from 'react-router-dom';
import { professionalArea,type ProfessionalArea } from '../fitness/uxNavigation';
import { FitnessProfessionalDeliveries } from '../fitness/FitnessProfessionalDeliveries';
import { getSupabaseClient } from '../lib/supabase';
import {useEffect,useState,type ReactNode} from 'react';
import { restFetch } from '../lib/supabaseRest';
import { FitnessWorkouts } from './FitnessWorkouts';
import { FitnessNutrition } from './FitnessNutrition';
import { FitnessProfessionalFollowup } from './FitnessFollowup';
import './fitnessJourneys.css';
import '../fitness/fitness-office.css';
import {CalendarDays,ClipboardCheck,Dumbbell,Home,MessageSquare,Salad,Users} from 'lucide-react';
type Appointment={id:string;starts_at:string;status:string;service_name:string};
const appointmentLabels:Record<string,string>={scheduled:'Agendado',confirmed:'Confirmado',completed:'Concluído',cancelled:'Cancelado'};
export function FitnessProfessionalWorkspace({store,kind,messages}:{store:string;kind:'training'|'nutrition'|'general';messages?:ReactNode}){
 const [needsMfa,setNeedsMfa]=useState(false),[mfaCode,setMfaCode]=useState(''),[mfaBusy,setMfaBusy]=useState(false),[mfaError,setMfaError]=useState(''),[contextRevision,setContextRevision]=useState(0);
 const [available,setAvailable]=useState<boolean|null>(null),[contextError,setContextError]=useState('');
 useEffect(()=>{let live=true;setAvailable(null);setContextError('');void restFetch<{fitness:boolean;training:boolean;nutrition:boolean;needs_mfa:boolean}>('rpc/food_fitness_professional_areas_v1',{method:'POST',body:{p_store:store}}).then(value=>{if(live){setNeedsMfa(value.needs_mfa===true);setAvailable(value.fitness===true&&(kind==='training'?value.training:value.nutrition)===true)}}).catch(e=>{if(live)setContextError(e.message)});return()=>{live=false}},[store,kind,contextRevision]);
 const [params,setParams]=useSearchParams();
 const area=professionalArea(params.get('area-profissional'),kind);
 const setArea=(next:ProfessionalArea,followupTab?:'evolution'|'assessment')=>{const query=new URLSearchParams(params);query.set('area-profissional',next);if(followupTab)query.set('acompanhamento-profissional',followupTab);setParams(query);};
 const [appointments,setAppointments]=useState<Appointment[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 useEffect(()=>{if(!available)return;let live=true;setAppointments([]);setError('');setLoading(true);void restFetch<Appointment[]>('rpc/food_fitness_professional_agenda_v1',{method:'POST',body:{p_store:store}}).then(rows=>{if(!Array.isArray(rows))throw new Error('Resposta da agenda inválida.');if(live)setAppointments(rows)}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[store,kind,revision,available]);
 if(needsMfa)return <form className="business-form-grid" onSubmit={e=>{e.preventDefault();if(mfaBusy)return;setMfaBusy(true);setMfaError('');void(async()=>{const auth=getSupabaseClient().auth;const {data,error}=await auth.mfa.listFactors();if(error)throw error;const factor=data.totp.find(f=>f.status==='verified');if(!factor)throw new Error('Use o segundo fator cadastrado na conta ou solicite suporte.');const result=await auth.mfa.challengeAndVerify({factorId:factor.id,code:mfaCode});if(result.error)throw result.error;setMfaCode('');setNeedsMfa(false);setContextRevision(v=>v+1)})().catch(e=>setMfaError(e.message)).finally(()=>setMfaBusy(false))}}><h2>Confirme seu segundo fator</h2><label>Código do autenticador<input required pattern="[0-9]{6}" autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/\D/g,'').slice(0,6))}/></label><button className="primary-button" disabled={mfaBusy||mfaCode.length!==6}>Confirmar segundo fator</button>{mfaError&&<p role="alert">{mfaError}</p>}</form>;
 if(kind==='general'||available===false)return <>{messages}</>;
 if(contextError)return <p role="alert">{contextError}</p>;
 if(available===null)return <p role="status">Conferindo áreas de atendimento…</p>;
 const upcoming=appointments.filter(a=>['scheduled','confirmed'].includes(a.status)&&Date.parse(a.starts_at)>=Date.now())
  .sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
 const next=upcoming[0];
 const tabs=[{id:'routine',label:'Minha rotina',icon:Home},{id:'students',label:kind==='nutrition'?'Pacientes e avaliações':'Alunos e avaliações',icon:Users},{id:'agenda',label:'Minha agenda',icon:CalendarDays},{id:'content',label:kind==='nutrition'?'Planos alimentares':'Treinos e modelos',icon:kind==='nutrition'?Salad:Dumbbell},{id:'deliveries',label:kind==='nutrition'?'Planos para entregar':'Fichas para entregar',icon:ClipboardCheck},{id:'messages',label:'Conteúdo e avisos',icon:MessageSquare}];
 return <FitnessPremiumShell><section className="fitness-professional-workspace fitness-office fo-professional-layout"><nav className="fo-professional-nav fitness-area-nav" aria-label="Atendimento profissional">{tabs.map(({id,label,icon:Icon})=><button type="button" key={id} aria-pressed={area===id} onClick={()=>setArea(id as ProfessionalArea)}><Icon size={19} aria-hidden="true"/>{label}</button>)}</nav><div className="fo-professional-body">
 {area==='routine'&&<><FitnessPremiumHero eyebrow={kind==='nutrition'?'ROTINA DA NUTRICIONISTA':'ROTINA DO PERSONAL'} title={loading?'Preparando sua agenda':error?'Consulte sua rotina':next?'Próximo atendimento':'Organize seu próximo atendimento'} description={next&&!error?next.service_name+' · '+new Date(next.starts_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Atenda, revise e entregue somente o que pertence ao seu perfil.'}><button className="primary-button" type="button" onClick={()=>setArea('agenda')}>Abrir agenda</button></FitnessPremiumHero>
 <FitnessContextHelp actions={[
 {label:kind==='nutrition'?'Preparar plano':'Preparar treino',detail:'Modelos e rascunhos editáveis',onClick:()=>setArea('content')},
 {label:'Registrar avaliação',detail:'Medidas e revisão do profissional',onClick:()=>setArea('students','assessment')},
 {label:'Consultar entregas',detail:'Demandas do perfil',onClick:()=>setArea('deliveries')},
 {label:'Conteúdo e notificações',detail:'Posts, stories, calendário, avisos e IA sem dados pessoais',onClick:()=>setArea('messages')}
 ]}/><section className="business-card">
  <h2>{kind==='nutrition'?'Hoje na Nutrição':'Meu próximo atendimento'}</h2>
  {loading?<p role="status">Consultando agenda…</p>:error?<p role="alert">Não foi possível consultar a agenda. <button type="button" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</button></p>
   :next?<p><strong>{next.service_name}</strong> · {new Date(next.starts_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} · {appointmentLabels[next.status]}</p>
   :<p>Nenhum próximo atendimento atribuído ao seu perfil.</p>}
  <div className="business-actions">
   <button className="primary-button" type="button" onClick={()=>setArea('agenda')}>Ver minha agenda</button>
   <button className="secondary-button" type="button" onClick={()=>setArea('deliveries')}>Ver fila de entregas</button>
  </div>
  <div className="fitness-journey-start">
   <a href="#" onClick={e=>{e.preventDefault();setArea('content')}}><strong>{kind==='nutrition'?'Preparar plano alimentar':'Criar e atribuir treino'}</strong><span>Abra seus rascunhos e revise antes de entregar.</span></a>
   <a href="#" onClick={e=>{e.preventDefault();setArea('students','assessment')}}><strong>Avaliações da pessoa</strong><span>Selecione uma pessoa que autorizou seu perfil.</span></a>
  </div>
 </section></>}
 {area==='routine'&&<FitnessReviewQueue store={store}/>}
 <div hidden={area!=='deliveries'}>{kind==='training'?<FitnessProfessionalDeliveries store={store}/>:<FitnessJointTasks store={store} nutrition showEmpty={area==='deliveries'}/>}</div>
 <div hidden={area!=='content'}>{kind==='nutrition'?<FitnessNutrition store={store} editor/>:<FitnessWorkouts store={store} professional professionalPortal/>}</div>
 <div hidden={area!=='students'}><FitnessProfessionalFollowup store={store} kind={kind} syncNavigation/></div>
 <div hidden={area!=='messages'}>{messages}</div>
 {area==='agenda'&&<section className="business-card"><h2>Minha agenda</h2><p>Horário de Brasília · somente atendimentos atribuídos à sua conta.</p>{loading?<p role="status">Consultando agenda…</p>:error?<p role="alert">{error} <button type="button" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</button></p>:!appointments.length?<p>Nenhum atendimento encontrado.</p>:<ul className="fitness-records">{appointments.map(a=><li key={a.id}><strong>{a.service_name}</strong><span>{new Date(a.starts_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} · {appointmentLabels[a.status]||a.status}</span></li>)}</ul>}</section>}
 </div></section></FitnessPremiumShell>;
}



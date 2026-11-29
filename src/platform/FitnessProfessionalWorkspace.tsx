import { useEffect, useState } from 'react';
import { restFetch } from '../lib/supabaseRest';
import { FitnessWorkouts } from './FitnessWorkouts';
import { FitnessNutrition } from './FitnessNutrition';
import { FitnessProfessionalFollowup } from './FitnessFollowup';
import './fitnessJourneys.css';
type Appointment={id:string;starts_at:string;status:string;service_name:string};
const appointmentLabels:Record<string,string>={scheduled:'Agendado',confirmed:'Confirmado',completed:'Concluído',cancelled:'Cancelado'};
export function FitnessProfessionalWorkspace({store,kind}:{store:string;kind:'training'|'nutrition'|'general'}){
 const [available,setAvailable]=useState<boolean|null>(null),[contextError,setContextError]=useState('');
 useEffect(()=>{let live=true;setAvailable(null);setContextError('');void restFetch<{fitness:boolean;training:boolean;nutrition:boolean}>('rpc/food_fitness_professional_areas_v1',{method:'POST',body:{p_store:store}}).then(value=>{if(live)setAvailable(value.fitness===true&&(kind==='training'?value.training:value.nutrition)===true)}).catch(e=>{if(live)setContextError(e.message)});return()=>{live=false}},[store,kind]);
 const [area,setArea]=useState('routine'),[appointments,setAppointments]=useState<Appointment[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 useEffect(()=>{if(!available)return;let live=true;setAppointments([]);setError('');setLoading(true);void restFetch<Appointment[]>('rpc/food_fitness_professional_agenda_v1',{method:'POST',body:{p_store:store}}).then(rows=>{if(!Array.isArray(rows))throw new Error('Resposta da agenda inválida.');if(live)setAppointments(rows)}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[store,kind,revision,available]);
 if(kind==='general'||available===false)return null;
 if(contextError)return <p role="alert">{contextError}</p>;
 if(available===null)return <p role="status">Conferindo áreas de atendimento…</p>;
 const tabs=[['routine','Minha rotina'],['content',kind==='nutrition'?'Planos alimentares':'Fichas de treino'],['students',kind==='nutrition'?'Pacientes e avaliações':'Alunos e evolução'],['agenda','Agenda']];
 return <section className="fitness-professional-workspace"><nav className="fitness-area-nav" aria-label="Atendimento profissional">{tabs.map(([id,label])=><button type="button" key={id} aria-pressed={area===id} onClick={()=>setArea(id)}>{label}</button>)}</nav>
 {area==='routine'&&<section className="business-card"><h2>Atendimento individual</h2><p>Prepare o conteúdo e acompanhe apenas alunos que autorizaram seu perfil.</p><div className="fitness-journey-start"><a href="#" onClick={e=>{e.preventDefault();setArea('content')}}><strong>{kind==='nutrition'?'Preparar plano alimentar':'Criar e atribuir treino'}</strong><span>Rascunho, revisão e aprovação separados.</span></a><a href="#" onClick={e=>{e.preventDefault();setArea('students')}}><strong>Acompanhar aluno</strong><span>Consulte autorizações e resultados do atendimento.</span></a></div></section>}
 <div hidden={area!=='content'}>{kind==='nutrition'?<FitnessNutrition store={store} editor/>:<FitnessWorkouts store={store} professional/>}</div>
 <div hidden={area!=='students'}><FitnessProfessionalFollowup store={store} kind={kind}/></div>
 {area==='agenda'&&<section className="business-card"><h2>Minha agenda</h2><p>Horário de Brasília · somente atendimentos atribuídos à sua conta.</p>{loading?<p role="status">Consultando agenda…</p>:error?<p role="alert">{error} <button type="button" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</button></p>:!appointments.length?<p>Nenhum atendimento encontrado.</p>:<ul className="fitness-records">{appointments.map(a=><li key={a.id}><strong>{a.service_name}</strong><span>{new Date(a.starts_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} · {appointmentLabels[a.status]||a.status}</span></li>)}</ul>}</section>}
 </section>;
}

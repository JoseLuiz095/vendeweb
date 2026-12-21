import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import type {AuthorizedStudent} from '../platform/professionalApi';
import {fitnessFollowupApi,type TrainingSession} from '../services/fitnessFollowupApi';
import {fitnessApi} from '../services/fitnessApi';
import {summarizeTraining} from '../workbench/pilotOperations';
import {officePaths} from './officeModel';
import '../workbench/pilot-operations.css';
export default function FitnessAttention({store,students}:{store:string;students:AuthorizedStudent[]}){
 const authorized=students.filter(s=>s.purpose==='training');
 const [student,setStudent]=useState(''),[days,setDays]=useState('7'),[retry,setRetry]=useState(0);
 const selected=authorized.find(s=>s.student_user_id===student);
 const [result,setResult]=useState<{store:string;student:string;sessions:TrainingSession[];assigned:string[]|null}|null>(null),[error,setError]=useState('');
 const selectedUser=selected?.student_user_id,selectedClient=selected?.client_id;
 useEffect(()=>{
  setResult(null);setError('');
  if(!selectedUser||!selectedClient)return;
  let alive=true;
  void Promise.all([
   fitnessFollowupApi.history(store,selectedUser),
   fitnessApi.activeAssignments(store,selectedClient).then(rows=>rows.filter(row=>!row.superseded_at).map(row=>row.workout_id)).catch(()=>null),
  ]).then(([sessions,assigned])=>{
   if(!Array.isArray(sessions))throw new Error('Histórico inválido.');
   if(alive)setResult({store,student:selectedUser,sessions,assigned});
  }).catch(e=>{if(alive)setError(e.message||'Não foi possível consultar o histórico.');});
  return()=>{alive=false;};
 },[store,selectedUser,selectedClient,retry]);
 const current=result?.store===store&&result.student===selectedUser?result:null;
 const summary=current?summarizeTraining(current.sessions,Number(days)):null;
 const firstPending=current&&current.sessions.length<100&&current.assigned?.find(workout=>!current.sessions.some(s=>s.workout_id===workout&&s.status==='completed'&&s.completed_at));
 return <section className="fo-panel pilot-section"><h2>Check-in do aluno</h2><p>Revise registros e solicitações de orientação de um aluno que autorizou seu acompanhamento. Nenhum diagnóstico ou orientação é gerado automaticamente.</p>
 <div className="pilot-controls"><label>Aluno autorizado<select value={selected?.student_user_id||''} onChange={e=>setStudent(e.target.value)}><option value="">Escolher aluno</option>{authorized.map(s=><option key={s.student_user_id} value={s.student_user_id}>{s.name}</option>)}</select></label><label>Intervalo de acompanhamento<select value={days} onChange={e=>setDays(e.target.value)}><option value="7">7 dias</option><option value="14">14 dias</option><option value="30">30 dias</option></select></label></div>
 {!authorized.length&&<p>Nenhum aluno com autorização de treinamento disponível.</p>}
 {selected&&(error?<p role="alert">{error} <button onClick={()=>setRetry(n=>n+1)} type="button">Tentar novamente</button></p>:!summary?<p role="status">Consultando histórico autorizado…</p>:<><div className="pilot-kpis"><div className="pilot-kpi"><small>Último treino concluído registrado</small><strong>{summary.latest?new Date(summary.latest).toLocaleDateString('pt-BR'):'Sem registro'}</strong></div><div className="pilot-kpi"><small>Treinos sem revisão</small><strong>{summary.needsReview}</strong></div><div className="pilot-kpi"><small>Pedidos de orientação sem revisão</small><strong>{summary.requests}</strong></div></div>{summary.needsContact&&<p className="pilot-alert">Considere realizar um check-in. A falta de registros não significa falta de treino.</p>}<Link className="secondary-button" to={officePaths.care}>Abrir acompanhamento profissional</Link></>)}
 {selected&&current&&<>
  {current.assigned===null?<p>Não foi possível conferir as atribuições.</p>:!current.assigned.length?<p>Nenhuma ficha ativa encontrada para este aluno.</p>:firstPending&&<p>Ficha atribuída com primeira sessão ainda sem registro de conclusão. <Link to={`${officePaths.training}?person=${encodeURIComponent(selected.client_id)}&ficha=${encodeURIComponent(firstPending)}`}>Abrir treino e registrar próximo contato</Link></p>}
  <Link className="secondary-button" to={`${officePaths.people}?person=${encodeURIComponent(selected.client_id)}&area=evolution`}>Abrir evolução deste aluno</Link>
 </>}
 </section>
}

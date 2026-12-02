import { useCallback,useEffect,useState } from 'react';
import { fitnessOffersApi,type FitnessDeliveryTask } from '../services/fitnessOffersApi';
import { FitnessWorkouts } from '../platform/FitnessWorkouts';
import { OfficeError } from './OfficePrimitives';
import '../platform/fitnessCommerce.css';

export function FitnessProfessionalDeliveries({store}:{store:string}){
 const [tasks,setTasks]=useState<FitnessDeliveryTask[]>([]),[selected,setSelected]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0),[notice,setNotice]=useState('');
 useEffect(()=>{let live=true;setLoading(true);setError('');setTasks([]);void fitnessOffersApi.professionalDeliveries(store).then(rows=>{if(!Array.isArray(rows))throw new Error('Resposta das entregas inválida.');if(live)setTasks(rows)}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[store,revision]);
 useEffect(()=>{setSelected('');setNotice('')},[store]);
 const refresh=useCallback(async()=>{setSelected('');setNotice('Entrega de treinamento registrada. Outras etapas da mesma contratação, quando contratadas, permanecem com seus responsáveis.');setRevision(v=>v+1)},[]);
 const task=tasks.find(t=>t.id===selected);
 return <section className="fo-stack" aria-label="Entregas do profissional"><div className="fo-panel fo-stack"><div className="fo-panel-heading"><h2>Fichas para entregar</h2><button type="button" className="secondary-button" disabled={loading||Boolean(selected)} onClick={()=>setRevision(v=>v+1)}>Atualizar minhas entregas</button></div><p>Atendimentos pagos atribuídos ao seu perfil, com autorização ativa. A conferência do recebimento pertence à gestão.</p>{notice&&<p role="status">{notice}</p>}{error?<OfficeError message={error} retry={()=>setRevision(v=>v+1)}/>:loading?<p role="status">Consultando suas entregas…</p>:!tasks.length?<p>Nenhuma ficha personalizada aguarda sua entrega.</p>:tasks.map(t=><article className="fitness-next-task" key={t.id}><h3>{t.student_name||'Aluno vinculado'}</h3><p>{t.offer_name}</p><button type="button" className="primary-button" disabled={Boolean(selected)&&selected!==t.id} onClick={()=>setSelected(t.id)}>Preparar entrega para {t.student_name||'este aluno'}</button></article>)}</div>{task&&<button type="button" className="secondary-button" onClick={()=>{if(window.confirm('Fechar a preparação? Alterações ainda não salvas no editor serão descartadas.'))setSelected('')}}>Voltar às minhas entregas</button>}{task&&<FitnessWorkouts key={`${store}:${task.id}`} store={store} professional professionalPortal contextClient={task.client_id} deliveryOrder={task} onDelivered={refresh}/>}</section>;
}

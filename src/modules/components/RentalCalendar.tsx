import {useEffect,useState} from 'react';
import type {RentalAsset,RentalReservation} from '../types';
import {hasRentalLogistics,rentalLogisticsTasks,rentalSituation,rentalSituationLabels} from '../rentals';
import {restFetch} from '../../lib/supabaseRest';
import {addDays,dayKey,rentalDayRows,logisticsWarnings,type RentalLogistics} from '../../workbench/pilotOperations';
import '../../workbench/pilot-operations.css';
const time=(s:string)=>new Date(s).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
export default function RentalCalendar({store,assets,reservations,name,open,selectPeriod}:{store:string;assets:RentalAsset[];reservations:RentalReservation[];name:(id:string)=>string;open:(id:string)=>void;selectPeriod:(start:string,end:string)=>void}){
 const [selected,setSelected]=useState(()=>dayKey(new Date())),[equipment,setEquipment]=useState(''),[view,setView]=useState('week'),[revision,setRevision]=useState(0);
 const [responsible, setResponsible] = useState('');
 const [taskStatus, setTaskStatus] = useState<'pending' | 'completed' | 'all'>('pending');
 const [logistics,setLogistics]=useState<{store:string;rows:RentalLogistics[]}|null>(null),[error,setError]=useState('');
 const orderIds=[...new Set(reservations.filter(r => hasRentalLogistics(r) || r.status === 'requested').map(r=>r.order_id).filter((id):id is string=>Boolean(id)))].sort();
 const idsKey=orderIds.join(',');
 useEffect(()=>{let alive=true;setLogistics(null);setError('');const ids=idsKey?idsKey.split(','):[];void(async()=>{const rows:RentalLogistics[]=[];for(let offset=0;offset<ids.length;offset+=40){const batch=ids.slice(offset,offset+40);const data=await restFetch<RentalLogistics[]>(`food_rental_event_logistics?select=order_id,responsible,address,delivery_at,collection_at,notes&store_id=eq.${encodeURIComponent(store)}&order_id=in.(${batch.map(encodeURIComponent).join(',')})`);if(!Array.isArray(data))throw new Error('Resposta logística inválida.');rows.push(...data);}if(alive)setLogistics({store,rows});})().catch(e=>{if(alive)setError(e.message||'Logística indisponível.');});return()=>{alive=false};},[store,idsKey,revision,reservations]);
 const scoped=reservations.filter(r=>!equipment||r.offer_id===equipment);
 const first=view==='month'?selected.slice(0,7)+'-01':selected;
 const count=view==='day'?1:7;
 const monthDate=new Date(first+'T12:00:00');
 const length=view==='month'?new Date(monthDate.getFullYear(),monthDate.getMonth()+1,0).getDate():count;
 const dates=Array.from({length},(_,i)=>addDays(first,i));
 const visible=rentalDayRows(scoped,selected);
 const current=logistics?.store===store?logistics.rows:null;
 const warnings=current?logisticsWarnings(scoped,current):[];
 const tasks = current ? rentalLogisticsTasks(scoped, current, timestamp => dayKey(timestamp) === selected) : [];
 const team = [...new Set(tasks.map(task => task.event.responsible?.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
 const staffFilter = team.some(person => 'person:' + person === responsible) || responsible === 'unassigned' ? responsible : '';
 const visibleTasks = tasks.filter(task => {
  const staff = task.event.responsible?.trim();
  const matchesStaff = !staffFilter || (staffFilter === 'unassigned' ? !staff : 'person:' + staff === staffFilter);
  const matchesStatus = taskStatus === 'all' || task.completed === (taskStatus === 'completed');
  return matchesStaff && matchesStatus;
 });
 return <section className="module-card pilot-section"><h2>Agenda de eventos e logística</h2><p>Selecione um dia para organizar a operação. A agenda mostra os registros; consulte a disponibilidade no servidor antes de confirmar novas reservas.</p>
 <div className="pilot-controls"><label>Data<input type="date" value={selected} onChange={e=>{if(e.target.value)setSelected(e.target.value);}}/></label><label>Visualização<select value={view} onChange={e=>setView(e.target.value)}><option value="day">Dia</option><option value="week">7 dias</option><option value="month">Mês</option></select></label><label>Equipamento<select value={equipment} onChange={e=>setEquipment(e.target.value)}><option value="">Todos</option>{assets.map(a=><option key={a.offer_id} value={a.offer_id}>{name(a.offer_id)}</option>)}</select></label></div>
 <div className="pilot-calendar">{dates.map(d=><button key={d} type="button" aria-pressed={selected===d} onClick={()=>setSelected(d)} aria-label={d+' · '+rentalDayRows(scoped,d).length+' reservas'}><small>{new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'short'})}</small><strong>{d.slice(8)}</strong><small>{rentalDayRows(scoped,d).length} res.</small></button>)}</div>
 <h3>{selected.split('-').reverse().join('/')}</h3><button type="button" className="button" onClick={()=>selectPeriod(selected+'T00:00',addDays(selected,1)+'T00:00')}>Preparar consulta de disponibilidade deste dia</button>
 <div className="pilot-list">{visible.map(r=><article key={r.id}><div><strong>{name(r.offer_id)}</strong><p>{time(r.starts_at)} → {time(r.ends_at)}</p><p>{rentalSituationLabels[rentalSituation(r)]}</p></div><button type="button" className="button" onClick={()=>open(r.id)}>Abrir reserva</button></article>)}</div>{!visible.length&&<p>Sem reservas registradas para o dia e filtro.</p>}
 <h3>Roteiro de montagens e retiradas</h3>
 {error?<p role="alert">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></p>:!current?<p role="status">Consultando logística…</p>:<>
  <div className="pilot-controls">
   <label>Responsável pela logística
    <select value={staffFilter} onChange={event => setResponsible(event.target.value)}>
     <option value="">Toda a equipe</option><option value="unassigned">Sem responsável</option>
     {team.map(person => <option key={person} value={'person:' + person}>{person}</option>)}
    </select>
   </label>
   <label>Situação da tarefa
    <select value={taskStatus} onChange={event => setTaskStatus(event.target.value as typeof taskStatus)}>
     <option value="pending">Pendentes</option><option value="completed">Concluídas</option><option value="all">Todas</option>
    </select>
   </label>
  </div>
  <p className="pilot-note">O roteiro reúne reservas confirmadas e equipamentos com saída registrada. A confirmação de saída e devolução acontece na reserva.</p>
  <div className="pilot-list">{visibleTasks.map(task => <article key={task.event.order_id + task.label}>
   <div><strong>{task.label} · {time(task.at)}</strong>
    <p>{task.assigned.map(reservation => name(reservation.offer_id)).join(' + ')}</p>
    <p>{task.event.responsible || 'Responsável a definir'} · {task.event.address || 'Local a definir'}</p>
    <p>{task.completed ? 'Concluída' : 'Pendente'}</p>
   </div>
   <button className="button" type="button" onClick={() => open(task.nextId)}>Abrir reserva da tarefa</button>
  </article>)}</div>
  {!visibleTasks.length && <p>Nenhuma montagem ou retirada para esta data e filtros.</p>}{warnings.length>0&&<div className="pilot-alert"><strong>Conferir sobreposição de logística</strong><p>Eventos diferentes usam o mesmo tipo de equipamento em horários sobrepostos. Confira unidades, transporte e montagem antes de confirmar.</p>{warnings.slice(0,20).map(w=><p key={w.a+w.b}>{name(w.offer)}: <button type="button" onClick={()=>open(w.a)}>Reserva {w.a.slice(0,8)}</button> × <button type="button" onClick={()=>open(w.b)}>Reserva {w.b.slice(0,8)}</button></p>)}{warnings.length>20&&<p>Mais {warnings.length-20} sobreposições.</p>}</div>}</>}
 </section>;
}

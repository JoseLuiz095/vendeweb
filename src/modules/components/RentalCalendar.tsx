import {useEffect,useState} from 'react';
import type {RentalAsset,RentalReservation} from '../types';
import {rentalSituation,rentalSituationLabels} from '../rentals';
import {restFetch} from '../../lib/supabaseRest';
import {addDays,dayKey,rentalDayRows,logisticsWarnings,type RentalLogistics} from '../../workbench/pilotOperations';
import '../../workbench/pilot-operations.css';
const time=(s:string)=>new Date(s).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
export default function RentalCalendar({store,assets,reservations,name,open,selectPeriod}:{store:string;assets:RentalAsset[];reservations:RentalReservation[];name:(id:string)=>string;open:(id:string)=>void;selectPeriod:(start:string,end:string)=>void}){
 const [selected,setSelected]=useState(()=>dayKey(new Date())),[equipment,setEquipment]=useState(''),[view,setView]=useState('week'),[revision,setRevision]=useState(0);
 const [logistics,setLogistics]=useState<{store:string;rows:RentalLogistics[]}|null>(null),[error,setError]=useState('');
 const orderIds=[...new Set(reservations.filter(r=>!r.returned_at&&(r.status==='reserved'||r.status==='requested'||Boolean(r.checked_out_at))).map(r=>r.order_id).filter((id):id is string=>Boolean(id)))].sort();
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
 const tasks=current?.flatMap(l=>{const assigned=scoped.filter(r=>r.order_id===l.order_id&&!r.returned_at);if(!assigned.length)return [];return ([['Entrega / montagem',l.delivery_at],['Retirada',l.collection_at]] as const).filter(([,at])=>at&&dayKey(at)===selected).map(([label,at])=>({label,at:at!,l,assigned}));}).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))||[];
 return <section className="module-card pilot-section"><h2>Agenda de eventos e logística</h2><p>Selecione um dia para organizar a operação. A agenda mostra os registros; consulte a disponibilidade no servidor antes de confirmar novas reservas.</p>
 <div className="pilot-controls"><label>Data<input type="date" value={selected} onChange={e=>{if(e.target.value)setSelected(e.target.value);}}/></label><label>Visualização<select value={view} onChange={e=>setView(e.target.value)}><option value="day">Dia</option><option value="week">7 dias</option><option value="month">Mês</option></select></label><label>Equipamento<select value={equipment} onChange={e=>setEquipment(e.target.value)}><option value="">Todos</option>{assets.map(a=><option key={a.offer_id} value={a.offer_id}>{name(a.offer_id)}</option>)}</select></label></div>
 <div className="pilot-calendar">{dates.map(d=><button key={d} type="button" aria-pressed={selected===d} onClick={()=>setSelected(d)} aria-label={d+' · '+rentalDayRows(scoped,d).length+' reservas'}><small>{new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'short'})}</small><strong>{d.slice(8)}</strong><small>{rentalDayRows(scoped,d).length} res.</small></button>)}</div>
 <h3>{selected.split('-').reverse().join('/')}</h3><button type="button" className="button" onClick={()=>selectPeriod(selected+'T00:00',addDays(selected,1)+'T00:00')}>Preparar consulta de disponibilidade deste dia</button>
 <div className="pilot-list">{visible.map(r=><article key={r.id}><div><strong>{name(r.offer_id)}</strong><p>{time(r.starts_at)} → {time(r.ends_at)}</p><p>{rentalSituationLabels[rentalSituation(r)]}</p></div><button type="button" className="button" onClick={()=>open(r.id)}>Abrir reserva</button></article>)}</div>{!visible.length&&<p>Sem reservas registradas para o dia e filtro.</p>}
 <h3>Montagens e retiradas</h3>{error?<p role="alert">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></p>:!current?<p role="status">Consultando logística…</p>:<><div className="pilot-list">{tasks.map(t=><article key={t.l.order_id+t.label}><div><strong>{t.label} · {time(t.at)}</strong><p>{t.assigned.map(r=>name(r.offer_id)).join(' + ')}</p><p>{t.l.responsible||'Responsável a definir'} · {t.l.address||'Local a definir'}</p></div><button className="button" type="button" onClick={()=>open(t.assigned[0].id)}>Abrir evento</button></article>)}</div>{!tasks.length&&<p>Nenhuma tarefa logística cadastrada para este dia.</p>}{warnings.length>0&&<div className="pilot-alert"><strong>Conferir sobreposição de logística</strong><p>Eventos diferentes usam o mesmo tipo de equipamento em horários sobrepostos. Confira unidades, transporte e montagem antes de confirmar.</p>{warnings.slice(0,20).map(w=><p key={w.a+w.b}>{name(w.offer)}: <button type="button" onClick={()=>open(w.a)}>Reserva {w.a.slice(0,8)}</button> × <button type="button" onClick={()=>open(w.b)}>Reserva {w.b.slice(0,8)}</button></p>)}{warnings.length>20&&<p>Mais {warnings.length-20} sobreposições.</p>}</div>}</>}
 </section>;
}

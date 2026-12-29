import {useEffect,useState} from 'react';
import {restFetch} from '../../lib/supabaseRest';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import type {ModuleCommand} from './OffersPanel';
type EventReservation = { id: string; name: string; situation: string };
type Details={responsible:string;address:string;delivery_at:string;collection_at:string;notes:string};
const empty:Details={responsible:'',address:'',delivery_at:'',collection_at:'',notes:''};
const local=(value:string)=>{if(!value)return '';const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
export default function RentalEventLogistics({store,order,reservations,onOpenReservation,command,busy}:{store:string;order:string;reservations:EventReservation[];onOpenReservation:(id:string)=>void;command:ModuleCommand;busy:boolean}){
 const [data,setData]=useState(empty),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{let live=true;setData(empty);setError('');setLoading(true);void restFetch<Details[]>(`food_rental_event_logistics?select=responsible,address,delivery_at,collection_at,notes&store_id=eq.${encodeURIComponent(store)}&order_id=eq.${encodeURIComponent(order)}`).then(rows=>{if(live&&rows[0])setData({...rows[0],delivery_at:local(rows[0].delivery_at),collection_at:local(rows[0].collection_at)})}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[store,order]);
 return <SmoothCollapse className="module-card" variant="bare" title="Equipamentos e logística do evento"><ul className="ops-stack" aria-label="Reservas de equipamento deste evento">
   {reservations.map((reservation)=><li key={reservation.id}><strong>{reservation.name}</strong>
     <p>Reserva {reservation.id.slice(0,8)} · {reservation.situation}</p>
     <button type="button" className="button" onClick={()=>onOpenReservation(reservation.id)}>Conferir reserva {reservation.id.slice(0,8)}</button>
   </li>)}
 </ul><p>Os horários de montagem e retirada entram na conferência de disponibilidade do evento.</p>{error&&<p role="alert">{error}</p>}{loading?<p role="status">Consultando o evento…</p>:<form onSubmit={e=>{e.preventDefault();void command('rental_logistics',{order_id:order,...data,delivery_at:data.delivery_at?new Date(data.delivery_at).toISOString():null,collection_at:data.collection_at?new Date(data.collection_at).toISOString():null})}}><fieldset disabled={busy||!!error}><legend>Próximas ações do evento</legend><label>Responsável pela operação<input maxLength={120} value={data.responsible} onChange={e=>setData({...data,responsible:e.target.value})}/></label><label>Local de entrega / montagem<input maxLength={500} value={data.address} onChange={e=>setData({...data,address:e.target.value})}/></label><div className="module-grid"><label>Entrega / montagem prevista<input type="datetime-local" value={data.delivery_at} onChange={e=>setData({...data,delivery_at:e.target.value})}/></label><label>Retirada prevista<input type="datetime-local" min={data.delivery_at||undefined} value={data.collection_at} onChange={e=>setData({...data,collection_at:e.target.value})}/></label></div><label>Instruções da equipe<textarea maxLength={2000} value={data.notes} onChange={e=>setData({...data,notes:e.target.value})}/></label><button className="button" disabled={busy}>Salvar planejamento do evento</button></fieldset></form>}</SmoothCollapse>;
}

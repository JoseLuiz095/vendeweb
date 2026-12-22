import {useEffect,useState} from 'react';
import {beautyApi,dayLocal,statusLabels,timeLocal,type Appointment,type Snapshot} from './api';

export const changeDate=(d:string,n:number)=>dayLocal(new Date(new Date(d+'T12:00:00-03:00').getTime()+n*86400000));
const weekStart=(day:string)=>changeDate(day,-((new Date(day+'T12:00:00-03:00').getUTCDay()+6)%7));
const dateLabel=(day:string)=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',weekday:'short',day:'2-digit',month:'2-digit'}).format(new Date(day+'T12:00:00-03:00'));
type Brief=Pick<Appointment,'id'|'staff_id'|'starts_at'|'ends_at'|'status'|'customer_name'|'items'>;
const brief=(rows:Appointment[]):Brief[]=>rows.map(({id,staff_id,starts_at,ends_at,status,customer_name,items})=>({id,staff_id,starts_at,ends_at,status,customer_name,items}));

export function WeeklyAgenda({store,day,provider,snapshot,onOpenDay}:{store:string;day:string;provider:string;snapshot:Snapshot;onOpenDay:(day:string)=>void}){
 const start=weekStart(day);
 const [week,setWeek]=useState<{key:string;days:Record<string,Brief[]>;failed:string[]} | null>(null);
 const [attempt,setAttempt]=useState(0);
 const key=store+':'+start+':'+day+':'+attempt;
 useEffect(()=>{
  let active=true;
  const dates=Array.from({length:7},(_,i)=>changeDate(start,i));
  const days:Record<string,Brief[]>={[day]:brief(snapshot.appointments)};
  const failed:string[]=[];
  setWeek(null);
  // Reuse the selected day's snapshot and query only the other dates, one at a time.
  void (async()=>{
   for(const date of dates){
    if(!active)return;
    if(date===day)continue;
    try{days[date]=brief((await beautyApi.snapshot(store,date)).appointments)}
    catch{failed.push(date)}
   }
   if(active)setWeek({key,days,failed});
  })();
  return()=>{active=false};
 },[store,start,day,snapshot,key]);
 const current=week?.key===key?week:null;
 return <section className="beauty-stack" aria-label="Agenda semanal">
  <div className="beauty-row"><h2>Semana de {dateLabel(start)} a {dateLabel(changeDate(start,6))}</h2>{current?.failed.length?<button className="secondary-button" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</button>:null}</div>
  {!current?<p role="status">Carregando agenda semanal…</p>:<div className="beauty-week">
   {Array.from({length:7},(_,i)=>changeDate(start,i)).map(date=>{
    const rows=(current.days[date]||[]).filter(a=>!provider||a.staff_id===provider).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
    const booked=rows.filter(a=>!['cancelled','expired','no_show'].includes(a.status));
    const missed=rows.filter(a=>a.status==='no_show').length;
    return <section className="beauty-week-day" key={date} aria-label={dateLabel(date)}>
     <button type="button" className="secondary-button beauty-week-open" onClick={()=>onOpenDay(date)} aria-label={'Abrir dia '+date}>{dateLabel(date)}</button>
     {current.failed.includes(date)?<p role="alert">Não foi possível consultar este dia.</p>:<>
      <p className="beauty-muted">{booked.length} atendimento(s) · {missed} falta(s)</p>
      {!rows.length?<p>Sem agendamentos registrados.</p>:rows.map(a=><button type="button" className="beauty-week-entry" key={a.id} onClick={()=>onOpenDay(date)}>
       <strong>{timeLocal(a.starts_at)}–{timeLocal(a.ends_at)}</strong>
       <span>{a.customer_name} · {snapshot.staff.find(s=>s.id===a.staff_id)?.name||'Profissional'}</span>
       <small>{a.items.map(i=>i.name+' ('+i.label+')').join(', ')}</small>
       <small>{statusLabels[a.status]}</small>
      </button>)}
     </>}
    </section>
   })}
  </div>}
 </section>
}

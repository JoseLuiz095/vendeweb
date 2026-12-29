import {useState} from 'react';
import {SmoothCollapse} from '../components/ui/MotionPrimitives';
import {getWhatsAppUrl} from '../utils/whatsapp';
import {beautyApi,dateTime,dayLocal,money,type Appointment,type Lead,type Snapshot} from './api';

export function WaitlistOffers({booking, snapshot, store, slug}: {
 booking: Appointment;
 snapshot: Snapshot;
 store: string;
 slug: string;
}) {
 const [draft,setDraft]=useState<{lead:Lead;message:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const provider=snapshot.staff.find(s=>s.id===booking.staff_id&&s.active);
 const starts=new Date(booking.starts_at);
 const deadline=starts.getTime()-snapshot.settings.lead_minutes*60_000;
 const availableMinutes=(Date.parse(booking.ends_at)-starts.getTime())/60_000;
 const waiting=snapshot.leads.filter(l=>l.type==='waitlist'&&l.status!=='closed');
 const candidates=waiting.flatMap(lead=>{
  const variant=snapshot.variants.find(v=>v.id===lead.variant_id&&v.active);
  const service=snapshot.services.find(s=>s.id===variant?.service_id&&s.active);
  return variant&&service&&provider?.service_ids.includes(service.id)&&
    booking.items.some(item=>item.service_id===service.id)&&
    variant.minutes+variant.buffer_minutes<=availableMinutes&&
    (!lead.staff_id||lead.staff_id===provider.id)?[{lead,variant,service}]:[];
 }).reverse();

 async function review(lead:Lead, variant:string, service:string) {
  setBusy(true);
  setDraft(null);
  setError('');
  try {
   const quote=await beautyApi.slots(store,[variant],booking.staff_id,dayLocal(starts));
   if(quote.minutes>availableMinutes||!quote.slots.some(slot=>Date.parse(slot)===starts.getTime())){
    setError('Este horário já não está disponível para o serviço solicitado.');
    return;
   }
   const url=new URL('/'+encodeURIComponent(slug),window.location.origin);
   url.search=new URLSearchParams({encaixe:variant,profissional:booking.staff_id,horario:booking.starts_at}).toString();
   const payment=quote.deposit_cents? ' Sinal previsto: '+money(quote.deposit_cents)+'.':'';
   setDraft({lead,message:'Olá, '+lead.name+'! Abriu um horário para '+service+' com '+provider?.name+
    ' em '+dateTime(booking.starts_at)+'. Total previsto: '+money(quote.total_cents)+'.'+payment+
    ' Consulte e confirme até '+dateTime(new Date(deadline).toISOString())+
    ', enquanto o horário estiver disponível: '+url.href});
  } catch (cause) {
   setError((cause as Error).message);
  } finally {
   setBusy(false);
  }
 }

 return <SmoothCollapse title="Oferecer encaixe da lista de espera" variant="bare">
  {!snapshot.settings.public_enabled||!slug||Date.now()>=deadline?
   <p>Para enviar o convite, o horário precisa estar dentro da antecedência da agenda online.</p>:
   <>
    {candidates.length===0&&<p>Nenhuma solicitação com serviço, duração e profissional compatíveis.</p>}
    {candidates.map(({lead,variant,service})=><div className="beauty-row" key={lead.id}>
     <div><strong>{lead.name} · {service.name} ({variant.label})</strong><p>{lead.description}</p></div>
     <button type="button" className="secondary-button" disabled={busy}
      onClick={()=>void review(lead,variant.id,service.name+' ('+variant.label+')')}>Revisar convite</button>
    </div>)}
    {waiting.some(l=>!l.variant_id)&&<p><a href="/admin/beleza?tab=solicitacoes">Revisar pedidos sem serviço definido</a></p>}
    {draft&&candidates.some(({lead})=>lead.id===draft.lead.id)&&<div className="beauty-stack">
     <label>Mensagem para {draft.lead.name}<textarea value={draft.message}
      onChange={e=>setDraft({...draft,message:e.target.value})}/></label>
     <a className="secondary-button" href={getWhatsAppUrl(draft.lead.phone,draft.message)}
      target="_blank" rel="noreferrer">Abrir WhatsApp para enviar</a>
    </div>}
    {error&&<p role="alert">{error}</p>}
   </>}
 </SmoothCollapse>;
}

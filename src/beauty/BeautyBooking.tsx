import {useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {BeautyLeadForm} from './BeautyLeadForm';
import {BookingForm} from './BookingForm';
import {beautyApi,readWaitlistSlot,type Catalog} from './api';
import {getWhatsAppUrl} from '../utils/whatsapp';
import './beauty.css';
export default function BeautyBooking({store,name,whatsapp}:{store:string;name:string;whatsapp:string}){
 const [params,setParams]=useSearchParams();
 const invitation=readWaitlistSlot(params);
 const clearInvitation=()=>setParams(current=>{
  const next=new URLSearchParams(current);
  for(const key of ['encaixe','profissional','horario'])next.delete(key);
  return next;
 });
 const [catalog,setCatalog]=useState<Catalog|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let current=true;setCatalog(null);setError('');if(store)beautyApi.catalog(store).then(v=>{if(current)setCatalog(v)}).catch(()=>{if(current)setError('Não foi possível consultar a agenda agora.')});return()=>{current=false}},[store,refresh]);
 return <section className="beauty-shell beauty-public"><div className="beauty-card"><span className="eyebrow">BELEZA E ESTÉTICA</span><h2>Agende seu horário em {name}</h2><p>Escolha os serviços e consulte os horários. O valor e o sinal são calculados pelo salão.</p>{error?<><p role="alert">{error}</p><button className="secondary-button" onClick={()=>setRefresh(v=>v+1)}>Tentar novamente</button></>:!catalog?<p role="status">Consultando agenda…</p>:catalog.enabled?<BookingForm key={store+params.toString()} invitation={invitation} onClearInvitation={clearInvitation} store={store} services={catalog.services||[]} staff={catalog.staff||[]} terms={catalog.terms||''} whatsapp={whatsapp}/>:<p>O salão ainda não abriu a agenda online.</p>}{catalog?.enabled&&<BeautyLeadForm key={store+'-lead'} store={store} services={catalog.services||[]} staff={catalog.staff||[]}/>} {whatsapp&&<a className="secondary-button" href={getWhatsAppUrl(whatsapp,'Olá! Gostaria de consultar serviços, orçamento ou horários.')} target="_blank" rel="noreferrer">Conversar pelo WhatsApp</a>}</div></section>;
}

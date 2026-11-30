import { useEffect,useRef,useState,type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { BusinessRecord } from '../platform/api';
import { fitnessOffersApi,type AssistedFitnessDraft,type FitnessOffer } from '../services/fitnessOffersApi';
import { FitnessSecondFactor } from './FitnessSecondFactor';
import { money,OfficeError } from './OfficePrimitives';
import '../platform/fitnessCommerce.css';

export function FitnessAssistedSale({store,clients,initialClient,onRegistered}:{store:string;clients:BusinessRecord[];initialClient?:string;onRegistered:(order:string)=>Promise<void>}){
 const [offers,setOffers]=useState<FitnessOffer[]>([]),[drafts,setDrafts]=useState<AssistedFitnessDraft[]>([]),[client,setClient]=useState(initialClient||''),[offer,setOffer]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
 const request=useRef(crypto.randomUUID()),inFlight=useRef(false),current=useRef(store),mounted=useRef(false);current.current=store;
 useEffect(()=>{mounted.current=true;let live=true;setError('');setOffers([]);setDrafts([]);void Promise.all([fitnessOffersApi.list(store),fitnessOffersApi.assistedDrafts(store)]).then(([o,d])=>{if(!Array.isArray(o)||!Array.isArray(d))throw new Error('Resposta da venda inválida.');if(live){setOffers(o.filter(f=>f.published));setDrafts(d)}}).catch(e=>{if(live)setError(e.message)});return()=>{live=false;mounted.current=false}},[store,revision]);
 useEffect(()=>{request.current=crypto.randomUUID();setClient(initialClient||'');setOffer('');setNotice('');},[store,initialClient]);
 const register=async(targetClient:string,targetOffer:string,key:string)=>{
  if(inFlight.current)return;const started=store;inFlight.current=true;setBusy(true);setError('');setNotice('');
  try{const result=await fitnessOffersApi.assistedSale(store,targetClient,targetOffer,key);if(!mounted.current||current.current!==started)return;
   if(result.order_id){request.current=crypto.randomUUID();setOffer('');setNotice('Venda registrada. Confira o crédito antes de confirmar o recebimento.');await onRegistered(result.order_id);}
   else {request.current=crypto.randomUUID();setNotice(result.status==='account_pending'?'Rascunho salvo. A pessoa precisa confirmar sua identidade e vincular sua conta à loja. Nenhuma ficha foi liberada.':'Rascunho salvo. O aluno precisa autorizar o profissional da oferta na própria área. A loja não concede essa autorização por ele.');}
   if(mounted.current&&current.current===started)setRevision(v=>v+1);
  }catch(e){if(mounted.current&&current.current===started)setError(e instanceof Error?e.message:'Não foi possível registrar.');}
  finally{inFlight.current=false;if(mounted.current&&current.current===started)setBusy(false)}
 };
 const submit=(e:FormEvent)=>{e.preventDefault();if(client&&offer)void register(client,offer,request.current)};
 return <section className="fo-panel fitness-assisted-sale" aria-label="Venda assistida Fitness"><div><h2>Registrar venda presencial ou de outro canal</h2><p>Selecione a pessoa e a oferta. O pagamento continuará pendente de conferência.</p></div>{error&&<OfficeError message={error} retry={()=>setRevision(v=>v+1)}/>} {error.includes('MFA')&&<FitnessSecondFactor onVerified={()=>{setError('');}}/>}{notice&&<p role="status" className="fo-note">{notice}</p>}
 <form className="fo-stack" onSubmit={submit}><div className="fo-fields"><label>Para quem?<select required value={client} disabled={busy} onChange={e=>{setClient(e.target.value);request.current=crypto.randomUUID()}}><option value="">Selecione uma pessoa cadastrada</option>{clients.filter(c=>c.active!==false).map(c=><option key={c.id} value={c.id}>{String(c.name)}</option>)}</select></label><label>O que foi vendido?<select required value={offer} disabled={busy} onChange={e=>{setOffer(e.target.value);request.current=crypto.randomUUID()}}><option value="">Selecione uma oferta publicada</option>{offers.map(f=><option key={f.id} value={f.id}>{f.name} · {money(f.price_cents/100)}</option>)}</select></label></div>{!clients.length&&<Link to="/admin/operacao?tab=clients&legacy=1">Cadastrar a pessoa antes de registrar a venda →</Link>}{!offers.length&&<Link to="/admin/fitness/loja">Preparar uma oferta de atendimento →</Link>}<p className="fo-note">Se faltar conta confirmada ou autorização, salvamos um rascunho. O aluno confirma a própria identidade e autoriza o profissional; o registro não cria acesso nem confirma crédito.</p><button className="primary-button" disabled={busy||!client||!offer}>{busy?'Registrando…':'Registrar venda e ver próximo passo'}</button></form>
 {drafts.length>0&&<section className="fo-stack"><h3>Vendas aguardando entrada ou autorização</h3>{drafts.map(d=><article className="fitness-assisted-draft" key={d.id}><strong>{d.client_name} · {d.offer_name}</strong><p>{money(d.price_cents/100)} · rascunho, sem recebimento confirmado</p><div className="fo-actions"><a href={`/fitness/${store}/treinos`} target="_blank" rel="noreferrer">Abrir entrada do aluno</a><button type="button" className="secondary-button" disabled={busy} onClick={()=>void register(d.client_id,d.offer_id,d.request_id)}>Conferir vínculo e continuar esta venda</button></div><small>O aluno entra na própria conta e autoriza o profissional em Perfil e avisos. Este link não contém senha nem concede acesso.</small></article>)}</section>}
 </section>;
}

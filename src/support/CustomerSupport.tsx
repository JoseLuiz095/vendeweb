import * as Dialog from '@radix-ui/react-dialog';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { X, Send, UserRound, ArrowLeft } from 'lucide-react';
import { useCart, cartItemUnitTotal } from '../contexts/CartContext';
import { useStore } from '../contexts/StoreContext';
import { customerSupport, customerSupportOrders, supportCustomerToken, type SupportThread } from '../services/customerSupportApi';
import { currency } from '../utils/format';
import { storefrontPath } from '../utils/storefrontRoute';
import { getBusinessSegment } from '../segments/businessSegments';
import { SupportMessages, supportStateLabel } from './SupportMessages';
import { SupportOrders } from './SupportOrders';
import { isPlatformDomain, isLocalPlatformHost } from '../lib/brand';

import { SupportCatalog } from './SupportCatalog';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

const Checkout=lazy(()=>import('../pages/store/Checkout'));
export default function CustomerSupport({storeId,storeName,onClose}:{storeId:string;storeName:string;onClose:()=>void}){
 const {storeBasePath,settings}=useStore();const {items,subtotal}=useCart();
 const segment=getBusinessSegment(settings.visualTheme).id;
 const [token,setToken]=useState(()=>supportCustomerToken(storeId));
 const [thread,setThread]=useState<SupportThread|null>(null);const [text,setText]=useState('');
 const [showCatalog,setShowCatalog]=useState(false);
 const [orderLink,setOrderLink]=useState('');const [orderError,setOrderError]=useState('');
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [checkout,setCheckout]=useState(false);const [restartConfirm,setRestartConfirm]=useState(false);
 const pending=useRef<{text:string;id:string}|null>(null);const active=useRef(false);const inFlight=useRef(false);
 const started=useRef(false);const location=useLocation();const initialPath=useRef(location.pathname);
 useEffect(()=>{if(location.pathname!==initialPath.current)onClose();},[location.pathname,onClose]);
 useEffect(()=>{
  active.current=true;
  const refresh=async()=>{
   if(inFlight.current||document.hidden)return;inFlight.current=true;
   try{const next=await customerSupport(storeId,token,started.current?'list':'start');started.current=true;if(active.current){setThread(next);setError('');}}
   catch{if(active.current)setError('Não foi possível atualizar o atendimento. Sua conversa fica neste navegador. Tente novamente.');}
   finally{inFlight.current=false;}
  };
  void refresh();const timer=window.setInterval(()=>void refresh(),8000);
  return()=>{active.current=false;window.clearInterval(timer);};
 },[storeId,token]);
 const run=async(action:'send'|'human'|'list')=>{
  if(inFlight.current)return;
  const message=text.trim();if(action==='send'&&!message)return;
  if(action==='send'&&(!pending.current||pending.current.text!==message))pending.current={text:message,id:crypto.randomUUID()};
  inFlight.current=true;setBusy(true);setError('');
  try{const next=await customerSupport(storeId,token,action==='list'&&!started.current?'start':action,action==='send'?message:undefined,action==='send'?pending.current!.id:undefined);started.current=true;if(active.current){setThread(next);if(action==='send'){pending.current=null;setText('');}}}
  catch{if(active.current)setError(action==='send'?'O envio não foi confirmado. Tente novamente sem alterar o texto para evitar repetição.':'Não foi possível acessar o atendimento. Tente novamente.');}
  finally{inFlight.current=false;if(active.current)setBusy(false);}
 };
 const orderStatus=async()=>{
  if(inFlight.current||!thread)return;
  let capability:string|undefined;
  if(orderLink.trim()){
   try{const link=new URL(orderLink.trim());if(link.pathname!=='/conversa/pedido'||link.search||link.username||link.password||!(link.protocol==='https:'&&isPlatformDomain(link.hostname)||link.origin===window.location.origin&&isLocalPlatformHost(link.hostname))||!/^[A-Za-z0-9_-]{43}$/.test(link.hash.slice(1)))throw Error();capability=link.hash.slice(1);}
   catch{setOrderError('Cole um link privado válido de conversa de pedido do VendeWeb, recebido diretamente da loja.');return;}
  }
  inFlight.current=true;setBusy(true);setOrderError('');
  try{const next=await customerSupportOrders(storeId,token,capability);if(active.current){setThread(next);setOrderLink('');}}
  catch{if(active.current)setOrderError('Não foi possível consultar. Confira se o link pertence a esta loja e ainda está válido, ou peça outro à loja.');}
  finally{inFlight.current=false;if(active.current)setBusy(false);}
 };
 const restart=()=>{if(inFlight.current)return;started.current=false;setThread(null);setText('');setError('');setOrderLink('');setOrderError('');setRestartConfirm(false);pending.current=null;setToken(supportCustomerToken(storeId,true));};
 const submit=(event:FormEvent)=>{event.preventDefault();void run('send');};
 return <Dialog.Root open onOpenChange={open=>{if(!open&&!busy)onClose();}}><Dialog.Portal><Dialog.Overlay className="support-overlay"/><Dialog.Content className={`support-dialog${checkout?' support-dialog--checkout':''}`} onEscapeKeyDown={event=>{if(busy)event.preventDefault();}} onPointerDownOutside={event=>{if(busy)event.preventDefault();}}>
  <header className="support-header"><div><Dialog.Title>Converse com {storeName}</Dialog.Title><Dialog.Description>{thread?supportStateLabel[thread.state]:'Atendimento da loja'}</Dialog.Description></div><Dialog.Close className="support-icon-button" disabled={busy} aria-label="Fechar atendimento"><X size={22}/></Dialog.Close></header>
  {checkout?<div className="support-checkout"><button type="button" className="secondary-button" onClick={()=>setCheckout(false)}><ArrowLeft size={18}/>Voltar à conversa</button><p>Revise os dados e confirme no formulário da loja. A conversa, sozinha, não registra o pedido.</p><Suspense fallback={<p role="status">Carregando finalização…</p>}><Checkout embedded/></Suspense></div>:<>
   <div className="support-scroll"><p className="support-notice">Consulte o catálogo, tire dúvidas ou peça ajuda à loja. Não envie senhas, códigos bancários ou dados de cartão.</p>
    {thread&&thread.messages.length===0&&<div className="support-quick-actions" aria-label="Opções de atendimento">
      <button type="button" className="secondary-button" onClick={()=>setText('Como faço para comprar ou contratar?')}>Como comprar?</button>
      <button type="button" className="secondary-button" onClick={()=>setText('Como acompanho um pedido?')}>Como acompanho meu pedido?</button>
    </div>}
    {!thread&&!error?<p role="status">Abrindo conversa…</p>:thread&&<SupportMessages messages={thread.messages}/>}
    {thread&&segment!=='fitness'&&<><button type="button" className="secondary-button" aria-expanded={showCatalog} onClick={()=>setShowCatalog(value=>!value)}>{showCatalog?'Ocultar produtos':'Escolher produtos'}</button>{showCatalog&&<SupportCatalog/>}</>}
    {thread&&<section className="support-cart" aria-label="Resumo do carrinho"><h3>Seu pedido em preparação</h3>{items.length?<><ul>{items.map(item=><li key={item.id}><span>{item.quantity} × {item.productName}{item.options.length>0&&<small>{item.options.map(option=>`${option.quantity} × ${option.itemName}`).join(', ')}</small>}</span><strong>{currency.format(cartItemUnitTotal(item)*item.quantity)}</strong></li>)}</ul><p>Subtotal <strong>{currency.format(subtotal)}</strong></p><small>Entrega, disponibilidade e demais condições serão conferidas na finalização.</small>{segment==='fitness'?<Link to={storefrontPath(storeBasePath)} onClick={onClose} className="primary-button">Ver ofertas e condições na loja</Link>:<button type="button" className="primary-button" onClick={()=>setCheckout(true)}>Revisar e confirmar pedido</button>}</>:<p>Escolha os itens no catálogo para revisar seu carrinho por aqui.</p>}<Link to={storefrontPath(storeBasePath)} onClick={onClose}>Abrir catálogo da loja</Link></section>}
    <SupportOrders orders={thread?.orders||[]}/><SmoothCollapse className="support-order-help" variant="bare" keepMounted title="Acompanhar um pedido"><p>Para proteger seus dados, use o link privado de conversa do pedido recebido da loja. Não buscamos pedidos apenas por nome ou telefone.</p><label htmlFor="support-order-link">Link privado do pedido<input id="support-order-link" type="password" autoComplete="off" value={orderLink} onChange={event=>setOrderLink(event.target.value)} placeholder="Cole o link enviado pela loja"/></label><button type="button" className="secondary-button" disabled={busy||!thread} onClick={()=>void orderStatus()}>{orderLink.trim()?'Consultar este pedido':'Atualizar pedidos vinculados'}</button>{orderError&&<p role="alert">{orderError}</p>}<small>Se você não tem o link ou ele expirou, solicite atendimento humano. O link não será enviado ao assistente automático.</small></SmoothCollapse>
   </div>
   <footer className="support-composer">{error&&<div role="alert"><p>{error}</p><button type="button" onClick={()=>void run('list')} disabled={busy}>Atualizar conversa</button><button type="button" disabled={busy} onClick={()=>setRestartConfirm(true)}>Iniciar outra conversa</button>{restartConfirm&&<div className="support-notice"><p>Uma nova conversa não terá o histórico desta. Você perderá o acesso por esta aba à conversa anterior. Deseja continuar?</p><button type="button" disabled={busy} onClick={restart}>Sim, iniciar nova conversa</button><button type="button" onClick={()=>setRestartConfirm(false)}>Manter conversa atual</button></div>}</div>}<button type="button" className="support-human" onClick={()=>void run('human')} disabled={busy||!thread||thread.state==='waiting'||thread.state==='human'}><UserRound size={18}/>{thread?.state==='waiting'?'Aguardando resposta da loja':thread?.state==='human'?'A loja está atendendo':'Quero falar com a loja'}</button><form onSubmit={submit}><label htmlFor="support-customer-message">Sua mensagem</label><div><textarea id="support-customer-message" value={text} maxLength={2000} rows={2} onChange={event=>setText(event.target.value)} placeholder="Como podemos ajudar?"/><button type="submit" className="primary-button" disabled={busy||!thread||!text.trim()} aria-label="Enviar mensagem"><Send size={20}/><span>{busy?'Enviando…':'Enviar'}</span></button></div></form><small>Esta conversa fica disponível nesta aba. Ao fechar a aba, você pode perder o acesso.</small></footer>
  </>}
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}

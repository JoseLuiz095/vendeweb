import { useEffect, useId, useRef, useState } from 'react';
import { CircleHelp, MessageCircle, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { loadAdminSupportContact } from '../../services/supportApi';
import { getAdminPageGuide } from '../../segments/adminPageGuides';
import { isAdminShortcutAvailable, type AdminShortcutAccess } from '../../segments/adminShortcutPolicy';
import type { BusinessSegment } from '../../segments/businessSegments';
import './admin-contextual-help.css';

export function AdminContextualHelp({segment,fitnessOffice,printingOffice,access}:{segment:BusinessSegment;fitnessOffice:boolean;printingOffice:boolean;access:AdminShortcutAccess}){
  const location=useLocation();
  const titleId=useId();
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);
  const [phone,setPhone]=useState('');
  const canAssist=isAdminShortcutAvailable('/admin/ia',access);
  const currentGuide=getAdminPageGuide(location.pathname,location.search,location.hash,{...access,segment},fitnessOffice,printingOffice);
  useEffect(()=>{
    if(!open||canAssist)return;
    let active=true;
    void loadAdminSupportContact().then(value=>{if(active)setPhone(value)}).catch(()=>undefined);
    return()=>{active=false};
  },[open,canAssist]);
  const normalized=(phone.length===10||phone.length===11)&&!phone.startsWith('55')?`55${phone}`:phone;
  const close=()=>dialog.current?.close();
  return <>
    <button ref={trigger} type="button" className="foodweb-help-fab admin-only-help admin-context-help-trigger" aria-label="Como usar esta tela" aria-haspopup="dialog" onClick={()=>{if(!dialog.current?.open){dialog.current?.showModal();setOpen(true);}}}><CircleHelp size={21} aria-hidden="true"/><span>Ajuda</span></button>
    <dialog ref={dialog} className="admin-context-help" aria-labelledby={titleId} onClose={()=>{setOpen(false);trigger.current?.focus();}}>
      <header className="admin-context-help__header">
        <div><span className="eyebrow">AJUDA DESTA TELA</span><h2 id={titleId}>{currentGuide.title}</h2></div>
        <button type="button" className="admin-context-help__close" onClick={close} aria-label="Fechar ajuda" autoFocus><X size={21} aria-hidden="true"/></button>
      </header>
      <p>{currentGuide.purpose}</p>
      <ol className="admin-context-help__steps">{currentGuide.steps.map((step,index)=><li key={index}><span>{step}</span></li>)}</ol>
      {currentGuide.caution && <p className="admin-context-help__note"><strong>Atenção: </strong>{currentGuide.caution}</p>}
      <footer className="admin-context-help__footer">
        <button type="button" className="primary-button" onClick={close}>Voltar à tela</button>
        {canAssist?<Link className="secondary-button" to="/admin/ia" onClick={close}><MessageCircle size={17} aria-hidden="true"/>Perguntar ao assistente</Link>:normalized?<a className="secondary-button" href={`https://wa.me/${normalized}?text=${encodeURIComponent('Olá! Sou lojista e preciso de suporte com a VendeWeb.')}`} target="_blank" rel="noreferrer"><MessageCircle size={17} aria-hidden="true"/>Falar com suporte</a>:null}
      </footer>
    </dialog>
  </>;
}

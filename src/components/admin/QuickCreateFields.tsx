import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import './quick-create.css';

type Props = { entity: string; nameLabel: string; disabled?: boolean; children?: ReactNode; onCreate: (name: string) => Promise<void> };

/** Core: create a related record without submitting or navigating the parent form. */
export function QuickCreateFields({ entity, nameLabel, disabled, children, onCreate }: Props) {
  const [open,setOpen]=useState(false);
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const lock=useRef(false);
  const mounted=useRef(true);
  const input=useRef<HTMLInputElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const id=useId();
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{if(open) input.current?.focus();},[open]);
  const close=()=>{setOpen(false);setName('');setError('');requestAnimationFrame(()=>trigger.current?.focus());};
  const save=async()=>{
    if(lock.current||disabled)return;
    const trimmed=name.trim();
    if(!trimmed){setError('Informe o nome.');input.current?.focus();return;}
    lock.current=true;setBusy(true);setError('');
    try{await onCreate(trimmed);if(mounted.current)close();}
    catch(err){if(mounted.current)setError(err instanceof Error?err.message:'Não foi possível cadastrar. Tente novamente.');}
    finally{lock.current=false;if(mounted.current)setBusy(false);}
  };
  return <div className="vw-quick-create">
    <button ref={trigger} type="button" className="vw-quick-create__trigger" aria-expanded={open} aria-controls={open?id:undefined} disabled={disabled||busy} onClick={()=>open?close():setOpen(true)}><Plus size={16} aria-hidden="true"/> {entity}</button>
    {open&&<div id={id} className="vw-quick-create__fields" role="group" aria-label={entity} aria-busy={busy} onKeyDown={event=>{if(event.key==='Enter'&&event.target instanceof HTMLInputElement){event.preventDefault();event.stopPropagation();void save();}}}>
      <label>{nameLabel}<input ref={input} value={name} maxLength={100} disabled={busy} onChange={event=>{setName(event.target.value);setError('');}}/></label>
      {children&&<fieldset disabled={busy||disabled} className="vw-quick-create__extra">{children}</fieldset>}
      {error&&<p role="alert" className="vw-quick-create__error">{error}</p>}
      <div className="vw-quick-create__actions"><button type="button" className="secondary-button" disabled={busy} onClick={close}>Cancelar</button><button type="button" className="primary-button" disabled={busy||disabled} onClick={()=>void save()}>{busy?'Salvando…':'Cadastrar e selecionar'}</button></div>
    </div>}
  </div>;
}

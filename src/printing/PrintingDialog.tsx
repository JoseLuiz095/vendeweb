import {useRef,type ReactNode} from 'react';
import {X} from 'lucide-react';
import {useModalAccessibility} from '../components/useModalAccessibility';
export default function PrintingDialog({title,children,close,busy=false,error}:{title:string;children:ReactNode;close:()=>void;busy?:boolean;error?:string}){
 const ref=useRef<HTMLDivElement>(null);useModalAccessibility(true,ref,close,!busy);
 return <div className="p3-dialog-backdrop"><div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="p3-dialog"><header><h2>{title}</h2><button type="button" className="p3-icon-button" aria-label="Fechar painel" disabled={busy} onClick={close}><X size={20}/></button></header>{error&&<p role="alert" className="p3-error">{error}</p>}{children}</div></div>;
}

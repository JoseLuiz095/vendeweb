import {useRef,type ReactNode} from 'react';
import {X} from 'lucide-react';
import {useModalAccessibility} from '../components/useModalAccessibility';
import './workbench.css';
export type WorkbenchDialogProps={title:string;children:ReactNode;close:()=>void;busy?:boolean;error?:string;className?:string};
export default function WorkbenchDialog({title,children,close,busy=false,error,className=''}:WorkbenchDialogProps){
 const ref=useRef<HTMLDivElement>(null);useModalAccessibility(true,ref,close,!busy);
 return <div className="vw-dialog-backdrop"><div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={'vw-dialog '+className}><header><h2>{title}</h2><button type="button" className="vw-control vw-dialog-close" aria-label="Fechar painel" disabled={busy} onClick={close}><X size={20}/></button></header>{error&&<p role="alert" className="vw-error">{error}</p>}{children}</div></div>;
}


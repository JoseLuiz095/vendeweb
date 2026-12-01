import {useRef,type ReactNode} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {LazyMotion,m,useReducedMotion} from 'motion/react';
import {X} from 'lucide-react';
import './workbench.css';
const motionFeatures=()=>import('./motionFeatures').then(module=>module.default);
export type WorkbenchDialogProps={title:string;children:ReactNode;close:()=>void;busy?:boolean;error?:string;className?:string};
export default function WorkbenchDialog({title,children,close,busy=false,error,className=''}:WorkbenchDialogProps){
 const opener=useRef(document.activeElement instanceof HTMLElement?document.activeElement:null);
 const reduce=useReducedMotion();
 return <Dialog.Root open onOpenChange={open=>{if(!open&&!busy)close();}}>
  <Dialog.Overlay className="vw-dialog-backdrop">
   <LazyMotion features={motionFeatures}>
    <Dialog.Content asChild aria-describedby={undefined} onInteractOutside={event=>event.preventDefault()} onEscapeKeyDown={event=>{if(busy)event.preventDefault();}} onCloseAutoFocus={event=>{event.preventDefault();if(opener.current?.isConnected)opener.current.focus();}}>
     <m.div className={'vw-dialog '+className} initial={reduce?false:{x:24}} animate={{x:0}} transition={{duration:reduce?0:.18,ease:'easeOut'}}>
      <header><Dialog.Title asChild><h2>{title}</h2></Dialog.Title><Dialog.Close asChild><button type="button" className="vw-control vw-dialog-close" aria-label="Fechar painel" disabled={busy}><X size={20}/></button></Dialog.Close></header>
      {error&&<p role="alert" className="vw-error">{error}</p>}{children}
     </m.div>
    </Dialog.Content>
   </LazyMotion>
  </Dialog.Overlay>
 </Dialog.Root>;
}


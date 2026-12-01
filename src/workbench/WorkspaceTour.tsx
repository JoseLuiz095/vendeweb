import {useEffect,useRef,useState} from 'react';
import type {Driver} from 'driver.js';
import {CircleHelp} from 'lucide-react';
import './workspaceTour.css';
export type WorkspaceTourStep={target:string;title:string;description:string};
/** Optional, presentation-only guidance. Text and selectors must be application constants. */
export default function WorkspaceTour({scope,steps,active=true}:{scope:string;steps:WorkspaceTourStep[];active?:boolean}){
 const button=useRef<HTMLButtonElement>(null),tour=useRef<Driver|null>(null),generation=useRef(0);
 const [loading,setLoading]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{generation.current++;setLoading(false);setNotice('');return()=>{generation.current++;tour.current?.destroy();tour.current=null;};},[scope,active]);
 const start=async()=>{
  if(loading||!active)return;
  const request=++generation.current;setLoading(true);setNotice('');
  try{
   const {driver}=await import('driver.js');await import('driver.js/dist/driver.css');
   if(request!==generation.current)return;
   const root=button.current?.closest('[data-guided-workspace]');
   const available=steps.flatMap(step=>{const element=root?.querySelector<HTMLElement>(step.target);return element&&element.getClientRects().length?[{element,popover:{title:step.title,description:step.description}}]:[];});
   if(!available.length){setNotice('As orientações ficam disponíveis quando as ferramentas desta tela terminarem de abrir.');return;}
   tour.current?.destroy();
   tour.current=driver({steps:available,animate:!window.matchMedia('(prefers-reduced-motion: reduce)').matches,showProgress:true,allowClose:true,nextBtnText:'Próximo',prevBtnText:'Anterior',doneBtnText:'Concluir',progressText:'{{current}} de {{total}}',popoverClass:'vw-tour-popover',onDestroyed:()=>{tour.current=null;if(button.current?.isConnected)button.current.focus();}});
   tour.current.drive();
  }catch{if(request===generation.current)setNotice('A ajuda não pôde abrir. Tente novamente; suas tarefas continuam disponíveis.');}
  finally{if(request===generation.current)setLoading(false);}
 };
 return <div className="vw-workspace-help"><button ref={button} type="button" className="vw-control" disabled={loading||!active} onClick={()=>void start()}><CircleHelp size={18} aria-hidden="true"/>{loading?'Abrindo ajuda…':'Como usar esta tela'}</button>{notice&&<p role="status">{notice}</p>}</div>;
}

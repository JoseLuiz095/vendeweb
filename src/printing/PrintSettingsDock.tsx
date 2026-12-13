import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type DockPosition={top:number;left:number;width:number;height:number};

/** Dock only the shortcuts, not the editor. The placeholder preserves document
 * flow and a single interactive menu stays accessible to keyboard and touch. */
export default function PrintSettingsDock({children}:{children:ReactNode}){
  const anchor=useRef<HTMLDivElement>(null);
  const naturalHeight=useRef(0);
  const [position,setPosition]=useState<DockPosition|null>(null);
  const current=useRef<DockPosition|null>(null);
  useEffect(()=>{
    const el=anchor.current,calculator=el?.closest('.p3-calc-simple');
    if(!el||!calculator)return;
    let frame=0;
    const measure=()=>{
      frame=0;
      const rect=el.getBoundingClientRect();
      if(!current.current&&rect.height>0)naturalHeight.current=rect.height;
      const summary=document.querySelector('.p3-live-summary.is-pinned')?.getBoundingClientRect();
      const top=summary?Math.ceil(summary.bottom+5):0;
      const mobile=window.innerWidth<=600;
      const minHeight=mobile?94:132;
      const next=summary && rect.top<top && calculator.getBoundingClientRect().bottom>top+minHeight+4 && rect.width>0
        ? {top,left:Math.max(0,Math.round(rect.left)),width:Math.min(Math.round(rect.width),window.innerWidth-Math.max(0,Math.round(rect.left))),height:naturalHeight.current||Math.ceil(rect.height)}
        : null;
      const previous=current.current;
      if(previous?.top===next?.top&&previous?.left===next?.left&&previous?.width===next?.width&&previous?.height===next?.height)return;
      current.current=next;setPosition(next);
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure);};
    const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(schedule);
    observer?.observe(el);observer?.observe(calculator);
    window.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);
    window.visualViewport?.addEventListener('resize',schedule);
    // The financial strip itself can be mounted into a portal after our scroll listener.
    const mutation=new MutationObserver(schedule);
    mutation.observe(document.body,{childList:true});
    schedule();
    return()=>{if(frame)cancelAnimationFrame(frame);observer?.disconnect();mutation.disconnect();window.removeEventListener('scroll',schedule,true);window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);};
  },[]);
  return <>
    <div ref={anchor} style={position?{height:position.height}:undefined}>
      {!position&&<div className="p3-setting-list" role="group" aria-label="Atalhos de configuração">{children}</div>}
    </div>
    {position&&createPortal(<div className="p3-setting-list p3-setting-list-docked" role="group" aria-label="Atalhos de configuração" style={{top:position.top,left:position.left,width:position.width}}>{children}</div>,document.body)}
  </>;
}

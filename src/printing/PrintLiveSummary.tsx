import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Position = { top: number; left: number; width: number };

/** Keep the calculator's totals visible even in the admin shell's nested scroll/overflow containers. */
export default function PrintLiveSummary({children}:{children:ReactNode}) {
  const anchor = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Position|null>(null);
  useEffect(()=>{
    const element=anchor.current;
    const calculator=element?.closest('.p3-calc-simple');
    if(!element||!calculator)return;
    let frame=0;
    const measure=()=>{
      frame=0;
      const rect=element.getBoundingClientRect();
      const bottom=calculator.getBoundingClientRect().bottom;
      const header=document.querySelector('.admin-topbar')?.getBoundingClientRect();
      const menu=document.querySelector('.admin-mobile-menu')?.getBoundingClientRect();
      const top=Math.ceil(Math.max(4,header&&header.top<=5?header.bottom+4:0,menu&&menu.width>0&&menu.top>=0&&menu.top<50?menu.bottom+4:0));
      const next=rect.top<top && bottom>top+rect.height+4 && rect.width>0
        ? {top,left:Math.max(0,Math.round(rect.left)),width:Math.min(Math.round(rect.width),window.innerWidth-Math.max(0,Math.round(rect.left)))}
        : null;
      setPosition(previous=>previous?.top===next?.top&&previous?.left===next?.left&&previous?.width===next?.width?previous:next);
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure);};
    const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(schedule);
    observer?.observe(element);observer?.observe(calculator);
    const page=document.querySelector('.admin-content');if(page)observer?.observe(page);
    window.addEventListener('scroll',schedule,true);
    window.addEventListener('resize',schedule);
    window.visualViewport?.addEventListener('resize',schedule);
    schedule();
    return ()=>{if(frame)cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('scroll',schedule,true);window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);};
  },[]);
  return <>
    <div ref={anchor} aria-hidden={position?true:undefined} style={position?{visibility:'hidden'}:undefined}>
      <section className="p3-live-summary" aria-label="Resumo visual do preço">{children}</section>
    </div>
    {position&&createPortal(<section className="p3-live-summary is-pinned" aria-label="Resumo visual do preço" style={position}>{children}</section>,document.body)}
  </>;
}

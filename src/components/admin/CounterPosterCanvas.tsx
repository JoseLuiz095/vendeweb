import { useEffect, useRef, useState } from 'react';
import { Canvas, Textbox, type FabricObject } from 'fabric';
import { applyPosterOverride, collectPosterOverrides, type PosterOverrides, type PosterPage } from './counterPosterScene';

type Props = { page: PosterPage; overrides: PosterOverrides; onChange: (overrides: PosterOverrides, png: string) => void };
export default function CounterPosterCanvas({ page, overrides, onChange }: Props) {
  const host=useRef<HTMLDivElement>(null), element=useRef<HTMLCanvasElement>(null), instance=useRef<Canvas|null>(null);
  const [objects,setObjects]=useState<FabricObject[]>([]), [selected,setSelected]=useState<FabricObject|null>(null),[,paint]=useState(0);
  const [error,setError]=useState('');
  const initial=useRef(overrides), callback=useRef(onChange); callback.current=onChange;
  useEffect(()=>{
    const canvas=new Canvas(element.current!,{width:page.width,height:page.height,preserveObjectStacking:true,enableRetinaScaling:false,selection:false});
    instance.current=canvas; const abort=new AbortController(); let alive=true;
    let previousWidth=0,frame=0;
    const resize=()=>{if(!host.current||host.current.clientWidth<5||host.current.clientWidth===previousWidth)return;previousWidth=host.current.clientWidth;const scale=Math.min(1,(host.current.clientWidth-4)/page.width);canvas.setDimensions({width:page.width*scale,height:page.height*scale});canvas.setZoom(scale);canvas.requestRenderAll();};
    const observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(resize);});observer.observe(host.current!);
    const updateSelection=()=>{setSelected(canvas.getActiveObject()||null);paint(n=>n+1);};
    const publish=()=>{
      canvas.getObjects().filter(o=>!o.selectable&&o.name?.startsWith('protected:')).forEach(o=>canvas.bringObjectToFront(o));
      const zoom=canvas.getZoom();
      callback.current(collectPosterOverrides(canvas.getObjects()),canvas.toDataURL({format:'png',multiplier:1/zoom,enableRetinaScaling:false}));
      paint(n=>n+1);
    };
    canvas.on('selection:created',updateSelection); canvas.on('selection:updated',updateSelection); canvas.on('selection:cleared',updateSelection);
    canvas.on('object:modified',publish); canvas.on('text:editing:exited',publish);
    void canvas.loadFromJSON(page.json,undefined,{signal:abort.signal}).then(()=>{if(!alive)return;canvas.getObjects().forEach(o=>{const editable=!!o.name&&!o.name.startsWith('protected:');o.set({selectable:editable,evented:editable});applyPosterOverride(o,initial.current[o.name||'']);});setObjects(canvas.getObjects().filter(o=>o.selectable&&o.name));previousWidth=0;resize();}).catch(()=>{if(alive)setError('Não foi possível abrir o ajuste livre. Gere a prévia novamente.');});
    return()=>{alive=false;abort.abort();cancelAnimationFrame(frame);observer.disconnect();instance.current=null;void canvas.dispose();};
  },[page.json,page.width,page.height]);
  const update=(patch:Record<string,unknown>)=>{const canvas=instance.current;if(!canvas||!selected)return;selected.set(patch);selected.setCoords();canvas.getObjects().filter(o=>!o.selectable&&o.name?.startsWith('protected:')).forEach(o=>canvas.bringObjectToFront(o));canvas.requestRenderAll();paint(n=>n+1);callback.current(collectPosterOverrides(canvas.getObjects()),canvas.toDataURL({format:'png',multiplier:1/canvas.getZoom(),enableRetinaScaling:false}));};
  const describe=(o:FabricObject)=>o.name==='headline'?'Título da arte':o.name==='subtitle'?'Instrução':o.name==='footer'?'Rodapé':o.name==='store-name'?'Nome da loja':o.name==='logo'?'Logo':o instanceof Textbox?`Nome: ${o.text}`:`Foto ${objects.filter(a=>!(a instanceof Textbox)).indexOf(o)+1}`;
  return <div className="counter-free-editor">
    <p>Arraste fotos e textos. Use as alças para ajustar o tamanho, ou os campos abaixo. Preços e QR Code ficam protegidos.</p>
    <div className="counter-canvas-wrap" ref={host}><canvas ref={element} aria-label="Área de edição visual da arte"/></div>
    {error&&<p role="alert">{error}</p>}
    <label>Elemento para ajustar<select value={selected?.name||''} onChange={e=>{const object=objects.find(o=>o.name===e.target.value);const canvas=instance.current;if(!canvas)return;if(object)canvas.setActiveObject(object);else canvas.discardActiveObject();canvas.requestRenderAll();setSelected(object||null);}}><option value="">Selecione um texto ou uma foto</option>{objects.map(o=><option key={o.name} value={o.name}>{describe(o)}</option>)}</select></label>
    {selected&&<><div className="counter-nudge-controls" aria-label="Ajustes por botões"><button type="button" onClick={()=>update({left:Math.max(-1800,selected.left-12)})}>Mover à esquerda</button><button type="button" onClick={()=>update({left:Math.min(2000,selected.left+12)})}>Mover à direita</button><button type="button" onClick={()=>update({top:Math.max(-1800,selected.top-12)})}>Mover para cima</button><button type="button" onClick={()=>update({top:Math.min(2000,selected.top+12)})}>Mover para baixo</button><button type="button" onClick={()=>update({scaleX:Math.max(.1,selected.scaleX*.9),scaleY:Math.max(.1,selected.scaleY*.9)})}>Diminuir elemento</button><button type="button" onClick={()=>update({scaleX:Math.min(5,selected.scaleX*1.1),scaleY:Math.min(5,selected.scaleY*1.1)})}>Aumentar elemento</button></div><div className="counter-inspector">
      {selected instanceof Textbox&&<><label>Texto do elemento<input maxLength={180} value={selected.text} onChange={e=>update({text:e.target.value})}/></label><label>Tamanho da letra<input type="number" min={16} max={110} value={Math.round(selected.fontSize)} onChange={e=>{const n=Number(e.target.value);if(n>=16&&n<=110)update({fontSize:n});}}/></label><label>Cor do texto<input type="color" value={typeof selected.fill==='string'&&/^#[\da-f]{6}$/i.test(selected.fill)?selected.fill:'#202c25'} onChange={e=>update({fill:e.target.value})}/></label></>}
      <label>Posição horizontal<input type="number" min={-1800} max={2000} value={Math.round(selected.left)} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n)&&n>=-1800&&n<=2000)update({left:n});}}/></label>
      <label>Posição vertical<input type="number" min={-1800} max={2000} value={Math.round(selected.top)} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n)&&n>=-1800&&n<=2000)update({top:n});}}/></label>
      <label>Escala (%)<input type="number" min={10} max={500} value={Math.round(selected.scaleX*100)} onChange={e=>{const n=Number(e.target.value)/100;if(n>=.1&&n<=5)update({scaleX:n,scaleY:n});}}/></label>
    </div></>}
  </div>;
}

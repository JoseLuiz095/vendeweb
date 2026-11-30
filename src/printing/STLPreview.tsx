import {lazy,Suspense,useRef,useState} from 'react';
import {Box,Trash2} from 'lucide-react';
import {inspectStl,MAX_STL_BYTES} from './stlInspection';
import './stl-preview.css';
const STLViewport=lazy(()=>import('./STLViewport'));
export default function STLPreview(){
 const [buffer,setBuffer]=useState<ArrayBuffer>(),[name,setName]=useState(''),[triangles,setTriangles]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false),[dimensions,setDimensions]=useState<number[]>(),[unit,setUnit]=useState('mm');
 const sequence=useRef(0),input=useRef<HTMLInputElement>(null);
 const clear=()=>{sequence.current++;setBuffer(undefined);setName('');setDimensions(undefined);setTriangles(0);setError('');setBusy(false);if(input.current)input.current.value='';};
 return <section className="p3-stl-preview" aria-label="Prévia local do modelo STL"><div className="p3-stl-heading"><Box size={22}/><div><h4>Confira a forma antes de preparar</h4><p>Abra um STL neste dispositivo. O modelo permanece no navegador e não é anexado ao pedido.</p></div></div>
 <label>Modelo STL para visualizar<input ref={input} type="file" accept=".stl" onChange={async event=>{const file=event.target.files?.[0];clear();if(!file)return;const n=++sequence.current;setBusy(true);try{if(!/\.stl$/i.test(file.name)||file.size>MAX_STL_BYTES)throw new Error('Escolha um STL de até 20 MiB.');const data=await file.arrayBuffer(),info=inspectStl(data);if(n===sequence.current){setBuffer(data);setName(file.name);setTriangles(info.triangles);}}catch(e){if(n===sequence.current)setError((e as Error).message);}finally{if(n===sequence.current)setBusy(false);}}}/></label>
 {busy&&<p role="status">Lendo modelo…</p>}
 {name&&<div className="p3-stl-summary"><strong>{name}</strong><span>{triangles.toLocaleString('pt-BR')} triângulos</span><button type="button" onClick={clear}><Trash2 size={16}/>Remover modelo da prévia</button></div>}
 {buffer&&<Suspense fallback={<p role="status">Abrindo visualizador 3D…</p>}><STLViewport buffer={buffer} onDimensions={setDimensions} onError={setError}/></Suspense>}
 {error&&<p className="p3-stl-error" role="alert">{error}</p>}
 {dimensions&&<><label>Unidade assumida do arquivo<select value={unit} onChange={e=>setUnit(e.target.value)}><option value="mm">Milímetros</option><option value="cm">Centímetros</option><option value="m">Metros</option></select></label><p aria-label="Dimensões do modelo">Dimensões: {dimensions.map(v=>v.toLocaleString('pt-BR',{maximumFractionDigits:2})).join(' × ')} {unit}. Confirme a unidade e a escala no Bambu Studio.</p></>}
 <p className="p3-stl-note">STL não declara unidade. Esta prévia não calcula gramas, tempo, preço ou viabilidade de impressão. Use os dados do arquivo fatiado para o orçamento; 3MF e G-code continuam no importador do Bambu Studio.</p>
 </section>;
}


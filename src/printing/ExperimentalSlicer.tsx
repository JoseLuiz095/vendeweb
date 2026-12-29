import {useEffect,useRef,useState} from 'react';
import type {PrintPlan,PrintSource} from '../modules/printing3d';
import {inspectStl} from './stlInspection';
import './experimental-slicer.css';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

type Estimate={grams:number;hours:number;warnings:string[];filename:string;sha256:string};
export default function ExperimentalSlicer({onApply}:{onApply:(plan:PrintPlan,source:PrintSource,name:string)=>void}){
 const [file,setFile]=useState<File>(),[density,setDensity]=useState('1.24'),[infill,setInfill]=useState('15'),[layer,setLayer]=useState('0.2'),[supports,setSupports]=useState(false),[estimate,setEstimate]=useState<Estimate>(),[busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState('');
 const worker=useRef<{terminate:()=>void}|null>(null),seq=useRef(0);
 useEffect(()=>()=>{seq.current++;worker.current?.terminate();},[]);
 const clear=()=>{seq.current++;worker.current?.terminate();worker.current=null;setBusy(false);setEstimate(undefined);setProgress('');};
 const calculate=async()=>{
  if(!file||busy)return;
  const d=Number(density),fill=Number(infill),height=Number(layer);
  if(!Number.isFinite(d)||d<0.1||d>3||!Number.isFinite(fill)||fill<0||fill>100||!Number.isFinite(height)||height<0.08||height>0.4){setError('Confira a densidade, o preenchimento e a altura de camada.');return;}
  const current=++seq.current;setBusy(true);setError('');setEstimate(undefined);setProgress('Preparando fatiador…');
  try{
   const buffer=await file.arrayBuffer(),check=inspectStl(buffer);
   if(check.format!=='binary')throw new Error('Nesta etapa experimental, exporte o STL em formato binário.');
   const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
   const {createSlicerClient}=await import('three-slicer/client');
   if(current!==seq.current)return;
   const client=createSlicerClient();worker.current=client;
   const result=await client.slice(buffer,{layer_height:height,first_layer_height:height,line_width:0.42,wall_loops:2,infill_density:fill/100,nozzle_diameter:0.4,filament_diameter:1.75,enable_support:supports},{onProgress:(done,total)=>{if(current===seq.current)setProgress('Fatiando: '+done+' de '+total+' camadas');}});
   if(current!==seq.current)return;
   if(result.error)throw new Error('O fatiador não conseguiu processar este arquivo.');
   const grams=result.stats.filament_mm*Math.PI*(1.75/2)**2*d/1000,hours=result.stats.time_estimate/3600;
   if(!Number.isFinite(grams)||grams<=0||!Number.isFinite(hours)||hours<=0)throw new Error('O arquivo não gerou peso e tempo válidos. Confira no Bambu Studio.');
   setEstimate({grams,hours,warnings:result.warnings||[],filename:file.name,sha256});
  }catch(e){if(current===seq.current)setError(e instanceof Error?e.message:'Não foi possível calcular.');}
  finally{if(current===seq.current){worker.current?.terminate();worker.current=null;setBusy(false);setProgress('');}}
 };
 return <section className="p3-experimental" aria-label="Fatiamento experimental"><h4>Estimar um STL no navegador</h4><p>Experimento para conferência do lojista. Os resultados podem diferir do Bambu Studio e ainda não são usados para cobrar automaticamente.</p>
  <label>Arquivo STL binário<input type="file" accept=".stl" disabled={busy} onChange={e=>{clear();const next=e.target.files?.[0];setFile(next);setError('');}}/></label>
  <SmoothCollapse variant="bare" title="Ajustar impressão"><div className="p3-experimental-grid"><label>Altura de camada (mm)<input type="number" min=".08" max=".4" step=".01" value={layer} onChange={e=>{clear();setLayer(e.target.value);}}/></label><label>Preenchimento (%)<input type="number" min="0" max="100" value={infill} onChange={e=>{clear();setInfill(e.target.value);}}/></label><label>Densidade do filamento (g/cm³)<input type="number" min=".1" max="3" step=".01" value={density} onChange={e=>{clear();setDensity(e.target.value);}}/></label><label className="p3-experimental-check"><input type="checkbox" checked={supports} onChange={e=>{clear();setSupports(e.target.checked);}}/>Adicionar suportes</label></div></SmoothCollapse>
  <p>Parâmetros iniciais de teste: bico 0,4 mm, filamento 1,75 mm, densidade PLA 1,24 g/cm³ e duas paredes. Confira antes de usar.</p>
  <button type="button" className="button" disabled={!file||busy} onClick={()=>void calculate()}>Calcular previsão</button>{busy&&<button type="button" className="button" onClick={clear}>Cancelar fatiamento</button>}{progress&&<p role="status">{progress}</p>}{error&&<p role="alert">{error}</p>}
  {estimate&&<div role="status"><strong>Previsão experimental: {estimate.grams.toLocaleString('pt-BR',{maximumFractionDigits:1})} g · {estimate.hours.toLocaleString('pt-BR',{maximumFractionDigits:2})} h</strong>{estimate.warnings.length>0&&<p role="alert">O fatiador informou avisos: {estimate.warnings.join(', ')}. Confira o arquivo e a mesa no Bambu Studio.</p>}<p>Considere estes valores como uma estimativa. Confirme material, suportes e configurações no Bambu Studio antes de fechar o orçamento.</p><button type="button" className="button" disabled={estimate.warnings.length>0} onClick={()=>onApply({hours:estimate.hours,time_basis:'batch',materials:[{inventory_item_id:'',quantity:estimate.grams,unit:'g',basis:'batch'}]},{sha256:estimate.sha256,plate:'1',filename:estimate.filename,format:'stl-experimental',printer:'Não definido',filaments:[],estimated_hours:estimate.hours,estimated_grams:estimate.grams},estimate.filename)}>Usar previsão para revisão</button></div>}
 </section>;
}

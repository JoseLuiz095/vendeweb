import type { ProjectAppearance } from '../modules/printImport';
import { MAX_STL_BYTES, type StlMeshMetrics } from './stlInspection';
type LoadedModel = {buffer?: ArrayBuffer; converted: boolean; triangles?: number; metrics?: StlMeshMetrics; appearance?: ProjectAppearance};
export function loadPrintableModel(file: File): Promise<LoadedModel & {buffer: ArrayBuffer}>;
export function loadPrintableModel(file: File, allowMetricsOnly: true): Promise<LoadedModel>;
export async function loadPrintableModel(file: File, allowMetricsOnly = false): Promise<LoadedModel> {
  if(!/\.(stl|3mf)$/i.test(file.name))throw new Error('Escolha um arquivo STL ou 3MF.');
  const is3mf=/\.3mf$/i.test(file.name);
  if(!file.size||file.size>(is3mf?25*1024*1024:MAX_STL_BYTES))throw new Error(is3mf?'Escolha um 3MF de até 25 MiB.':'Escolha um STL de até 100 MiB.');
  const buffer=await file.arrayBuffer();
  if(!is3mf)return {buffer,converted:false};
  const worker=new Worker(new URL('./convert3mf.worker.ts',import.meta.url),{type:'module'});
  return await new Promise((resolve,reject)=>{
    worker.onmessage=(e:MessageEvent<{stl?:ArrayBuffer;triangles?:number;metrics?:StlMeshMetrics;appearance?:ProjectAppearance;error?:string}>)=>{worker.terminate();(e.data.stl || (allowMetricsOnly && e.data.metrics))?resolve({buffer:e.data.stl,converted:true,triangles:e.data.triangles,metrics:e.data.metrics,appearance:e.data.appearance}):reject(new Error(e.data.error||'Não foi possível converter o 3MF.'));};
    worker.onerror=()=>{worker.terminate();reject(new Error('Não foi possível processar este projeto neste dispositivo.'));};
    worker.postMessage({buffer,allowMetricsOnly},[buffer]);
  });
}
export function downloadConvertedStl(buffer:ArrayBuffer,filename:string){
  const url=URL.createObjectURL(new Blob([buffer],{type:'model/stl'}));const a=document.createElement('a');a.href=url;a.download=filename.replace(/(?:\.gcode)?\.3mf$|\.stl$/i,'')+'.stl';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

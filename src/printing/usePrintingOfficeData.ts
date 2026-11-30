import {useEffect,useState,useCallback,useRef} from 'react';
import {printingApi} from '../modules/printing3d';
import {modulesApi} from '../modules/api';
import type {CustomRequest,CustomFile,ModuleSettings} from '../modules/types';
export type PrintingSnapshot=Awaited<ReturnType<typeof printingApi.load>>;
export function usePrintingOfficeData(store:string,enabled:boolean){
 const [snapshot,setSnapshot]=useState<PrintingSnapshot>();const [projects,setProjects]=useState<{requests:CustomRequest[];files:CustomFile[];settings:ModuleSettings}>();
 const [errors,setErrors]=useState<string[]>([]),[loading,setLoading]=useState(enabled);
 const version=useRef(0),mounted=useRef(true);
 useEffect(()=>()=>{mounted.current=false;++version.current;},[]);
 const reload=useCallback(async()=>{
  if(!enabled)return;const id=++version.current;setLoading(true);
  const results=await Promise.allSettled([printingApi.load(store),Promise.all([modulesApi.customs(store),modulesApi.files(store),modulesApi.settings(store)])]);
  if(!mounted.current||id!==version.current)return;
  const problems:string[]=[];
  if(results[0].status==='fulfilled')setSnapshot(results[0].value);else{setSnapshot(undefined);problems.push('Produção e materiais: '+String(results[0].reason?.message||results[0].reason));}
  if(results[1].status==='fulfilled'){const [requests,files,settings]=results[1].value;setProjects({requests,files,settings});}else{setProjects(undefined);problems.push('Projetos: '+String(results[1].reason?.message||results[1].reason));}
  setErrors(problems);setLoading(false);
 },[store,enabled]);
 useEffect(()=>{mounted.current=true;void reload();return()=>{++version.current;};},[reload]);
 return {snapshot,projects,errors,loading,reload};
}

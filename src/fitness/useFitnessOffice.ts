import { useCallback,useEffect,useRef,useState } from 'react';
import { businessApi,moduleIsActive,type BusinessRecord,type BusinessStatus } from '../platform/api';
import { fitnessApi,type FitnessStatus,type FitnessWorkout,type FitnessStudent } from '../services/fitnessApi';
import { fitnessOffersApi,type FitnessOfferOrder } from '../services/fitnessOffersApi';
import { professionalApi,type AuthorizedStudent } from '../platform/professionalApi';
import { restFetch } from '../lib/supabaseRest';

export type ProfessionalAreas={fitness:boolean;training:boolean;nutrition:boolean;needs_mfa:boolean};
type Snapshot={linkedClients:FitnessStudent[]|null;clients:BusinessRecord[];services:BusinessRecord[];orders:FitnessOfferOrder[];workouts:FitnessWorkout[];agenda:FitnessStatus|null;authorized:AuthorizedStudent[];areas:ProfessionalAreas|null};
const empty=():Snapshot=>({linkedClients:null,clients:[],services:[],orders:[],workouts:[],agenda:null,authorized:[],areas:null});
async function loadOfficeClients(store:string){
 const clients=new Map<string,BusinessRecord>();let offset=0;
 for(;;){const page=await restFetch<BusinessRecord[]>(`food_business_clients?select=id,store_id,name,email,phone,active,created_at,updated_at&store_id=eq.${encodeURIComponent(store)}&order=created_at.desc,id.asc&limit=200&offset=${offset}`);
  if(!Array.isArray(page))throw new Error('Resposta de pessoas inválida.');
  const before=clients.size;for(const row of page)clients.set(row.id,row);
  if(page.length<200)return [...clients.values()];
  if(clients.size===before)throw new Error('A consulta de pessoas não avançou. Atualize antes de continuar.');offset+=page.length;
 }
}
export function useFitnessOffice(store:string,user:string,role:string,business:BusinessStatus){
 const [data,setData]=useState<Snapshot>(empty),[ready,setReady]=useState(false),[loading,setLoading]=useState(true),[errors,setErrors]=useState<Record<string,string>>({});
 const version=useRef(0);const active=useRef(store);active.current=store;
 const training=moduleIsActive(business,'training'),appointments=moduleIsActive(business,'appointments'),clients=moduleIsActive(business,'clients'),nutrition=moduleIsActive(business,'nutrition');
 const commercial=role==='owner'||role==='admin';
 const reload=useCallback(async()=>{
  const current=++version.current;setLoading(true);const next=empty(),failed:Record<string,string>={};
  if(role==='owner'&&training){try{await fitnessApi.ensureOwnerTraining(store);}catch(e){failed.profile=e instanceof Error?e.message:'Não foi possível conferir seu perfil de treinamento.';}}
  const tasks:[keyof Snapshot,()=>Promise<unknown>][]=[['areas',()=>restFetch<ProfessionalAreas>('rpc/food_fitness_professional_areas_v1',{method:'POST',body:{p_store:store}})]];
  if(clients)tasks.push(['clients',()=>loadOfficeClients(store)]);
  if(commercial&&clients&&(training||nutrition))tasks.push(['linkedClients',async()=>{
   const result=await fitnessApi.listStudentSessions(store);
   if(!Array.isArray(result.students))throw new Error('Resposta de vínculos inválida.');
   return result.students;
  }]);
  if(appointments)tasks.push(['services',async()=>{const r=await businessApi.operate(store,'services.list',{limit:500});if(!Array.isArray(r.items))throw new Error('Resposta de serviços inválida.');return r.items;}],['agenda',()=>fitnessApi.status(store)]);
  if(commercial&&(training||nutrition))tasks.push(['orders',()=>fitnessOffersApi.adminOrders(store)]);
  const results=await Promise.allSettled(tasks.map(([,task])=>task()));
  results.forEach((result,i)=>{const key=tasks[i][0];if(result.status==='fulfilled'){
   if(key==='areas'){const value=result.value as ProfessionalAreas;if(typeof value?.training!=='boolean'||typeof value?.nutrition!=='boolean')failed[key]='Resposta das permissões inválida.';else next.areas=value;}
   else if(key==='agenda'){const value=result.value as FitnessStatus;if(!Array.isArray(value?.appointments))failed[key]='Resposta da agenda inválida.';else next.agenda=value;}
   else if(Array.isArray(result.value))(next as unknown as Record<string,unknown>)[key]=result.value;
   else failed[key]='O servidor não retornou uma lista válida.';
  }else failed[key]=result.reason instanceof Error?result.reason.message:'Consulta indisponível.';});
  if(next.areas?.training||next.areas?.nutrition){const results=await Promise.allSettled([professionalApi.authorizedStudents(store),next.areas.training?fitnessApi.listWorkouts(store):Promise.resolve([])]);for(let i=0;i<results.length;i++){const result=results[i],key=i===0?'authorized':'workouts';if(result.status==='fulfilled'&&Array.isArray(result.value))(next as unknown as Record<string,unknown>)[key]=result.value;else failed[key]=result.status==='rejected'?(result.reason as Error).message:'Resposta de acompanhamento inválida.';}}
  if(active.current===store&&version.current===current){setData(next);setErrors(failed);setLoading(false);setReady(true);}
 },[store,user,role,training,nutrition,appointments,clients,commercial]);
 useEffect(()=>{setData(empty());setReady(false);setErrors({});void reload();return()=>{++version.current;};},[reload]);
 return {data,loading,ready,errors,reload,commercial};
}

import {useState} from 'react';
import {SmoothCollapse} from '../components/ui/MotionPrimitives';
import type {Assessment,TrainingSession} from '../services/fitnessFollowupApi';
import WorkspaceChart from '../workbench/WorkspaceChart';
const perceptions={expected:'Como esperado',easy:'Mais fácil',hard:'Mais difícil',guidance:'Preciso de orientação'};
const shortDate=(date:string)=>new Date(date.includes('T')?date:date+'T12:00:00').toLocaleDateString('pt-BR');

export function FitnessTrainingInsights({items}:{items:TrainingSession[]}){
 const [exercise,setExercise]=useState(''),[metric,setMetric]=useState<'load'|'repetitions'>('load');
 const names=[...new Set(items.flatMap(session=>session.prescription.exercises.map(row=>row.name)))];
 const selected=names.includes(exercise)?exercise:names[0];
 const sessions=items.slice().sort((a,b)=>a.started_at.localeCompare(b.started_at)).flatMap(session=>{
  const ids=new Set(session.prescription.exercises.filter(row=>row.name===selected).map(row=>row.id));
  const results=session.results.filter(row=>ids.has(row.exercise_id));
  return results.length?[{session,results}]:[];
 }).slice(-12);
 const points=sessions.flatMap(({session,results})=>{
  const values=results.map(row=>metric==='load'?row.load_kg:row.repetitions).filter((value):value is number=>typeof value==='number'&&Number.isFinite(value));
  return values.length?[{key:session.id,label:shortDate(session.started_at),value:Math.max(...values)}]:[];
 });
 const counts=Object.entries(perceptions).map(([key,label])=>({label,count:sessions.reduce((total,{results})=>total+results.filter(row=>row.perception===key).length,0)}));
 const total=counts.reduce((sum,row)=>sum+row.count,0);
 const title=metric==='load'?'Maior carga registrada por sessão':'Maior número de repetições por série em cada sessão';
 return <section className="fitness-insights" aria-label="Gráficos da evolução do treino">
  <div className="fitness-insights__controls"><label>Exercício<select value={selected||''} onChange={event=>setExercise(event.target.value)}>{names.map(name=><option key={name}>{name}</option>)}</select></label><label>O que comparar<select value={metric} onChange={event=>setMetric(event.target.value as typeof metric)}><option value="load">Cargas</option><option value="repetitions">Repetições</option></select></label></div>
  {points.length?<WorkspaceChart title={title} data={points} series={[{key:'value',label:metric==='load'?'Carga':'Repetições',color:'#3d5284'}]} unit={metric==='load'?'kg':'repetições'}/>:<p role="status">Ainda não há {metric==='load'?'cargas':'repetições'} registradas para este exercício.</p>}
  <p className="fitness-insights__note">Até 12 sessões com séries registradas para este exercício, incluindo treinos em andamento. A comparação mostra o maior valor informado em uma série e mantém as orientações da ficha.</p>
  {total>0&&<SmoothCollapse variant="bare" title="Como o treino foi percebido"><p>Percepção das {total} séries registradas nessas sessões.</p><ul className="fitness-perceptions">{counts.map(row=><li key={row.label}><span>{row.label}</span><strong>{row.count} {row.count===1?'série':'séries'}</strong><progress value={row.count} max={total} aria-label={row.label}/></li>)}</ul></SmoothCollapse>}
 </section>;
}

// Free-text clinical values remain free text. Only unambiguous numeric values with
// exactly matching name, unit and professional area may be compared.
function numberValue(value:string){
 const trimmed=value.trim();
 if(!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(trimmed))return null;
 const result=Number(trimmed.replace(',','.'));return Number.isFinite(result)?result:null;
}
export function FitnessAssessmentTrends({items}:{items:Assessment[]}){
 const [measure,setMeasure]=useState('');
 const groups=new Map<string,{label:string;unit:string;points:{key:string;label:string;value:number}[]}>();
 items.filter(item=>item.released).slice().sort((a,b)=>a.measured_on.localeCompare(b.measured_on)).forEach(item=>{
  const seen=new Set<string>();
  item.measurements.forEach(row=>{
   const value=numberValue(row.value);if(value===null||!row.name.trim())return;
   const key=JSON.stringify([item.kind,row.name.trim(),row.unit.trim()]);
   // Repeated names inside one assessment do not form a time series.
   if(seen.has(key))return;seen.add(key);
   const group=groups.get(key)||{label:`${row.name.trim()} · ${item.kind==='nutrition'?'Nutrição':'Treinamento'}`,unit:row.unit.trim(),points:[]};
   group.points.push({key:item.id,label:shortDate(item.measured_on),value});groups.set(key,group);
  });
 });
 const available=[...groups.entries()].filter(([,group])=>group.points.length>1);
 const selected=available.find(([key])=>key===measure)||available[0];
 if(!selected)return null;
 return <section className="fitness-insights" aria-label="Comparação de avaliações liberadas"><label>Medida para acompanhar<select value={selected[0]} onChange={event=>setMeasure(event.target.value)}>{available.map(([key,group])=><option key={key} value={key}>{group.label}{group.unit?` (${group.unit})`:''}</option>)}</select></label><WorkspaceChart title={selected[1].label} data={selected[1].points.slice(-12)} series={[{key:'value',label:'Valor registrado',color:'#30715c'}]} unit={selected[1].unit}/><p className="fitness-insights__note">Até 12 avaliações liberadas com o mesmo nome e unidade de medida. A interpretação permanece com o profissional responsável.</p></section>;
}

import {useId} from 'react';
import {Bar,BarChart,CartesianGrid,Cell,Legend,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
import './workspaceTools.css';
export type ChartDatum={key:string;label:string;[metric:string]:string|number};
export type ChartSeries={key:string;label:string;color:string};
type Props={title:string;data:ChartDatum[];series:ChartSeries[];unit?:string;kind?:'line'|'bar';format?:(value:number)=>string;onSelect?:(key:string)=>void;selected?:string};
const numeric=(value:number)=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(value);
export default function WorkspaceChart({title,data,series,unit='',kind='line',format=numeric,onSelect,selected}:Props){
 const id=useId();const value=(n:number)=>`${format(n)}${unit?' '+unit:''}`;
 const axes=<><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="label" tick={{fontSize:12}} minTickGap={24}/><YAxis width={70} tick={{fontSize:12}} tickFormatter={format} domain={[0,'auto']}/><Tooltip formatter={v=>value(Number(v))}/><Legend/></>;
 return <figure className="vw-history-chart" aria-labelledby={id}>
  <figcaption id={id}>{title}{unit?` · ${unit}`:''}</figcaption>
  <div className="vw-history-chart__plot" role="img" aria-label={`${title}. Os mesmos valores estão disponíveis na tabela abaixo.`}>
   <ResponsiveContainer width="100%" height="100%" minWidth={0}>
    {kind==='bar'?<BarChart accessibilityLayer data={data} margin={{top:12,right:8,bottom:8,left:0}}>{axes}{series.map(s=><Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} isAnimationActive={false}>{data.map(row=><Cell key={row.key} cursor={onSelect?'pointer':undefined} onClick={()=>onSelect?.(row.key)} opacity={!selected||selected===row.key?1:.6}/>)}</Bar>)}</BarChart>:<LineChart accessibilityLayer data={data} margin={{top:12,right:14,bottom:8,left:0}}>{axes}{series.map(s=><Line key={s.key} type="linear" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={3} dot={{r:4}} connectNulls={false} isAnimationActive={false}/>)}</LineChart>}
   </ResponsiveContainer>
  </div>
  <SmoothCollapse className="vw-history-chart__values" variant="bare" title="Ver valores do gráfico"><div className="vw-table-scroll" tabIndex={0} role="region" aria-label={`Valores de ${title}`}><table><caption>{title}{unit?` (${unit})`:''}</caption><thead><tr><th scope="col">Registro</th>{series.map(s=><th key={s.key} scope="col">{s.label}</th>)}</tr></thead><tbody>{data.map(row=><tr key={row.key}><th scope="row">{onSelect?<button type="button" className="vw-control" aria-pressed={selected===row.key} onClick={()=>onSelect(row.key)}>{row.label}</button>:row.label}</th>{series.map(s=><td key={s.key}>{typeof row[s.key]==='number'?value(row[s.key] as number):'Sem registro'}</td>)}</tr>)}</tbody></table></div></SmoothCollapse>
 </figure>;
}

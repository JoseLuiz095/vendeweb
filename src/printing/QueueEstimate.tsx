import {useState} from 'react';
import {hoursTotal,type PrintJob} from '../modules/printing3d';

export default function QueueEstimate({jobs}:{jobs:PrintJob[]}){
 const [start,setStart]=useState('');
 const [extra,setExtra]=useState('0');
 const [selected,setSelected]=useState<string[]>([]);
 const queue=jobs.filter(j=>selected.includes(j.id));
 const durations=queue.map(j=>hoursTotal(j.plan,j.quantity));
 const ready=start && queue.length && durations.every(h=>Number.isFinite(h)&&h>0) && extra!=='' && Number(extra)>=0 && Number.isInteger(Number(extra));
 const minutes=Math.ceil(durations.reduce((total,h)=>total+h*60,0))+Number(extra);
 const finish=new Date(Date.parse(start)+minutes*60000);
 return <details>
   <summary>Simular prazo em uma impressora</summary>
   <p>Selecione trabalhos compatíveis com a mesma máquina. A simulação usa o tempo integral dos lotes, sem pausas automáticas. Para uma impressão em andamento, use o horário em que a máquina ficará livre.</p>
   <label>Máquina livre em (horário deste dispositivo)<input style={{maxWidth:'100%',minWidth:0}} type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label>
   {jobs.filter(j=>j.status==='waiting').map(j=><label style={{display:'flex',alignItems:'center',gap:8}} key={j.id}>
     <input style={{width:20}} type="checkbox" checked={selected.includes(j.id)} onChange={e=>setSelected(e.target.checked?[...selected,j.id]:selected.filter(id=>id!==j.id))}/>
     {j.description} · {j.quantity} peça(s)
   </label>)}
   {!jobs.some(j=>j.status==='waiting') && <p>Não há trabalhos aguardando preparação.</p>}
   <label>Preparação e acabamento totais (min)<input type="number" min="0" step="1" value={extra} onChange={e=>setExtra(e.target.value)}/></label>
   <p role="status">{ready&&Number.isFinite(finish.getTime())?'Término estimado em '+finish.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})+' · '+minutes+' min':'Informe o início e selecione lotes com duração cadastrada.'}</p>
 </details>;
}

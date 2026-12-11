import {useState} from 'react';
import {printingQueue} from '../workbench/pilotOperations';
import type {PrintJob} from '../modules/printing3d';
import './printing-office.css';
import '../workbench/pilot-operations.css';
export default function PrintingQueuePlanner({jobs}:{jobs:PrintJob[]}){
 const [machines,setMachines]=useState('1'),[hours,setHours]=useState('8');
 const result=printingQueue(jobs,Number(hours),Number(machines));
 const valid=Number(machines)>=1&&Number(machines)<=100&&Number.isInteger(Number(machines))&&Number(hours)>0&&Number(hours)<=24;
 return <section className="p3-panel pilot-section"><h2>Capacidade da fila</h2><p>Simule quantos dias de máquina sua fila exige. Use a agenda abaixo para registrar as vagas reais. Não altera o orçamento nem o consumo.</p>
 <div className="pilot-controls"><label>Impressoras disponíveis<input type="number" min="1" max="100" step="1" value={machines} onChange={e=>setMachines(e.target.value)}/></label><label>Horas disponíveis por máquina/dia<input type="number" min="0.5" max="24" step=".5" value={hours} onChange={e=>setHours(e.target.value)}/></label></div>
 <div className="pilot-kpis"><div className="pilot-kpi"><small>Lotes ativos</small><strong>{result.count}</strong></div><div className="pilot-kpi"><small>Peças na fila</small><strong>{result.pieces}</strong></div><div className="pilot-kpi"><small>Horas previstas conhecidas</small><strong>{result.hours.toLocaleString('pt-BR',{maximumFractionDigits:2})} h</strong></div><div className="pilot-kpi"><small>Dias de capacidade equivalente</small><strong>{valid?result.days:'—'}</strong></div></div>
 {result.missing>0&&<p className="pilot-alert">{result.missing} lote(s) sem tempo informado. A estimativa está incompleta.</p>}
 <p className="pilot-note">Considera a duração total dos lotes ativos, inclusive em impressão. Não desconta tempo transcorrido, manutenção, incompatibilidade de máquina ou trocas de material. Não representa uma promessa de entrega.</p>
 </section>;
}

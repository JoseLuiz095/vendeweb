import {useEffect,useState} from 'react';
import {restFetch} from '../lib/supabaseRest';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
type Item={id:string;order_code:string;name:string;quantity:number;job_id:string|null;job_status:string|null};
export default function PrintingEventKits({store,onCreated}:{store:string;onCreated:()=>void}){
 const [items,setItems]=useState<Item[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[open,setOpen]=useState(false);
 const load=()=>restFetch<Item[]>('rpc/food_print_event_jobs_v1',{method:'POST',body:{p_store:store}});
 useEffect(()=>{if(!open)return;let live=true;void load().then(v=>{if(live)setItems(v)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[store,open]);
 const prepare=async(id:string)=>{if(busy)return;setBusy(true);setError('');try{await restFetch('rpc/food_print_event_jobs_v1',{method:'POST',body:{p_store:store,p_item:id}});setItems(await load());onCreated();}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <SmoothCollapse className="p3-panel" variant="bare" open={open} onOpenChange={setOpen} title={<strong>Preparar peças de combos e eventos</strong>}><p>Reaproveite a quantidade contratada em um lote da fila. Revise tempo e materiais antes de imprimir. Preparar o lote não baixa filamento, confirma pagamento ou promete prazo.</p>{error&&<p role="alert">{error}</p>}{items.map(i=><article className="p3-task" key={i.id}><div><strong>Evento {i.order_code} · {i.name}</strong><p>{i.quantity} peças · {i.job_id?'Lote já vinculado à fila':'Aguardando preparação'}</p></div>{!i.job_id&&<button className="secondary-button" disabled={busy} onClick={()=>void prepare(i.id)}>Preparar lote</button>}</article>)}{!items.length&&!error&&<p>Nenhum componente 3D de evento encontrado. As peças com saldo de pronta entrega continuam no fluxo de estoque.</p>}</SmoothCollapse>;
}

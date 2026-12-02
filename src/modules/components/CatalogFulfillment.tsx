import {useEffect,useState} from 'react';
import {restFetch} from '../../lib/supabaseRest';
import type {ModuleCommand} from './OffersPanel';
export default function CatalogFulfillment({store,order,command,busy}:{store:string;order:string;command:ModuleCommand;busy:boolean}){
 const [items,setItems]=useState<{item_id:string;state:string}[]>([]),[reference,setReference]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let live=true;setItems([]);setError('');void restFetch<{item_id:string;state:string}[]>(`food_module_catalog_holds?select=item_id,state,food_module_order_items!inner(order_id)&store_id=eq.${encodeURIComponent(store)}&food_module_order_items.order_id=eq.${encodeURIComponent(order)}`).then(rows=>{if(live)setItems(rows)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[store,order,busy]);
 if(error)return <p role="alert">Não foi possível conferir os componentes vinculados: {error}</p>;
 if(!items.length)return null;
 const delivering=items.some(i=>i.state==='paid'),returning=items.some(i=>i.state==='return_pending');
 return <section><h4>Peças do catálogo e evento físico</h4><p>{items.filter(i=>['reserved','paid'].includes(i.state)).length} componentes reservados · {items.filter(i=>i.state==='delivered').length} entregues · {items.filter(i=>i.state==='return_pending').length} retornos a conferir.</p>{(delivering||returning)&&<form onSubmit={e=>{e.preventDefault();void command(returning?'catalog_return':'catalog_fulfill',{order_id:order,reference})}}><label>Conferência da {returning?'devolução física':'entrega / retirada realizada'}<input required minLength={3} maxLength={200} value={reference} onChange={e=>setReference(e.target.value)}/></label><button className="button" disabled={busy}>{returning?'Registrar retorno conferido ao estoque':'Registrar entrega realizada'}</button><p>O pagamento mantém a reserva. Somente esta conferência registra a saída física; cancelamento após entrega exige retorno conferido.</p></form>}</section>;
}

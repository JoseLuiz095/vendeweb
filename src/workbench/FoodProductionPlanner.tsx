import {useState,useEffect} from 'react';
import {Link} from 'react-router-dom';
import type {Order,InventoryItem,ProductRecipe,ProductRecipeItem} from '../types';
import {inventoryApi} from '../services/inventoryApi';
import {addDays,dayKey,productionQueue,ingredientForecast} from './pilotOperations';
import './pilot-operations.css';
const fmt=(n:number)=>n.toLocaleString('pt-BR',{maximumFractionDigits:3});
export default function FoodProductionPlanner({store,orders,timezone}:{store:string;orders:Order[];timezone?:string}){
 const [horizon,setHorizon]=useState(0),[expanded,setExpanded]=useState(false),[refresh,setRefresh]=useState(0);
 const [snapshot,setSnapshot]=useState<{store:string;items:InventoryItem[];recipes:ProductRecipe[];lines:ProductRecipeItem[]}|null>(null),[error,setError]=useState('');
 useEffect(()=>{if(!expanded)return;let alive=true;setSnapshot(null);setError('');void Promise.all([inventoryApi.listItems(store),inventoryApi.listRecipes(store),inventoryApi.listAllRecipeItems(store)]).then(([items,recipes,lines])=>{if(alive)setSnapshot({store,items,recipes,lines});}).catch(e=>{if(alive)setError(e.message||'Não foi possível consultar as fichas.');});return()=>{alive=false};},[store,expanded,refresh]);
 const queue=productionQueue(orders,addDays(dayKey(new Date(),timezone),horizon),timezone);
 const forecast=snapshot?.store===store?ingredientForecast(queue.rows,snapshot.recipes,snapshot.lines,snapshot.items):null;
 return <section className="admin-card pilot-section" aria-label="Planejamento de produção">
  <h2>O que preparar e entregar</h2><p>Pedidos em aberto até a data escolhida, incluindo atrasados. Confira as quantidades antes de produzir: pedidos confirmados podem já ter consumido estoque.</p>
  <div className="pilot-controls"><label>Planejar até<select value={horizon} onChange={e=>setHorizon(Number(e.target.value))}><option value={0}>Hoje</option><option value={1}>Amanhã</option><option value={6}>Próximos 7 dias</option></select></label><Link className="secondary-button" to="/admin/pedidos?queue=fulfillment">Abrir pedidos</Link></div>
  <div className="pilot-kpis"><div className="pilot-kpi"><small>Pedidos abertos</small><strong>{queue.orderCount}</strong></div><div className="pilot-kpi"><small>Unidades confirmadas em preparo / a preparar</small><strong>{fmt(queue.rows.reduce((n,r)=>n+r.quantity,0))}</strong></div><div className="pilot-kpi"><small>Unidades aguardando reposição</small><strong>{fmt(queue.rows.reduce((n,r)=>n+r.restock,0))}</strong></div></div>
  {queue.missing>0&&<p className="pilot-alert">{queue.missing} registro(s) sem itens completos. Consulte os pedidos.</p>}
  <div className="pilot-list">{queue.rows.map((r,i)=><article key={i}><div><strong>{r.name}</strong>{r.details&&<p>{r.details}</p>}<p>{fmt(r.quantity)} confirmadas · {fmt(r.pending)} aguardando confirmação</p>{r.restock>0&&<p className="pilot-alert">Reposição pendente: {fmt(r.restock)}</p>}</div></article>)}</div>
  {!queue.rows.length&&<p>Nenhum item em preparo nos pedidos carregados.</p>}
  <button type="button" className="secondary-button" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>{expanded?'Ocultar previsão de insumos':'Conferir insumos pelas fichas técnicas'}</button>
  {expanded&&<div><h3>Consumo bruto previsto</h3><p className="pilot-note">Estimativa de receita para as quantidades confirmadas. Não é saldo a comprar: não subtrai consumo já baixado, nem reserva ou movimenta estoque.</p>{error?<p role="alert">{error} <button type="button" onClick={()=>setRefresh(v=>v+1)}>Tentar de novo</button></p>:!forecast?<p role="status">Consultando fichas técnicas…</p>:<><div className="pilot-list">{forecast.rows.map(r=><article key={r.item.id}><div><strong>{r.item.name}</strong><p>Receita: {fmt(r.quantity)} {r.item.unit} · estoque atual: {fmt(r.item.currentQuantity)} {r.item.unit}</p>{r.item.currentQuantity<r.item.reorderPoint&&<p>Estoque abaixo do mínimo cadastrado.</p>}</div></article>)}</div>{forecast.unresolved>0&&<p className="pilot-alert">{forecast.unresolved} grupo(s) exigem conferência manual de ficha, opções ou unidade.</p>}<Link to="/admin/estoque" className="text-link">Conferir estoque e fichas →</Link></>}</div>}
  <p className="pilot-note">Visão agregada dos pedidos carregados no painel, sem separar pontos de estoque; os pedidos de eventos e as movimentações de estoque mantêm seus fluxos próprios.</p>
 </section>;
}

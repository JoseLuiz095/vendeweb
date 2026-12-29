import ProductionPurchases from './ProductionPurchases';
import {ChefHat,ShoppingBag,Package,AlertTriangle} from 'lucide-react';
import {useState,useEffect} from 'react';
import {Link} from 'react-router-dom';
import type {Order,InventoryItem,ProductRecipe,ProductRecipeItem} from '../types';
import {inventoryApi} from '../services/inventoryApi';
import {addDays,dayKey,productionQueue,ingredientForecast,recordedRecipeConsumption} from './pilotOperations';
import './pilot-operations.css';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
const fmt=(n:number)=>n.toLocaleString('pt-BR',{maximumFractionDigits:3});

function RecordedConsumption({store,orderKey,items}:{store:string;orderKey:string;items:InventoryItem[]}){
  const [result, setResult] = useState<Map<string, number>>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setError(false);
    void inventoryApi.listRecipeMovements(store, orderKey ? orderKey.split(',') : []).then(movements => {
      if (current) setResult(recordedRecipeConsumption(movements));
    }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [store, orderKey, attempt]);
  const rows = items.filter(item => result?.has(item.id));
  return <section aria-label="Baixas de insumos já registradas">
    <h3>Baixas de insumos já registradas</h3>
    <p className="pilot-note">Consumo lançado pelas fichas dos pedidos confirmados ou em preparo deste período, descontados os estornos.</p>
    {error ? <p role="alert">Não foi possível conferir as baixas. <button type="button" className="secondary-button" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></p>
      : !result ? <p role="status">Conferindo movimentações…</p>
      : rows.length === 0 ? <p>Nenhuma baixa por ficha técnica encontrada para esses pedidos.</p>
      : <div className="pilot-list">{rows.map(item => <article key={item.id}>
        <strong>{item.name}{!item.active && ' (arquivado)'}</strong><span>{fmt(result.get(item.id) ?? 0)} {item.unit}</span>
      </article>)}</div>}
  </section>;
}

export default function FoodProductionPlanner({store,orders,timezone}:{store:string;orders:Order[];timezone?:string}){
 const [horizon,setHorizon]=useState(0),[expanded,setExpanded]=useState(false),[refresh,setRefresh]=useState(0);
 const [purchasesOpened, setPurchasesOpened] = useState(false);
 const [wholeBatches, setWholeBatches] = useState(false);
 const [snapshot,setSnapshot]=useState<{store:string;items:InventoryItem[];recipes:ProductRecipe[];lines:ProductRecipeItem[]}|null>(null),[error,setError]=useState('');
 useEffect(()=>{if(!expanded)return;let alive=true;setSnapshot(null);setError('');void Promise.all([inventoryApi.listItems(store,true),inventoryApi.listRecipes(store),inventoryApi.listAllRecipeItems(store)]).then(([items,recipes,lines])=>{if(alive)setSnapshot({store,items,recipes,lines});}).catch(e=>{if(alive)setError(e.message||'Não foi possível consultar as fichas.');});return()=>{alive=false};},[store,expanded,refresh]);
 const queue=productionQueue(orders,addDays(dayKey(new Date(),timezone),horizon),timezone);
 const orderKey = queue.confirmedOrderIds.join(',');
 const forecast=snapshot?.store===store?ingredientForecast(queue.rows,snapshot.recipes,snapshot.lines,snapshot.items,wholeBatches):null;
 return <section className="admin-card pilot-section" aria-label="Planejamento de produção">
  <h2 className="vw-inline-icon"><ChefHat size={22} aria-hidden="true"/>O que preparar e entregar</h2><p>Pedidos em aberto até a data escolhida, incluindo atrasados. Confira as quantidades antes de produzir: pedidos confirmados podem já ter consumido estoque.</p>
  <div className="pilot-controls"><label>Planejar até<select value={horizon} onChange={e=>setHorizon(Number(e.target.value))}><option value={0}>Hoje</option><option value={1}>Amanhã</option><option value={6}>Próximos 7 dias</option></select></label><Link className="secondary-button" to="/admin/pedidos?queue=fulfillment">Abrir pedidos</Link></div>
  <div className="pilot-kpis"><div className="pilot-kpi"><small className="vw-inline-icon"><ShoppingBag size={16} aria-hidden="true"/>Pedidos abertos</small><strong>{queue.orderCount}</strong></div><div className="pilot-kpi"><small className="vw-inline-icon"><Package size={16} aria-hidden="true"/>Unidades confirmadas em preparo / a preparar</small><strong>{fmt(queue.rows.reduce((n,r)=>n+r.quantity,0))}</strong></div><div className="pilot-kpi"><small className="vw-inline-icon"><AlertTriangle size={16} aria-hidden="true"/>Unidades aguardando reposição</small><strong>{fmt(queue.rows.reduce((n,r)=>n+r.restock,0))}</strong></div></div>
  {queue.missing>0&&<p className="pilot-alert">{queue.missing} registro(s) sem itens completos. Consulte os pedidos.</p>}
  <div className="pilot-list">{queue.rows.map((r,i)=><article key={i}><div><strong>{r.name}</strong>{r.details&&<p>{r.details}</p>}<p>{fmt(r.quantity)} confirmadas · {fmt(r.pending)} aguardando confirmação</p>{r.restock>0&&<p className="pilot-alert">Reposição pendente: {fmt(r.restock)}</p>}</div></article>)}</div>
  {!queue.rows.length&&<p>Nenhum item em preparo nos pedidos carregados.</p>}
  <button type="button" className="secondary-button" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>{expanded?'Ocultar previsão de insumos':'Conferir insumos pelas fichas técnicas'}</button>
  {expanded && <div>
    <div className="pilot-controls">
      <label>Como calcular os insumos
        <select value={wholeBatches ? 'batches' : 'demand'} onChange={event => setWholeBatches(event.target.value === 'batches')}>
          <option value="demand">Pela quantidade pedida</option>
          <option value="batches">Por lotes inteiros da receita</option>
        </select>
      </label>
    </div>
    {error ? <p role="alert">{error} <button type="button" onClick={() => setRefresh(value => value + 1)}>Tentar de novo</button></p>
      : !forecast ? <p role="status">Consultando fichas técnicas…</p>
      : <>
        {wholeBatches && forecast.batches.length > 0 && <>
          <h3>Lotes a preparar</h3>
          <div className="pilot-list">{forecast.batches.map(batch => <article key={batch.productId}>
            <div>
              <strong>{batch.name}</strong>
              <p>{fmt(batch.count)} {batch.count === 1 ? 'lote' : 'lotes'} de {fmt(batch.yieldQuantity)} un. · {fmt(batch.demand)} un. pedidas</p>
              <p>Sobra prevista: {fmt(batch.surplus)} un.</p>
            </div>
          </article>)}</div>
        </>}
        <h3>Consumo bruto previsto</h3>
        <p className="pilot-note">Estimativa baseada nas fichas dos pedidos confirmados. Confira as baixas já registradas antes de decidir o que comprar.</p>
        {forecast.rows.length === 0 && <p>Nenhum consumo calculado para os pedidos e fichas disponíveis.</p>}
        <div className="pilot-list">{forecast.rows.map(row => <article key={row.item.id}><div>
          <strong>{row.item.name}</strong>
          <p>Receita: {fmt(row.quantity)} {row.item.unit} · estoque atual: {fmt(row.item.currentQuantity)} {row.item.unit}</p>
          {row.item.currentQuantity < row.item.reorderPoint && <p>Estoque abaixo do mínimo cadastrado.</p>}
        </div></article>)}</div>
        {forecast.unresolved > 0 && <SmoothCollapse className="pilot-alert" variant="bare" title={`Conferir ficha, opções ou unidade (${forecast.unresolved})`}>
          <ul>{forecast.unresolvedRows.map(row => <li key={JSON.stringify([row.productId || row.name, row.details])}>
            {row.name}{row.details && ` · ${row.details}`} · {fmt(row.quantity)} un. pedidas
          </li>)}</ul>
        </SmoothCollapse>}
        {snapshot && <RecordedConsumption key={store+':'+orderKey} store={store} orderKey={orderKey} items={snapshot.items}/>}
        <Link to="/admin/estoque?visao=produtos" className="text-link">Conferir estoque e fichas →</Link>
      </>}
  </div>}
  <SmoothCollapse variant="bare" open={purchasesOpened} onOpenChange={setPurchasesOpened} title="Compras da produção">
    {purchasesOpened && <ProductionPurchases store={store} orders={orders} timezone={timezone} />}
  </SmoothCollapse>
  <p className="pilot-note">Visão agregada dos pedidos carregados no painel, sem separar pontos de estoque; os pedidos de eventos e as movimentações de estoque mantêm seus fluxos próprios.</p>
 </section>;
}

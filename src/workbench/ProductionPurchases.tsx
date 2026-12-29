import { useEffect, useState } from 'react';
import type { InventoryItem, InventoryMovement, Order, ProductRecipe, ProductRecipeItem } from '../types';
import { inventoryApi } from '../services/inventoryApi';
import { addDays, dayKey, ingredientForecast, productionPurchaseOrders, productionPurchaseRows, productionQueue } from './pilotOperations';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

const format = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 6 });

type Snapshot = {
  key: string;
  items: InventoryItem[];
  recipes: ProductRecipe[];
  lines: ProductRecipeItem[];
  movements: InventoryMovement[];
};

export default function ProductionPurchases({ store, orders, timezone }: { store: string; orders: Order[]; timezone?: string }) {
  const today = dayKey(new Date(), timezone);
  const [from, setFrom] = useState(today);
  const [through, setThrough] = useState(() => addDays(today, 6));
  const [wholeBatches, setWholeBatches] = useState(false);
  const [includeOverdue, setIncludeOverdue] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failedKey, setFailedKey] = useState('');
  const [packs,setPacks]=useState<Record<string,string>>({});
  const [draft, setDraft] = useState<{ key: string; text: string }>();
  const validPeriod = Boolean(from && through && from <= through);
  const selected = validPeriod ? productionPurchaseOrders(orders, from, through, timezone, includeOverdue) : [];
  const queue = productionQueue(selected, through, timezone);
  const orderKey = queue.confirmedOrderIds.join(',');
  const key = JSON.stringify([store, from, through, orderKey, attempt]);
  const draftKey = JSON.stringify([key, queue.rows, queue.missing, wholeBatches,packs]);

  useEffect(() => {
    if (!validPeriod || !orderKey) return;
    let active = true;
    void Promise.all([
      inventoryApi.listItems(store),
      inventoryApi.listRecipes(store),
      inventoryApi.listAllRecipeItems(store),
      inventoryApi.listRecipeMovements(store, orderKey.split(',')),
    ]).then(([items, recipes, lines, movements]) => {
      if (active) setSnapshot({ key, items, recipes, lines, movements });
    }).catch(() => {
      if (active) setFailedKey(key);
    });
    return () => { active = false; };
  }, [key, orderKey, store, validPeriod]);

  const data = snapshot?.key === key ? snapshot : undefined;
  const forecast = data ? ingredientForecast(queue.rows, data.recipes, data.lines, data.items, wholeBatches) : undefined;
  const rows = forecast && data ? productionPurchaseRows(forecast, data.movements) : [];
  const groups = [
    { name: 'Insumos', rows: rows.filter(row => row.item.kind !== 'packaging') },
    { name: 'Embalagens', rows: rows.filter(row => row.item.kind === 'packaging') },
  ];

  function packSummary(id:string, shortage:number, unit:string){
    const size=Number(packs[id]);
    if(!(size>0&&Number.isFinite(size)))return '';
    const amount=Math.ceil(Math.round(shortage*1e6)/Math.round(size*1e6));
    if(!Number.isSafeInteger(amount)||amount<=0)return '';
    return amount+' pacote(s) de '+format(size)+' '+unit+' · sobra '+format(Math.max(0,amount*size-shortage))+' '+unit;
  }
  function openDraft() {
    const text = groups.map(group => {
      const shortages = group.rows.filter(row => row.shortage > 0);
      return shortages.length ? [group.name, ...shortages.map(row => `${row.item.name} · ${format(row.shortage)} ${row.item.unit}${packs[row.item.id]?' · '+packSummary(row.item.id,row.shortage,row.item.unit):''}`)].join('\n') : '';
    }).filter(Boolean).join('\n\n');
    setDraft({ key: draftKey, text });
  }

  return <section aria-label="Compras da produção">
    <p className="pilot-note">Encomendas confirmadas ou em preparo. A previsão usa o estoque central de insumos da loja e as baixas registradas nas fichas.</p>
    <div className="pilot-controls">
      <label>De<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label>Até<input type="date" value={through} onChange={event => setThrough(event.target.value)} /></label>
      <label>Incluir pedidos anteriores a “De”<select value={includeOverdue ? 'yes' : 'no'} onChange={event => setIncludeOverdue(event.target.value === 'yes')}><option value="no">Não incluir</option><option value="yes">Incluir</option></select></label>
      <label>Calcular por<select value={wholeBatches ? 'batches' : 'demand'} onChange={event => setWholeBatches(event.target.value === 'batches')}><option value="demand">Pedidos</option><option value="batches">Lotes inteiros</option></select></label>
    </div>
    {wholeBatches && <p className="pilot-note">Inclui a sobra prevista dos lotes. Confira o rendimento antes de comprar.</p>}
    {orders.length >= 100 && <p role="alert">O painel atingiu o limite de pedidos carregados. A lista pode estar incompleta.</p>}
    {!validPeriod ? <p role="alert">Informe um período válido.</p>
      : !orderKey ? <p>Nenhuma encomenda confirmada no período.</p>
      : failedKey === key ? <p role="alert">Falha ao consultar fichas, saldos ou baixas. <button type="button" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></p>
      : !forecast ? <p role="status">Calculando necessidade de compra.</p>
      : <>
        <p>{queue.orderCount} pedido(s) considerados.</p>
        {wholeBatches && forecast.batches.length > 0 && <SmoothCollapse variant="bare" title="Lotes e sobras previstas"><ul>{forecast.batches.map(batch => <li key={batch.productId}>{batch.name}: {format(batch.count)} lote(s) de {format(batch.yieldQuantity)} un. · sobra {format(batch.surplus)} un.</li>)}</ul></SmoothCollapse>}
        {queue.missing > 0 && <p role="alert">Há pedidos com itens incompletos. Confira os pedidos antes da compra.</p>}
        {forecast.unresolvedRows.length > 0 && <div className="pilot-alert">
          <strong>Itens que precisam de conferência</strong>
          <ul>{forecast.unresolvedRows.map(row => <li key={JSON.stringify([row.productId || row.name, row.details])}>
            {row.name}{row.details && ` · ${row.details}`} ({format(row.quantity)} un.) · confira a ficha, o rendimento e a conversão de unidades.
          </li>)}</ul>
        </div>}
        {rows.length === 0 && <p>Nenhuma necessidade calculada pelas fichas disponíveis.</p>}
        {groups.map(group => group.rows.length > 0 && <section key={group.name}>
          <h4>{group.name}</h4>
          <div className="pilot-list">{group.rows.map(({ item, quantity, remaining, stockUsed, shortage }) => <article key={item.id}><div>
            <strong>{item.name}</strong>
            <p>Necessário {format(quantity)} {item.unit} · saldo usado {format(stockUsed)} {item.unit} · falta {format(shortage)} {item.unit}</p>
            {shortage>0 && <SmoothCollapse variant="bare" keepMounted title="Comprar por pacote">
              <label>Conteúdo por pacote ({item.unit})<input type="number" min="0.000001" step="any" inputMode="decimal" disabled={draft?.key===draftKey}
                value={packs[item.id]||''} onChange={e=>setPacks({...packs,[item.id]:e.target.value})}/></label>
              <output>{packSummary(item.id,shortage,item.unit)||'Informe o tamanho na unidade do insumo.'}</output>
            </SmoothCollapse>}
            {remaining < quantity && <p>Baixa registrada {format(quantity - remaining)} {item.unit}</p>}
          </div></article>)}</div>
        </section>)}
        {draft?.key === draftKey ? <><label>Rascunho de compra para editar e copiar
          <textarea rows={6} style={{ width: '100%' }} value={draft.text} onChange={event => setDraft({ key: draftKey, text: event.target.value })} />
        </label><button type="button" className="secondary-button" onClick={()=>{if(window.confirm('Descartar o rascunho editado para recalcular os pacotes?'))setDraft(undefined)}}>Recalcular pacotes</button></> : (rows.length > 0 || forecast.unresolved > 0) && <button type="button" className="secondary-button" onClick={openDraft}>Gerar rascunho de compra</button>}
      </>}
  </section>;
}

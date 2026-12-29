import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../contexts/StoreContext';
import { restFetch } from '../lib/supabaseRest';
import { currency } from '../utils/format';
import { ImageWithFallback } from '../components/ui/ImageWithFallback';
import { FULFILLMENT_MODE_OPTIONS, resolveFulfillmentMode } from './printPresets';
import { createId } from '../utils/id';
import { orderStageLabels } from './officeModel';
import PrintingDialog from './PrintingDialog';
import { CalculationSummary, CalculationParameters, useProductCalculation } from './ProductCalculation';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

type Adjustment = {id: string; quantity_delta: number; reason: string; created_at: string};
type LocationMovement = {id: string; movement_type: string; quantity: number; from_location_id?: string; to_location_id?: string; reason?: string; created_at: string};
type OrderMovement = {id: string; event_type: string; quantity: number; created_at: string};
const eventLabels: Record<string, string> = {sale: 'Baixa por venda', reserve: 'Reserva', release: 'Liberação de reserva', commit: 'Baixa do pedido', restore: 'Estorno da baixa'};

export default function PrintingProductOverview({productId, close, embedded = false}: {productId: string; close: () => void; embedded?: boolean}) {
  const {products, orders, categories, settings, dataMode, updateProductStock} = useStore();
  const product = products.find(item => item.id === productId && item.storeId === settings.id);
  const [mode, setMode] = useState<'add' | 'remove'>('add');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [history, setHistory] = useState<Array<{id: string; label: string; date: string}>>([]);
  const [historyStatus, setHistoryStatus] = useState('');
  const pending = useRef(false);
  const operation = useRef<{intent: string; key: string} | undefined>(undefined);
  const storeId = settings.id;
  const calculation = useProductCalculation(storeId, product?.id);

  useEffect(() => {
    if (dataMode === 'demo') return;
    let live = true;
    setHistoryStatus('Carregando movimentações…');
    const scope = `store_id=eq.${encodeURIComponent(storeId)}&product_id=eq.${encodeURIComponent(productId)}&order=created_at.desc&limit=20`;
    void Promise.all([
      restFetch<Adjustment[]>(`food_product_stock_movements?${scope}&select=id,quantity_delta,reason,created_at`),
      restFetch<LocationMovement[]>(`food_stock_location_movements?${scope}&select=id,movement_type,quantity,from_location_id,to_location_id,reason,created_at`),
      restFetch<OrderMovement[]>(`food_order_stock_movements?${scope}&select=id,event_type,quantity,created_at`),
    ]).then(([adjustments, locations, orderEvents]) => {
      if (!live) return;
      const movementRows = [
        ...adjustments.map(row => ({id: `adjustment-${row.id}`, date: row.created_at,
          label: `Ajuste físico · ${row.quantity_delta > 0 ? '+' : ''}${row.quantity_delta} · ${row.reason}`})),
        ...locations.map(row => ({id: `location-${row.id}`, date: row.created_at,
          label: `${row.movement_type === 'transfer' ? 'Transferência' : row.to_location_id ? 'Entrada no ponto' : 'Saída do ponto'} · ${row.quantity}${row.reason ? ` · ${row.reason}` : ''}`})),
        ...orderEvents.map(row => ({id: `order-${row.id}`, date: row.created_at,
          label: `${eventLabels[row.event_type] || row.event_type} · ${row.quantity}`})),
      ];
      setHistory(movementRows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30));
      setHistoryStatus(movementRows.length ? '' : 'Sem movimentações registradas.');
    }).catch(() => {if (live) setHistoryStatus('Não foi possível carregar as movimentações.');});
    return () => {live = false;};
  }, [dataMode, productId, revision, storeId]);

  if (!product) return null;
  const physical = product.stockQuantity ?? 0;
  const reserved = product.stockReservedQuantity ?? 0;
  const available = Math.max(0, physical - reserved);
  const sales = orders.flatMap(order => {
    const items = (order.items ?? []).filter(item => item.productId === productId);
    return items.length ? [{order, quantity: items.reduce((sum, item) => sum + item.quantity, 0)}] : [];
  }).slice(0, 15);

  const adjust = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending.current) return;
    const units = Number(quantity);
    if (!Number.isSafeInteger(units) || units < 1 || !reason.trim() || (mode === 'remove' && units > available)) {
      setError('Informe a quantidade e o motivo. Para saídas, use até o saldo disponível.');
      return;
    }
    const intent = JSON.stringify([mode, units, reason.trim()]);
    if (operation.current?.intent !== intent) operation.current = {intent, key: createId()};
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await updateProductStock(productId, {mode, quantity: units, reason: reason.trim(), idempotencyKey: operation.current.key});
      operation.current = undefined;
      setQuantity('');
      setReason('');
      setRevision(current => current + 1);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Não foi possível ajustar o estoque.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return <PrintingDialog title={'Detalhes · ' + product.name} busy={busy} close={close}>
    <div className="p3-product-detail-heading">
      <ImageWithFallback src={product.imageUrl} fallbackSrc="/assets/placeholder-catalog.svg" alt={product.name}/>
      <div><strong>{currency.format(product.promotionalPrice ?? product.price)}</strong><p>{product.active ? 'Publicado' : 'Oculto'} · {categories.find(category=>category.id===product.categoryId)?.name || 'Sem categoria'}</p>
        {product.internalCode && <p>Código: {product.internalCode}</p>}
        <p>{FULFILLMENT_MODE_OPTIONS.find(mode=>mode.id===resolveFulfillmentMode(product))?.label}{product.madeToOrder ? ' · Prazo: ' + (product.productionDays || 2) + ' dia(s)' : ''}</p>
        {product.description && <p>{product.description}</p>}
      </div>
    </div>
    {!embedded && <Link className="secondary-button" to={'/admin/produtos/' + product.id}>Editar produto</Link>}
    <section className="p3-product-calculation" aria-label="Dados de impressão e custos">
      <h3>Impressão e custos</h3>
      {calculation.loading ? <p role="status">Carregando cálculo salvo…</p> : calculation.error ? <p role="alert">{calculation.error} <button type="button" className="secondary-button" onClick={calculation.reload}>Tentar novamente</button></p> : calculation.saved ? <>
        <CalculationSummary data={calculation.saved.calculation} revision={calculation.saved.revision}/>
        {!calculation.saved.revision && <p>Referência do modelo importado, por peça.</p>}
        <SmoothCollapse variant="bare" title="Todos os parâmetros do cálculo"><CalculationParameters data={calculation.saved.calculation}/></SmoothCollapse>
      </> : <p>Nenhum cálculo registrado para esta peça.</p>}
    </section>
    {product.trackStock ? <section>
      <h3>Estoque</h3>
      <p>{physical} no estoque físico · {reserved} reservadas · {available} disponíveis</p>
      <form onSubmit={event => void adjust(event)}>
        <div className="p3-form-grid">
          <label>Movimentação<select value={mode} onChange={event => setMode(event.target.value === 'remove' ? 'remove' : 'add')}><option value="add">Entrada</option><option value="remove">Saída</option></select></label>
          <label>Quantidade<input type="number" min={1} step={1} required value={quantity} onChange={event => setQuantity(event.target.value)}/></label>
          <label>Motivo<input required maxLength={240} value={reason} onChange={event => setReason(event.target.value)}/></label>
        </div>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary-button" disabled={busy}>Lançar estoque</button>
        <Link className="secondary-button" to="/admin/estoque?avancado=1&visao=produtos">Estoque por ponto</Link>
      </form>
    </section> : <p>Esta peça está sem controle de estoque físico.</p>}
    <section>
      <h3>Vendas recentes</h3>
      {sales.length ? <ul>{sales.map(({order, quantity: count}) => <li key={order.id}>#{order.orderNumber} · {count} un. · {orderStageLabels[order.status]}</li>)}</ul>
        : <p>Sem vendas desta peça nos pedidos carregados.</p>}
    </section>
    <section>
      <h3>Entradas, saídas e reservas</h3>
      {historyStatus && <p role="status">{historyStatus}</p>}
      {history.length > 0 && <ul>{history.map(row => <li key={row.id}>{new Date(row.date).toLocaleString('pt-BR')} · {row.label}</li>)}</ul>}
    </section>
  </PrintingDialog>;
}

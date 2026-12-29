import { useState } from 'react';
import { addDays } from '../../workbench/pilotOperations';
import '../../workbench/pilot-operations.css';
import { restFetch } from '../../lib/supabaseRest';
import type { Order } from '../../types';
import { createId } from '../../utils/id';
import { formatDateTimeBR } from '../../utils/format';
import { formatOrderNumber } from '../../utils/orderConfirmation';
import { SmoothCollapse } from '../ui/MotionPrimitives';

type Props = {
  storeId: string;
  timezone: string;
  now: Date;
  orders: Order[];
  canWrite: boolean;
  onOpenOrder: (id: string) => void;
  onComplete: (id: string) => Promise<boolean>;
  onRefresh: () => Promise<unknown>;
};

export default function FloristDispatch({ storeId, timezone, now, orders, canWrite, onOpenOrder, onComplete, onRefresh }: Props) {
  const [attempt, setAttempt] = useState<{ orderId: string; id: string; reason: string }>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState('');
  const [horizon, setHorizon] = useState('today');
  const [region, setRegion] = useState('');
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, dateStyle: 'short' });
  const hour = new Intl.DateTimeFormat('pt-BR', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const today = day.format(now);
  const until = horizon === 'week' ? addDays(today, 6) : today;
  const regionOf = (order: Order) => order.deliveryNeighborhood || order.deliveryZoneName || order.deliveryCity || 'Região não informada';
  const groups = new Map<string, Order[]>();
  const regions = new Set<string>();
  const future = new Set<string>();

  for (const order of orders) {
    if (order.storeId !== storeId || order.deliveryType !== 'delivery' ||
        ['delivered', 'picked_up', 'cancelled'].includes(order.status)) continue;
    const scheduled = order.scheduledFor ? new Date(order.scheduledFor) : undefined;
    const sourceDate = scheduled ?? new Date(order.createdAt);
    if (!order.desiredDate && !Number.isFinite(sourceDate.getTime())) continue;
    const date = order.desiredDate || day.format(sourceDate);
    if (date > until) continue;
    if (date > today) future.add(order.id);
    const deliveryRegion = regionOf(order);
    regions.add(deliveryRegion);
    if (region && deliveryRegion !== region) continue;
    const range = order.desiredPeriod || (scheduled && Number.isFinite(scheduled.getTime()) ? hour.format(scheduled) : 'Sem faixa definida');
    const label = `${date} · ${range} · ${deliveryRegion}`;
    const group = groups.get(label) ?? [];
    group.push(order);
    groups.set(label, group);
  }

  const saveAttempt = async () => {
    if (!attempt || busy) return;
    setBusy(attempt.orderId);
    setError('');
    try {
      await restFetch('rpc/food_florist_delivery_attempt_v1', {
        method: 'POST',
        body: { p_store: storeId, p_order: attempt.orderId, p_attempt: attempt.id, p_reason: attempt.reason },
      });
      await onRefresh();
      setAttempt(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível registrar a tentativa.');
    } finally {
      setBusy(undefined);
    }
  };

  return <section className="admin-card ops-stack" aria-labelledby="florist-dispatch">
    <h2 id="florist-dispatch">Saídas do dia</h2>
    <div className="pilot-controls">
      <label>Período<select value={horizon} onChange={event=>{setHorizon(event.target.value);setRegion('');}}><option value="today">Hoje e atrasos</option><option value="week">Próximos 7 dias e atrasos</option></select></label>
      <label>Região<select value={region} onChange={event=>setRegion(event.target.value)}><option value="">Todas</option>{[...regions].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    </div>
    {groups.size === 0 && <p>{horizon === 'today' && !region ? 'Nenhuma entrega pendente para hoje.' : 'Nenhuma entrega neste filtro.'}</p>}
    {error && <p role="alert">{error}</p>}
    {[...groups].sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true })).map(([range, group]) => <section key={range} className="ops-stack">
      <h3>{range.replace(/^(\d{4})-(\d{2})-(\d{2})/, '$3/$2/$1')}</h3>
      {group.map((order) => <SmoothCollapse key={order.id} className="admin-card" variant="bare" title={`#${formatOrderNumber(order.orderNumber)} · ${order.recipientName || order.customerName}${order.floristDeliveryAttempts?.length ? ' · Reentrega pendente' : ''}`}>
        <dl>
          <dt>Comprador</dt><dd>{order.customerName}</dd>
          <dt>Destinatário</dt><dd>{order.recipientName || order.customerName}{order.recipientPhone && ` · ${order.recipientPhone}`}</dd>
          <dt>Endereço</dt><dd>{order.deliveryAddress || 'Confira nos detalhes do pedido'} · {regionOf(order)}</dd>
          <dt>Arranjos</dt><dd>{order.items?.map((item) => `${item.quantity} × ${item.productName}${item.variantName ? ` (${item.variantName})` : ''}`).join(' · ') || 'Confira os itens no pedido'}</dd>
          {order.notes && <><dt>Personalização / observação</dt><dd>{order.notes}</dd></>}
          <dt>Cartão</dt><dd>{order.cardMessage || 'Sem mensagem'}{order.anonymousSender ? ' · Sem identificar o remetente' : order.cardSignature ? ` · Assinatura: ${order.cardSignature}` : ''}</dd>
        </dl>
        {Boolean(order.floristDeliveryAttempts?.length) && <ul aria-label="Tentativas de entrega">
          {order.floristDeliveryAttempts?.map((entry) => <li key={entry.id}>{formatDateTimeBR(entry.at)} · {entry.reason}</li>)}
        </ul>}
        <div className="ops-toolbar">
          <button type="button" className="secondary-button compact-button" onClick={() => onOpenOrder(order.id)}>Ver pedido</button>
          {canWrite && !future.has(order.id) && <>
            <button type="button" className="secondary-button compact-button" disabled={Boolean(busy)} onClick={() => {
              setError('');
              setAttempt({ id: createId(), orderId: order.id, reason: '' });
            }}>Registrar tentativa</button>
            <button type="button" className="primary-button compact-button" disabled={Boolean(busy)} onClick={async () => {
              if (!window.confirm('Confirma que o arranjo foi entregue ao destinatário?')) return;
              setBusy(order.id);
              try { await onComplete(order.id); } finally { setBusy(undefined); }
            }}>Confirmar entrega</button>
          </>}
        </div>
        {!future.has(order.id) && attempt?.orderId === order.id && <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void saveAttempt(); }}>
          <label className="full">Motivo da tentativa<textarea required maxLength={300} value={attempt.reason} onChange={(event) => setAttempt({ ...attempt, reason: event.target.value })} /></label>
          <div className="ops-toolbar">
            <button type="submit" className="primary-button compact-button" disabled={Boolean(busy)}>Salvar tentativa</button>
            <button type="button" className="secondary-button compact-button" disabled={Boolean(busy)} onClick={() => setAttempt(undefined)}>Cancelar</button>
          </div>
        </form>}
      </SmoothCollapse>)}
    </section>)}
  </section>;
}

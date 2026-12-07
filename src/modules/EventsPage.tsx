import {moduleStateLabel,urgencyLabel,moduleOrderNextStep} from './presentation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { TurnstileWidget } from '../components/ui/TurnstileWidget';
import { appConfig } from '../lib/config';
import { buildPixPayloadWithAmount } from '../utils/pix';
import { modulesApi } from './api';
import { moduleMoney } from './calculator';
import { offerKindLabels } from './types';
import type { CustomerOrder, PublicCatalog, PublicRentalAvailability } from './types';
import './modules.css';

const makeToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x => x.toString(16).padStart(2,'0')).join('');
const isoDay = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

export default function EventsPage({ storeIdProp }: { storeIdProp?: string } = {}) {
  const { sellerId: paramSellerId, eventOrderId } = useParams();
  const sellerId = storeIdProp || paramSellerId;
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<PublicCatalog>();
  const [choice, setChoice] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [order, setOrder] = useState<CustomerOrder>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [captcha, setCaptcha] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);
  const [qr, setQr] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', starts: '', ends: '' });
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'trampoline' | 'ballpit' | 'combos'>('all');
  const [calendarOfferId, setCalendarOfferId] = useState('');
  const [availability, setAvailability] = useState<PublicRentalAvailability[]>([]);
  const [loadingAvail, setLoadingAvail] = useState(false);
  const pending = useRef<{ request: string; token: string } | null>(null);
  const capability = new URLSearchParams(window.location.hash.slice(1)).get('key') || '';
  useEffect(() => {
    let active = true; setError(''); setLoading(true); setOrder(undefined); setCatalog(undefined);
    if (sellerId) { pending.current = null; setChoice(''); setQuantity(1); }
    const promise = eventOrderId ? modulesApi.customer('get', { order_id: eventOrderId, token: capability }).then(value => { if (active) setOrder(value); })
      : sellerId ? modulesApi.catalog(sellerId).then(value => { if (active) {setCatalog(value);const requested=new URLSearchParams(window.location.search).get('offer');if(requested&&value.offers.some(o=>o.id===requested))setChoice(`offer:${requested}`);} }) : Promise.reject(new Error('Loja não informada.'));
    void promise.catch(e => { if (active) setError((e as Error).message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [sellerId, eventOrderId, capability]);
  const refresh = async () => {
    if (!eventOrderId) return;
    setBusy(true); setError('');
    try { setOrder(await modulesApi.customer('get', { order_id: eventOrderId, token: capability })); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const onlyChoice = catalog && catalog.offers.length + catalog.combos.length === 1
    ? catalog.offers.length ? `offer:${catalog.offers[0].id}` : `combo:${catalog.combos[0].id}` : '';
  const effectiveChoice = choice || onlyChoice;
  const selectedOffer = catalog?.offers.find(o => effectiveChoice === `offer:${o.id}`);
  const selectedCombo = catalog?.combos.find(c => effectiveChoice === `combo:${c.id}`);
  const lead = selectedOffer?.lead_hours ?? Math.max(0,...(selectedCombo?.items.map(i => i.lead_hours) || []));
  const scheduleUrgent = !!form.starts && new Date(form.starts).getTime() < Date.now() + lead * 3600000;
  const pix = useMemo(() => {
    if (order?.rentals?.some(r=>r.status==='requested'||(r.deposit_cents||0)>0)) return { code: '', error: '' };
    if (!order?.pix || order.status !== 'payment_pending' || order.charged_cents !== order.total_cents || new Date(order.expires_at).getTime() <= Date.now()) return { code: '', error: '' };
    try { return { code: buildPixPayloadWithAmount({ ...order.pix, amount: order.charged_cents / 100, txid: `FWE${order.code}` }), error: '' }; }
    catch (e) { return { code: '', error: (e as Error).message }; }
  }, [order]);
  useEffect(() => { let active = true; setQr(''); if (pix.code) void QRCode.toDataURL(pix.code, { width: 240, margin: 2 }).then(url => { if (active) setQr(url); }).catch(() => {}); return () => { active = false; }; }, [pix.code]);
  useEffect(() => {
    if (!order || !['draft','payment_pending'].includes(order.status)) return;
    const delay = Math.max(0,new Date(order.expires_at).getTime() - Date.now()) + 100;
    if (delay > 2147483647) return;
    const timeout = window.setTimeout(() => { setQr(''); void refresh(); },delay);
    return () => window.clearTimeout(timeout);
  }, [order?.id, order?.status, order?.expires_at]);
  const create = async () => {
    if (!sellerId) return;
    setBusy(true); setError('');
    try {
      if (!pending.current) pending.current = { request: crypto.randomUUID(), token: makeToken() };
      const result = await modulesApi.customer('create', { seller_store_id: sellerId, request_id: pending.current.request, token: pending.current.token,
        customer_name: form.name, customer_phone: form.phone, scheduled_for: new Date(form.starts).toISOString(), ends_at: new Date(form.ends).toISOString(),
        version_id: selectedCombo?.id, items: selectedOffer ? [{ offer_id: selectedOffer.id, quantity }] : undefined,
      }, captcha);
      navigate(`/modulos/eventos/pedido/${result.id}#key=${pending.current.token}`);
    } catch (e) { setError((e as Error).message); setCaptcha(''); setCaptchaReset(x => x + 1); } finally { setBusy(false); }
  };
  const mutate = async (action: 'remove' | 'freeze', itemId?: string) => {
    if (!order) return;
    setBusy(true); setError('');
    try { setOrder(await modulesApi.customer(action, { order_id: order.id, token: capability, item_id: itemId, expected_cents: order.total_cents })); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const checkAvailability = async (offerId: string) => {
    if (!sellerId) return;
    setCalendarOfferId(offerId);
    setChoice(`offer:${offerId}`);
    setQuantity(1);
    setLoadingAvail(true);
    try {
      const data = await modulesApi.rentalPublicAvailability(sellerId, [offerId], isoDay(0), isoDay(13));
      setAvailability(data);
    } catch (e) { setError((e as Error).message); } finally { setLoadingAvail(false); }
  };
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const filteredOffers = (catalog?.offers || []).filter(o => {
    if (categoryFilter === 'combos') return false;
    if (categoryFilter === 'trampoline' && !/pula/i.test(o.name)) return false;
    if (categoryFilter === 'ballpit' && !/bolinha/i.test(o.name)) return false;
    return !term || o.name.toLocaleLowerCase('pt-BR').includes(term);
  });
  const filteredCombos = (catalog?.combos || []).filter(c => {
    if (categoryFilter === 'trampoline' || categoryFilter === 'ballpit') return false;
    return !term || c.name.toLocaleLowerCase('pt-BR').includes(term);
  });
  const activeAvail = availability.find(a => a.offer_id === calendarOfferId);
  return <main className="food-modules module-public theme-rentals">
    <div className="rental-topbar">
      <div className="rental-brand">
        <strong>{catalog?.store?.name || 'Estação da Alegria'}</strong>
        <span className="rental-open-pill">● Aberto</span>
      </div>
    </div>
    <header className="rental-hero">
      <h1><span className="rental-emoji" aria-hidden="true">🎪</span> Diversão para todos <span className="rental-hero-pill">os momentos!</span> <span className="rental-emoji" aria-hidden="true">🎈</span></h1>
      <p>Aluguel de brinquedos para sua festa ficar ainda mais especial! Consulte a data livre e finalize pelo sistema.</p>
    </header>
    {error && <p role="alert" className="module-message module-error">{error}</p>}{loading && <p role="status">Carregando...</p>}
    {catalog && <>
      {catalog.rental_requires_deposit&&<p className="module-message">Aluguel: ao finalizar, a data fica reservada aguardando a confirmação do pagamento pelo lojista.</p>}
      <div className="rental-search-wrap">
        <input className="rental-search" type="search" placeholder="Encontre o brinquedo ideal para sua festa..." value={search} onChange={e => setSearch(e.target.value)} />
        <div className="rental-chips">
          {([['all','✨ Todos'],['trampoline','🏰 Pula-pula'],['ballpit','🔵 Piscina de Bolinhas'],['combos','⭐ Combos e Brinquedos']] as const).map(([id,label]) => (
            <button key={id} type="button" className={`rental-chip ${categoryFilter===id?'is-active':''}`} onClick={() => setCategoryFilter(id)}>{label}</button>
          ))}
        </div>
      </div>
      {!catalog.offers.length && !catalog.combos.length ? <p>Esta loja ainda não disponibilizou ofertas para eventos.</p> : <form onSubmit={e => { e.preventDefault(); void create(); }}>
        <div className="rental-grid">
          {filteredOffers.map(o => <article className={`rental-product-card ${effectiveChoice === `offer:${o.id}` ? 'is-selected' : ''}`} key={o.id}>
            <div className="rental-card-badge">{offerKindLabels[o.kind]}</div>
            <h3>{o.name}</h3>
            <p className="rental-card-price">{moduleMoney(o.price_cents)}</p>
            <p className="rental-card-sub">{o.kind === 'rental' ? 'Consulte os dias livres no calendário' : o.ready_now ? 'Pronta entrega' : `Prazo mínimo: ${o.lead_hours} h`}</p>
            {o.kind === 'rental'
              ? <button type="button" className="button button-primary rental-card-cta" onClick={() => void checkAvailability(o.id)}>Consultar disponibilidade &gt;</button>
              : <button type="button" className="button button-primary rental-card-cta" onClick={() => { setChoice(`offer:${o.id}`); setQuantity(1); }}>Selecionar &gt;</button>}
          </article>)}
          {filteredCombos.map(c => <article className={`rental-product-card ${effectiveChoice === `combo:${c.id}` ? 'is-selected' : ''}`} key={c.id}>
            <div className="rental-card-badge">Combo</div>
            <h3>{c.name}</h3>
            <p className="rental-card-price">{moduleMoney(c.items.reduce((sum,i) => sum + Math.round(i.price_cents * i.quantity * (10000 - i.discount_bps) / 10000),0))}</p>
            <p className="rental-card-sub">{c.items.map(i => `${i.quantity} × ${i.name}`).join(' + ')}</p>
            <button type="button" className="button button-primary rental-card-cta" onClick={() => setChoice(`combo:${c.id}`)}>Selecionar combo &gt;</button>
          </article>)}
        </div>
        {!filteredOffers.length && !filteredCombos.length && <p>Nenhum item encontrado para o filtro atual.</p>}
        <div className="rental-trust-banner">
          <strong>Faça sua festa inesquecível!</strong>
          <span>Brinquedos seguros, atendimento ágil e agendamento direto no sistema.</span>
        </div>
        {calendarOfferId && <section className="module-card" aria-label="Calendário de disponibilidade">
          <h3>Disponibilidade nos próximos 14 dias {activeAvail ? `· ${activeAvail.name}` : ''}</h3>
          {loadingAvail ? <p role="status">Consultando datas...</p> : activeAvail ? <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(115px,1fr))',gap:'0.4rem'}}>
            {activeAvail.days.map(d => <button key={d.day} type="button" disabled={d.free <= 0} className={`button ${form.starts.startsWith(d.day) ? 'button-primary' : ''}`} onClick={() => setForm({ ...form, starts: `${d.day}T08:00`, ends: `${d.day}T20:00` })}>
              <strong>{new Date(`${d.day}T12:00:00`).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})}</strong><br />
              <span>{d.free > 0 ? `${d.free} livre(s)` : 'Indisponível'}</span>
            </button>)}
          </div> : null}
        </section>}
        <section className="module-card"><h2>Dados e agendamento</h2><div className="module-grid">
          <label>Seu nome<input required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
          <label>WhatsApp<input required type="tel" minLength={10} maxLength={30} autoComplete="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label>
          <label>Data e horário de início<input required type="datetime-local" value={form.starts} onChange={e => setForm({ ...form, starts: e.target.value })} /></label>
          <label>Data e horário de término<input required type="datetime-local" min={form.starts || undefined} value={form.ends} onChange={e => setForm({ ...form, ends: e.target.value })} /></label>
          {selectedOffer && selectedOffer.kind !== 'rental' && selectedOffer.max_quantity > 1 && <label>Quantidade (máximo {selectedOffer.max_quantity})<input required type="number" min="1" max={selectedOffer.max_quantity} value={quantity} onChange={e => setQuantity(Number(e.target.value))} /></label>}
        </div>
        {scheduleUrgent && <p role="status" className="module-message">Prazo mínimo de {lead} horas não atendido. A solicitação dependerá do aceite de urgência de cada fornecedor e poderá ter acréscimo. Você verá o valor antes de pagar.</p>}
        <TurnstileWidget siteKey={appConfig.turnstileSiteKey} onToken={setCaptcha} resetSignal={captchaReset} action="modules" />
        {!appConfig.turnstileSiteKey && <p>Verificação de segurança indisponível. Entre em contato com a loja.</p>}
        <button className="button button-primary" disabled={busy || !effectiveChoice || !captcha}>{busy ? 'Preparando...' : 'Revisar pedido e valores'}</button>
        </section>
      </form>}
    </>}
    {order && <section className="module-card"><h2>Pedido FW-E{order.code}</h2><p>Situação: {moduleStateLabel(order.status)} · Reserva válida até {new Date(order.expires_at).toLocaleString('pt-BR')}</p>
      <p>Guarde o endereço desta página para acompanhar o pedido. Ele contém sua chave privada de acesso.</p>
      {order.items.map(i => <article className="module-row" key={i.id}><div><strong>{i.quantity} × {i.name}</strong><p>{moduleMoney(i.total_cents)} · {moduleStateLabel(i.status)}</p>{i.urgent && <p>Urgência: {urgencyLabel(i.urgency)} · Acréscimo: {i.urgency_bps / 100}%</p>}</div>{order.status === 'draft' && !order.store_only && i.status === 'active' && <button className="button" disabled={busy} onClick={() => void mutate('remove',i.id)}>Remover item</button>}</article>)}
      {order.rentals&&order.rentals.length>0&&<section><h3>Equipamentos e garantia da data</h3>{order.rentals.map((r,index)=><p key={index}><strong>{r.name}</strong> · {r.returned?'Devolução registrada':r.checked_out?'Equipamento em uso':r.status==='requested'?'Solicitação sem garantia da data':r.status==='reserved'?'Reserva confirmada':r.status==='cancelled'?'Reserva cancelada':r.status}</p>)}</section>}
      <p className="module-next-step" role="status">{moduleOrderNextStep(order.status)}</p><h3>Total vigente: {moduleMoney(order.total_cents)}</h3>{order.paid_cents > 0 && <p>Pagamento registrado: {moduleMoney(order.paid_cents)}</p>}
      {order.refund_due_cents > 0 && <p>Reembolso a conferir com a loja: {moduleMoney(order.refund_due_cents)}</p>}
      <div className="module-actions"><button className="button" disabled={busy} onClick={() => void refresh()}>Atualizar situação</button>{order.status === 'draft' && order.total_cents > 0 && <button className="button button-primary" disabled={busy} onClick={() => void mutate('freeze')}>Concluir revisão e gerar Pix</button>}</div>
      {order.status === 'draft' && <p>Confira os itens antes de concluir a revisão. Depois de gerar o Pix, alterações dependem da loja.</p>}
      {order.rentals?.some(r=>r.status==='requested'||(r.deposit_cents||0)>0)&&<p className="module-message">Confirme com a loja o sinal e o saldo restante antes de pagar. A solicitação só garante a data após a confirmação da reserva pela loja.</p>}
      {pix.error && <p role="alert">{pix.error}</p>}
      {pix.code && <div className="module-card"><h3>Pix para {order.pix?.receiver}</h3><p>Valor único: {moduleMoney(order.charged_cents)}. A loja conferirá o crédito manualmente.</p>{qr && <img className="module-pix" src={qr} alt={`QR Code Pix de ${moduleMoney(order.charged_cents)}`} />}
        <label>Pix Copia e Cola<textarea readOnly value={pix.code} /></label><button className="button button-primary" onClick={() => void navigator.clipboard.writeText(pix.code).then(() => setCopyStatus('Pix copiado.')).catch(() => setCopyStatus('Selecione e copie o código acima.'))}>Copiar Pix</button><p role="status">{copyStatus}</p></div>}
      {order.status === 'payment_pending' && order.charged_cents !== order.total_cents && <div><p role="alert">O pedido foi alterado após a cobrança. Não pague o Pix anterior. Se já pagou, informe a loja para conferir o crédito antes de qualquer novo pagamento.</p><button className="button" disabled={busy || order.total_cents <= 0} onClick={() => void mutate('freeze')}>Conferi os itens; gerar cobrança atualizada</button></div>}
      <Link to={`/modulos/eventos/${order.seller_store_id}`}>Ver catálogo de eventos</Link>
    </section>}
  </main>;
}

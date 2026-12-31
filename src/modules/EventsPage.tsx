import { moduleStateLabel, urgencyLabel, moduleOrderNextStep } from './presentation';
import { AnimatedReveal } from '../components/ui/MotionPrimitives';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import ReceiptDestination from '../components/ReceiptDestination';
import { ImageWithFallback } from '../components/ui/ImageWithFallback';
import { TurnstileWidget } from '../components/ui/TurnstileWidget';
import { appConfig } from '../lib/config';
import { buildPixPayloadWithAmount } from '../utils/pix';
import { modulesApi } from './api';
import { moduleMoney } from './calculator';
import { offerKindLabels } from './types';
import type { CustomerOrder, PublicCatalog, PublicRentalAvailability } from './types';
import './modules.css';
import {mergeRentalDays,rentalRequirements,type RentalRequirement} from './rentalAvailability';

const makeToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x => x.toString(16).padStart(2,'0')).join('');
const localIsoDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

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
  const [calendarLabel, setCalendarLabel] = useState('');
  const [calendarDays, setCalendarDays] = useState<{ day: string; free: number }[]>([]);
  const [selectedDay, setSelectedDay] = useState('');
  const [slotMode, setSlotMode] = useState<'full' | 'morning' | 'afternoon'>('full');
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [manualPeriod,setManualPeriod]=useState(false);
  const availabilityRequest = useRef(0);
  const calendarRef = useRef<HTMLElement>(null);
  const bookingRef = useRef<HTMLElement>(null);
  const pending = useRef<{ request: string; token: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const capability = new URLSearchParams(window.location.hash.slice(1)).get('key') || '';
  useEffect(() => {
    let active = true; availabilityRequest.current++; setCalendarDays([]); setCalendarLabel(''); setSelectedDay(''); setLoadingAvail(false); setManualPeriod(false); setError(''); setLoading(true); setOrder(undefined); setCatalog(undefined);
    if (sellerId) { pending.current = null; setChoice(''); setQuantity(1); }
    if (eventOrderId && !capability) {
      setError('Abra o link completo recebido ao criar o pedido para consultar a reserva.');
      setLoading(false);
      return;
    }
    const promise = eventOrderId ? modulesApi.customer('get', { order_id: eventOrderId, token: capability }).then(value => { if (active) setOrder(value); })
      : sellerId ? modulesApi.catalog(sellerId).then(value => { if (active) {setCatalog(value);const requested=new URLSearchParams(window.location.search).get('offer');if(requested&&value.offers.some(o=>o.id===requested))setChoice(`offer:${requested}`);} }) : Promise.reject(new Error('Loja não informada.'));
    void promise.catch(e => { if (active) setError((e as Error).message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; availabilityRequest.current++; };
  }, [sellerId, eventOrderId, capability, retry]);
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
  const applySlot = (day: string, mode: 'full' | 'morning' | 'afternoon') => {
    setSlotMode(mode);
    setSelectedDay(day);
    const [startH, endH] = mode === 'morning' ? ['08:00', '13:00'] : mode === 'afternoon' ? ['14:00', '20:00'] : ['08:00', '20:00'];
    let starts = `${day}T${startH}`;
    if (new Date(starts).getTime() <= Date.now() + 5 * 60000 && day === localIsoDay(0)) {
      const soon = new Date(Date.now() + 15 * 60000);
      const pad = (n: number) => String(n).padStart(2, '0');
      const minStr = `${pad(soon.getHours())}:${pad(soon.getMinutes())}`;
      if (minStr < endH) starts = `${day}T${minStr}`;
    }
    setForm(f => ({ ...f, starts, ends: `${day}T${endH}` }));
  };
  const scrollToBooking = () => {
    window.setTimeout(() => {
      bookingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      bookingRef.current?.querySelector<HTMLInputElement>('input')?.focus();
    }, 60);
  };
  const loadDaysForOffers = async (requirements: RentalRequirement[], label: string, nextChoice: string) => {
    if (!sellerId) return;
    const request = ++availabilityRequest.current;
    setCalendarDays([]);
    setManualPeriod(false);
    setChoice(nextChoice);
    setQuantity(1);
    setCalendarLabel(label);
    setSelectedDay('');
    setForm(f => ({ ...f, starts: '', ends: '' }));
    setError('');
    window.setTimeout(() => calendarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
    if (!requirements.length) {
      setLoadingAvail(false);
      setCalendarDays([]);
      return;
    }
    setLoadingAvail(true);
    try {
      const data: PublicRentalAvailability[] = await modulesApi.rentalPublicAvailability(sellerId, requirements.map(r=>r.offerId), localIsoDay(0), localIsoDay(13));
      if(availabilityRequest.current===request)setCalendarDays(mergeRentalDays(data,requirements));
    } catch (e) { if(availabilityRequest.current===request)setError((e as Error).message); } finally { if(availabilityRequest.current===request)setLoadingAvail(false); }
  };
  const checkAvailability = async (offerId: string, name: string) => {
    await loadDaysForOffers([{offerId,quantity:1}], name, `offer:${offerId}`);
  };
  const checkComboAvailability = async (combo: NonNullable<PublicCatalog['combos']>[number]) => {
    await loadDaysForOffers(rentalRequirements(combo.items), combo.name, `combo:${combo.id}`);
  };
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const filteredOffers = (catalog?.offers || []).filter(o => {
    const catSource = `${o.category_name || ''} ${o.name}`;
    if (categoryFilter === 'trampoline' && !/pula/i.test(catSource)) return false;
    if (categoryFilter === 'ballpit' && !/bolinha/i.test(catSource)) return false;
    if (categoryFilter === 'combos' && !/combo/i.test(catSource)) return false;
    return !term || `${o.name} ${o.description || ''} ${o.category_name || ''}`.toLocaleLowerCase('pt-BR').includes(term);
  });
  const filteredCombos = (catalog?.combos || []).filter(c => {
    if (categoryFilter === 'trampoline' || categoryFilter === 'ballpit') return false;
    return !term || `${c.name} ${c.items.map(i => i.name).join(' ')}`.toLocaleLowerCase('pt-BR').includes(term);
  });
  const holdMode = Boolean(order?.rental_hold_until_decision || (order?.expires_at && new Date(order.expires_at).getUTCFullYear() >= 2099));
  const holdActiveInCatalog = Boolean(catalog?.rental_hold_until_decision || catalog?.rental_requires_deposit);
  const whatsappMessage = order ? `Olá! Fiz o agendamento #FW-E${order.code} no valor de ${moduleMoney(order.total_cents)} pelo sistema e gostaria de confirmar o pagamento.` : '';
  if (eventOrderId && !order) return <div className="food-modules module-public theme-rentals">
    <section className="module-card">
      <h1>Consultar reserva</h1>
      {loading ? <p role="status">Consultando pedido…</p> : <>
        <p role="alert">{error}</p>
        {capability && <button type="button" className="button" onClick={() => setRetry(n => n + 1)}>Consultar novamente</button>}
      </>}
    </section>
  </div>;

  return <main className="food-modules module-public theme-rentals">
    <div className="rental-topbar">
      <div className="rental-brand">
        {catalog?.store?.logo_url && <img className="rental-store-logo" src={catalog.store.logo_url} alt={catalog.store.name} />}
        <div>
          <strong>{catalog?.store?.name || 'Estação da Alegria'}</strong>
          {catalog?.store?.city && <small className="rental-store-city"> · {catalog.store.city}</small>}
        </div>
        <span className="rental-open-pill">● Aberto</span>
      </div>
    </div>
    {!order && <header className="rental-hero">
      <h1><span className="rental-emoji" aria-hidden="true">🎪</span> Diversão para todos <span className="rental-hero-pill">os momentos!</span> <span className="rental-emoji" aria-hidden="true">🎈</span></h1>
      <p>Aluguel de brinquedos para sua festa ficar ainda mais especial! Consulte o dia disponível e finalize seu agendamento direto pelo sistema.</p>
    </header>}
    {error && <p role="alert" className="module-message module-error">{error}</p>}{loading && <p role="status">Carregando...</p>}
    {catalog && <>
      {holdActiveInCatalog && <p className="module-message">Aluguel: ao finalizar o agendamento, a data fica bloqueada para outros clientes aguardando a confirmação do pagamento pelo lojista.</p>}
      {(catalog.offers.length > 0 || catalog.combos.length > 0) && <div className="rental-search-wrap">
        <input className="rental-search" type="search" aria-label="Buscar brinquedos e combos" placeholder="Buscar brinquedos e combos" value={search} onChange={e => setSearch(e.target.value)} />
        <div className="rental-chips">
          {([['all','✨ Todos'],['trampoline','🏰 Pula-pula'],['ballpit','🔵 Piscina de Bolinhas'],['combos','⭐ Combos e Brinquedos']] as const).map(([id,label]) => (
            <button key={id} type="button" aria-pressed={categoryFilter === id} className={`rental-chip ${categoryFilter===id?'is-active':''}`} onClick={() => setCategoryFilter(id)}>{label}</button>
          ))}
        </div>
      </div>}
      {!catalog.offers.length && !catalog.combos.length ? <p>Esta loja ainda não disponibilizou ofertas para eventos.</p> : (() => {
        const selectedCombo = effectiveChoice.startsWith('combo:')
          ? catalog.combos.find(c => `combo:${c.id}` === effectiveChoice)
          : undefined;
        const selectedName = selectedOffer?.name || selectedCombo?.name || calendarLabel;
        const selectedPriceCents = selectedOffer
          ? selectedOffer.price_cents * (selectedOffer.kind !== 'rental' ? quantity : 1)
          : selectedCombo
            ? selectedCombo.items.reduce((sum, i) => sum + Math.round(i.price_cents * i.quantity * (10000 - i.discount_bps) / 10000), 0)
            : 0;
        const activeDay = selectedDay || (form.starts ? form.starts.slice(0, 10) : '');
        const formattedDay = activeDay
          ? new Date(`${activeDay}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
          : '';
        const slotLabel = slotMode === 'morning' ? 'Manhã (08h–13h)' : slotMode === 'afternoon' ? 'Tarde/Noite (14h–20h)' : 'Dia inteiro (08h–20h)';
        const scheduleLabel = formattedDay ? `${formattedDay} · ${slotLabel}` : 'Informe data e horário abaixo';
        const showBookingCard = Boolean(
          effectiveChoice && (
            selectedDay ||
            manualPeriod ||
            form.starts ||
            (selectedOffer && selectedOffer.kind !== 'rental') ||
            (Boolean(calendarLabel) && !loadingAvail && calendarDays.length === 0)
          )
        );
        return <form onSubmit={e => { e.preventDefault(); void create(); }}>
        <div className="rental-grid">
          {filteredOffers.map(o => <article className={`rental-product-card ${effectiveChoice === `offer:${o.id}` ? 'is-selected' : ''}`} key={o.id}>
            {o.image_url && <div className="rental-card-media"><ImageWithFallback src={o.image_url} alt={o.name} /></div>}
            <div className="rental-card-badge">{o.category_name || offerKindLabels[o.kind]}</div>
            <h3>{o.name}</h3>
            <p className="rental-card-price">{moduleMoney(o.price_cents)}</p>
            <p className="rental-card-sub">{o.description || (o.kind === 'rental' ? 'Consulte os dias livres no calendário' : o.ready_now ? 'Pronta entrega' : `Prazo mínimo: ${o.lead_hours} h`)}</p>
            {o.kind === 'rental'
              ? <button type="button" className="button button-primary rental-card-cta" onClick={() => void checkAvailability(o.id, o.name)}>Consultar disponibilidade &gt;</button>
              : <button type="button" className="button button-primary rental-card-cta" onClick={() => { setChoice(`offer:${o.id}`); setQuantity(1); setCalendarLabel(''); setSelectedDay(''); setForm(f => ({ ...f, starts: '', ends: '' })); scrollToBooking(); }}>Selecionar &gt;</button>}
          </article>)}
          {filteredCombos.map(c => <article className={`rental-product-card ${effectiveChoice === `combo:${c.id}` ? 'is-selected' : ''}`} key={c.id}>
            <div className="rental-card-badge">Combo</div>
            <h3>{c.name}</h3>
            <p className="rental-card-price">{moduleMoney(c.items.reduce((sum,i) => sum + Math.round(i.price_cents * i.quantity * (10000 - i.discount_bps) / 10000),0))}</p>
            <p className="rental-card-sub">{c.items.map(i => `${i.quantity} × ${i.name}`).join(' + ')}</p>
            <button type="button" className="button button-primary rental-card-cta" onClick={() => void checkComboAvailability(c)}>Consultar disponibilidade &gt;</button>
          </article>)}
        </div>
        {!filteredOffers.length && !filteredCombos.length && <div>
          <p role="status">Nenhum item encontrado para o filtro atual.</p>
          <button type="button" className="rental-chip" onClick={() => { setSearch(''); setCategoryFilter('all'); }}>Limpar filtros</button>
        </div>}
        <div className="rental-trust-banner">
          <strong>Faça sua festa inesquecível!</strong>
          <span>Brinquedos seguros, atendimento ágil e agendamento direto no sistema.</span>
        </div>
        {calendarLabel && <AnimatedReveal><section ref={calendarRef} className="module-card" aria-label="Calendário de disponibilidade">
          <h3>Disponibilidade nos próximos 14 dias · {calendarLabel}</h3>
          <p className="module-caption">Estimativa para o dia inteiro, incluindo montagem e retirada quando cadastradas. Se não houver unidade livre durante todo o dia, consulte horários específicos nos campos de agendamento. A confirmação depende da validação final.</p>
          {loadingAvail ? <p role="status">Consultando datas...</p> : calendarDays.length ? <>
            <div className="rental-calendar-grid">
              {calendarDays.map(d => <button key={d.day} type="button" disabled={d.free <= 0} className={`button ${selectedDay === d.day || form.starts.startsWith(d.day) ? 'button-primary' : ''}`} onClick={() => { applySlot(d.day, slotMode); scrollToBooking(); }}>
                <strong>{new Date(`${d.day}T12:00:00`).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})}</strong><br />
                <span>{d.free > 0 ? `${d.free} livre(s)` : 'Consulte horários'}</span>
              </button>)}
            </div>
            {(selectedDay || form.starts) && <div className="rental-slot-picker" role="group" aria-label="Período do aluguel">
              <span>Período desejado:</span>
              {([['full','Dia inteiro (08h–20h)'],['morning','Manhã (08h–13h)'],['afternoon','Tarde/Noite (14h–20h)']] as const).map(([mode, label]) => (
                <button key={mode} type="button" className={`rental-chip ${slotMode === mode ? 'is-active' : ''}`} onClick={() => applySlot(selectedDay || form.starts.slice(0, 10), mode)}>{label}</button>
              ))}
            </div>}
            <button type="button" className="button" onClick={()=>{setManualPeriod(true);scrollToBooking();}}>Informar outro período</button>
          </> : <p>Não foi possível confirmar a disponibilidade de todos os itens pelo calendário. Preencha a data e o horário para solicitar a validação do período.</p>}
        </section></AnimatedReveal>}
        {showBookingCard && <AnimatedReveal><section ref={bookingRef} className="module-card">
          <div className="rental-selection-banner">
            <div className="rental-selection-info">
              {selectedOffer?.image_url && <div className="rental-selection-thumb"><ImageWithFallback src={selectedOffer.image_url} alt={selectedName} /></div>}
              <div className="rental-selection-meta">
                <strong>{selectedName} · {moduleMoney(selectedPriceCents)}</strong>
                <span>{scheduleLabel}</span>
              </div>
            </div>
            <button type="button" className="button" onClick={() => {
              if (calendarRef.current) calendarRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
              else window.scrollTo({ top: 0, behavior: 'smooth' });
            }}>Trocar data ou brinquedo</button>
          </div>
          <h2>Dados e agendamento</h2><div className="module-grid">
          <label>Seu nome<input required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
          <label>WhatsApp<input required type="tel" minLength={10} maxLength={30} autoComplete="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label>
          <label>Data e horário de início<input required type="datetime-local" value={form.starts} onChange={e => setForm({ ...form, starts: e.target.value })} /></label>
          <label>Data e horário de término<input required type="datetime-local" min={form.starts || undefined} value={form.ends} onChange={e => setForm({ ...form, ends: e.target.value })} /></label>
          {selectedOffer && selectedOffer.kind !== 'rental' && selectedOffer.max_quantity > 1 && <label>Quantidade (máximo {selectedOffer.max_quantity})<input required type="number" min="1" max={selectedOffer.max_quantity} value={quantity} onChange={e => setQuantity(Number(e.target.value))} /></label>}
        </div>
        {scheduleUrgent && <p role="status" className="module-message">Prazo mínimo de {lead} horas não atendido. A solicitação dependerá do aceite de urgência de cada fornecedor e poderá ter acréscimo. Você verá o valor antes de pagar.</p>}
        <TurnstileWidget siteKey={appConfig.turnstileSiteKey} onToken={setCaptcha} resetSignal={captchaReset} action="modules" />
        {!appConfig.turnstileSiteKey && <p>Verificação de segurança indisponível. Entre em contato com a loja.</p>}
        <button className="button button-primary" disabled={busy || !effectiveChoice || !captcha}>{busy ? 'Preparando...' : 'Revisar agendamento e pagar'}</button>
        </section></AnimatedReveal>}
        {showBookingCard && !order && <div className="rental-mobile-dock" role="region" aria-label="Resumo da seleção">
          <div className="rental-mobile-dock-info">
            <strong>{selectedName}</strong>
            <span>{formattedDay ? `${formattedDay} · ` : ''}{moduleMoney(selectedPriceCents)}</span>
          </div>
          <button type="button" className="button button-primary" onClick={scrollToBooking}>Finalizar agendamento &gt;</button>
        </div>}
      </form>;
      })()}
    </>}
    {order && <AnimatedReveal><section className="module-card"><h2>Pedido FW-E{order.code}</h2>
      <p>Situação: {moduleStateLabel(order.status)} · {holdMode ? 'Data reservada aguardando confirmação do pagamento pelo lojista' : `Reserva válida até ${new Date(order.expires_at).toLocaleString('pt-BR')}`}</p>
      <p>Guarde o endereço desta página para acompanhar o agendamento. Ele contém sua chave privada de acesso.</p>
      {order.items.map(i => <article className="module-row" key={i.id}><div><strong>{i.quantity} × {i.name}</strong><p>{moduleMoney(i.total_cents)} · {moduleStateLabel(i.status)}</p>{i.urgent && <p>Urgência: {urgencyLabel(i.urgency)} · Acréscimo: {i.urgency_bps / 100}%</p>}</div>{order.status === 'draft' && !order.store_only && i.status === 'active' && <button className="button" disabled={busy} onClick={() => void mutate('remove',i.id)}>Remover item</button>}</article>)}
      {order.rentals&&order.rentals.length>0&&<section><h3>Equipamentos e reserva da data</h3>{order.rentals.map((r,index)=><p key={index}><strong>{r.name}</strong> · {new Date(r.starts_at).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})} até {new Date(r.ends_at).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})} · {r.returned?'Devolução registrada':r.checked_out?'Em uso / instalado':r.status==='requested'?(holdMode?'Data bloqueada — aguardando confirmação do lojista':'Solicitação sem garantia da data'):r.status==='reserved'?'Reserva confirmada pelo lojista':r.status==='cancelled'?'Reserva cancelada (data liberada)':r.status}</p>)}</section>}
      <p className="module-next-step" role="status">{moduleOrderNextStep(order.status)}</p><h3>Total vigente: {moduleMoney(order.total_cents)}</h3>{order.paid_cents > 0 && <p>Pagamento registrado: {moduleMoney(order.paid_cents)}</p>}
      {order.refund_due_cents > 0 && <p>Reembolso a conferir com a loja: {moduleMoney(order.refund_due_cents)}</p>}
      <div className="module-actions"><button className="button" disabled={busy} onClick={() => void refresh()}>Atualizar situação</button>{order.status === 'draft' && order.total_cents > 0 && <button className="button button-primary" disabled={busy} onClick={() => void mutate('freeze')}>Confirmar agendamento e ir para pagamento</button>}</div>
      {order.status === 'draft' && <p>Confira o brinquedo e a data antes de ir para o pagamento. {holdMode ? 'A data já está bloqueada aguardando sua confirmação.' : ''}</p>}
      {order.rentals?.some(r=>r.status==='requested')&&<p className="module-message">{holdMode ? 'A data selecionada já está bloqueada para você até a confirmação ou negação do pagamento pelo lojista.' : 'Confirme com a loja o sinal e o saldo restante antes de pagar.'}</p>}
      {pix.error && <p role="alert">{pix.error}</p>}
      {pix.code && <div className="module-card"><h3>Pix para {order.pix?.receiver}</h3><p>Valor: {moduleMoney(order.charged_cents)}. Após pagar, envie o comprovante para a loja confirmar e travar sua reserva.</p>{qr && <img className="module-pix" src={qr} alt={`QR Code Pix de ${moduleMoney(order.charged_cents)}`} />}
        <label>Pix Copia e Cola<textarea readOnly value={pix.code} /></label><button className="button button-primary" onClick={() => void navigator.clipboard.writeText(pix.code).then(() => setCopyStatus('Pix copiado.')).catch(() => setCopyStatus('Selecione e copie o código acima.'))}>Copiar Pix</button><p role="status">{copyStatus}</p></div>}
      {order.status === 'payment_pending' && !pix.code && !pix.error && <div className="module-card"><h3>Confirmação de pagamento pelo WhatsApp</h3><p>Como esta loja ainda não possui pagamento automático integrado, finalize a confirmação e envie o comprovante diretamente pelo WhatsApp abaixo. Sua data permanece bloqueada enquanto o lojista analisa.</p></div>}
      {order.status === 'payment_pending' && <ReceiptDestination storeId={order.seller_store_id} legacyPhone={order.store_whatsapp || ''} message={whatsappMessage} />}
      {order.status === 'payment_pending' && order.charged_cents !== order.total_cents && <div><p role="alert">O pedido foi alterado após a cobrança. Não pague o valor anterior. Se já pagou, informe a loja antes de qualquer novo pagamento.</p><button className="button" disabled={busy || order.total_cents <= 0} onClick={() => void mutate('freeze')}>Conferi os itens; gerar cobrança atualizada</button></div>}
      <Link to={`/modulos/eventos/${order.seller_store_id}`}>Ver catálogo de brinquedos</Link>
    </section></AnimatedReveal>}
  </main>;
}

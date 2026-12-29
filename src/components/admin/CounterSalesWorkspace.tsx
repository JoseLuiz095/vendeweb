import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Product, StoreSettings } from '../../types';
import { counterSalesApi, type CounterItem, type CounterSession } from '../../services/counterSalesApi';
import { ArrowRight, Banknote, CheckCheck, ClipboardCheck, MapPin, Minus, Package, Plus, Printer, QrCode, RefreshCw, Search } from 'lucide-react';
import { ImageWithFallback } from '../ui/ImageWithFallback';
const CounterSalePoster = lazy(() => import('./CounterSalePoster'));
import { SmoothCollapse } from '../ui/MotionPrimitives';
import './counter-sales.css';

const money = (value: number | string | null) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (value: string) => new Date(value).toLocaleString('pt-BR');
type Snapshot = Awaited<ReturnType<typeof counterSalesApi.load>>;
type Detail = Awaited<ReturnType<typeof counterSalesApi.detail>>;
type Count = { remaining: string; losses: string; gifts: string };
const integer = (value: string) => /^\d{1,7}$/.test(value);
const amount = (value: string) => {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(normalized)) throw new Error('Informe um valor válido em reais, inclusive zero se não recebeu.');
  return normalized;
};

export default function CounterSalesWorkspace({ settings, products, onStockChanged }: { settings: StoreSettings; products: Product[]; onStockChanged: () => Promise<void> }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [periodView, setPeriodView] = useState<'open' | 'history'>('open');
  const [periodQuery, setPeriodQuery] = useState('');
  const [materialOpen, setMaterialOpen] = useState(false);
  const pending = useRef<{ signature: string; id: string } | null>(null);
  const running = useRef(false);
  const alive = useRef(true);
  const loadVersion = useRef(0);
  const detailVersion = useRef(0);
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const activeProducts = products.filter(p => p.storeId === settings.id && p.active && p.trackStock);
  const session = snapshot?.sessions.find(s => s.id === selected);
  useEffect(() => { alive.current = true; return () => { alive.current = false; ++loadVersion.current; ++detailVersion.current; }; }, []);
  const reload = useCallback(async () => {
    const version = ++loadVersion.current;
    const next = await counterSalesApi.load(settings.id);
    if (alive.current && version === loadVersion.current) { setSnapshot(next); setLocation(current => current || next.locations.find(l => l.active && l.is_default)?.id || next.locations.find(l => l.active)?.id || ''); }
    return next;
  }, [settings.id]);
  useEffect(() => { void reload().catch(cause => { if (alive.current) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar.'); }).finally(() => { if (alive.current) setLoading(false); }); }, [reload]);
  const refreshDetail = useCallback(async (id: string) => {
    const version = ++detailVersion.current;
    const next = await counterSalesApi.detail(settings.id, id);
    if (alive.current && version === detailVersion.current && selectedRef.current === id) setDetail(next);
  }, [settings.id]);
  useEffect(() => {
    setDetail(null); setError(''); setMaterialOpen(false);
    if (!selected) return;
    setDetailLoading(true);
    void refreshDetail(selected).catch(cause => { if (alive.current && selectedRef.current === selected) setError(cause instanceof Error ? cause.message : 'Não foi possível consultar os produtos.'); }).finally(() => { if (alive.current && selectedRef.current === selected) setDetailLoading(false); });
  }, [selected, refreshDetail]);
  const command = async (action: string, data: Record<string, unknown>) => {
    if (running.current) return false;
    running.current = true; setBusy(true); setError(''); setMessage('');
    const signature = JSON.stringify({ action, data });
    if (pending.current?.signature !== signature) pending.current = { signature, id: crypto.randomUUID() };
    let saved = false;
    try {
      const result = await counterSalesApi.command(settings.id, action, data, pending.current.id);
      saved = true; pending.current = null;
      if (!alive.current) return true;
      setMessage('Registro salvo.');
      if (action === 'close' || action === 'cancel') setPeriodView('history');
      if (action === 'open') setPeriodView('open');
      const id = result.id || selected;
      await reload();
      if (!alive.current) return true;
      if (id !== selected) { setSelected(id); selectedRef.current = id; }
      else if (id) await refreshDetail(id);
      await onStockChanged();
      return true;
    } catch (cause) {
      if (alive.current) setError(`${saved ? 'O registro foi salvo, mas a atualização da tela falhou. Atualize antes de continuar. ' : ''}${cause instanceof Error ? cause.message : 'Não foi possível salvar. Tente novamente.'}`);
      return saved;
    } finally { running.current = false; if (alive.current) setBusy(false); }
  };
  const open = async (e: FormEvent) => {
    e.preventDefault();
    const items = Object.entries(quantities).filter(([, q]) => Number(q) > 0).map(([product_id, quantity]) => ({ product_id, quantity }));
    if (!items.length) { setError('Informe a quantidade de pelo menos um produto.'); return; }
    if (await command('open', { name: name.trim(), location_id: location, items })) { setCreating(false); setName(''); setQuantities({}); }
  };
  const refresh = async () => {
    setLoading(true); setError('');
    try { await reload(); if (selected) await refreshDetail(selected); await onStockChanged(); }
    catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar.'); }
    finally { if (alive.current) setLoading(false); }
  };
  if (loading && !snapshot) return <p role="status">Carregando vendas presenciais…</p>;
  if (!snapshot) return <section className="admin-card"><h1>Vendas presenciais</h1><p role="alert">{error || 'Controle indisponível.'}</p><button className="secondary-button" onClick={() => void refresh()}>Tentar novamente</button><p><Link to="/admin/configuracoes#settings-counter">Voltar às configurações</Link></p></section>;
  const visibleSessions = snapshot.sessions.filter(s => (periodView === 'open' ? s.status === 'open' : s.status !== 'open') && s.name.toLocaleLowerCase('pt-BR').includes(periodQuery.toLocaleLowerCase('pt-BR')));
  return <div className="counter-sales">
    <header className="counter-heading"><div><h1>Vendas presenciais</h1><p>O cliente pega e paga. Você confere os produtos e o que recebeu.</p></div><button type="button" className="secondary-button" disabled={busy || loading} onClick={() => void refresh()}><RefreshCw size={17}/>Atualizar</button></header>
    <ol className="counter-steps"><li><Package size={24} aria-hidden="true"/><strong>1. Separe os produtos</strong><span>Escolha o local e as quantidades.</span></li><li><QrCode size={24} aria-hidden="true"/><strong>2. Deixe o material no ponto</strong><span>O cliente paga direto por Pix ou dinheiro.</span></li><li><ClipboardCheck size={24} aria-hidden="true"/><strong>3. Confira no final</strong><span>Conte as sobras e confirme os recebimentos.</span></li></ol>
    <p className="counter-notice">A contagem mostra o que saiu. Só o extrato do banco e o dinheiro contado mostram o que você recebeu. Este controle não confirma Pix automaticamente.</p>
    {error && <p role="alert" className="counter-error">{error}</p>}{message && <p role="status">{message}</p>}
    {!snapshot.mode.enabled && <section className="admin-card"><h2>Ative quando quiser usar</h2><p>A venda presencial está desativada nesta loja. O histórico continua disponível.</p><Link className="primary-button" to="/admin/configuracoes#settings-counter">Abrir configuração</Link></section>}
    {snapshot.mode.enabled && !creating && <button type="button" className="primary-button" disabled={busy} onClick={() => { setCreating(true); setSelected(''); setError(''); setMessage(''); }}><Plus size={18}/>Separar produtos para um novo período</button>}
    {creating && <form className="admin-card" onSubmit={e => void open(e)}><h2>1. Separe os produtos</h2><fieldset disabled={busy}><legend>Novo ponto ou evento</legend>
      <label>Nome para identificar este período<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Sicoob — sexta-feira ou Feira de sábado"/></label>
      <label>De qual local saem os produtos?<select required value={location} onChange={e => { setLocation(e.target.value); setQuantities({}); }}><option value="">Escolha um local</option>{snapshot.locations.filter(l => l.active).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      <p>As quantidades separadas ficam neste controle, fora do estoque disponível para pedidos online. Sobras e retiradas voltam ao local escolhido.</p>
      <p>Use somente unidades físicas separadas dos pedidos já registrados. Não registre a mesma venda nos dois fluxos.</p>
      {!activeProducts.length && <p>Cadastre ou ative produtos com controle de estoque para começar. <Link to="/admin/produtos">Abrir catálogo</Link></p>}
      <div className="counter-products">{activeProducts.map(product => {
        const balance = snapshot.balances.find(b => b.location_id === location && b.product_id === product.id);
        const available = Math.max(0, (balance?.stock_quantity || 0) - (balance?.stock_reserved_quantity || 0));
        return <div key={product.id} className="counter-product"><ImageWithFallback src={product.imageUrl} alt={product.name} fallbackSrc="/assets/placeholder-catalog.svg"/><span><strong>{product.name}</strong><small>{money(product.promotionalPrice ?? product.price)} · {available} disponíveis neste local</small></span><div className="counter-quantity-entry"><button type="button" aria-label={`Diminuir ${product.name}`} disabled={!Number(quantities[product.id])} onClick={()=>setQuantities(current=>({...current,[product.id]:String(Math.max(0,Number(current[product.id]||0)-1))}))}><Minus size={16}/></button><input aria-label={`Separar ${product.name}`} type="number" min={0} max={Math.min(available, 9999999)} step={1} value={quantities[product.id] || ''} onChange={e => setQuantities(current => ({ ...current, [product.id]: e.target.value }))} placeholder="0"/><button type="button" aria-label={`Aumentar ${product.name}`} disabled={Number(quantities[product.id]||0)>=available} onClick={()=>setQuantities(current=>({...current,[product.id]:String(Math.min(available,Number(current[product.id]||0)+1))}))}><Plus size={16}/></button></div></div>;
      })}</div><p>O preço do catálogo é mantido neste período, mesmo se você o alterar depois. Confira os valores antes de separar.</p>
      <p className="counter-selection-total"><Package size={18}/>{Object.values(quantities).reduce((sum,q)=>sum+Number(q||0),0)} unidades selecionadas para este período</p><div className="counter-actions"><button className="primary-button" disabled={!location || !activeProducts.length}><CheckCheck size={18}/>Confirmar separação</button><button type="button" className="secondary-button" onClick={() => setCreating(false)}>Voltar</button></div>
    </fieldset></form>}
    <section className="admin-card counter-periods"><div className="counter-periods-heading"><div><h2>Seus períodos</h2><p>Escolha um ponto para continuar de onde parou.</p></div><label className="counter-period-search"><Search size={17}/><input aria-label="Buscar ponto ou evento" type="search" placeholder="Buscar ponto ou evento" value={periodQuery} onChange={e=>setPeriodQuery(e.target.value)}/></label></div>
      <div className="counter-period-tabs" aria-label="Mostrar períodos"><button type="button" aria-pressed={periodView==='open'} onClick={()=>setPeriodView('open')}>Em andamento ({snapshot.sessions.filter(s=>s.status==='open').length})</button><button type="button" aria-pressed={periodView==='history'} onClick={()=>setPeriodView('history')}>Histórico</button></div>
      {!visibleSessions.length&&<div className="counter-period-empty"><Package size={32}/><strong>{periodQuery?'Nenhum ponto encontrado':periodView==='open'?'Nenhum período em andamento':'Nenhum período encerrado'}</strong><p>{periodView==='open'?'Separe os produtos para começar uma nova venda presencial.':'Os últimos 50 períodos encerrados ficam disponíveis aqui.'}</p></div>}
      <div className="counter-session-list">{visibleSessions.map(s=><button type="button" key={s.id} className={`counter-session ${s.id===selected?'is-selected':''}`} disabled={busy} aria-pressed={s.id===selected} onClick={()=>{setSelected(s.id);setCreating(false);setMessage('');}}><span className="counter-session-icon"><MapPin size={22}/></span><span className="counter-session-content"><strong>{s.name}</strong><span className={`counter-period-state ${s.status==='open'?'is-open':s.status==='closed'&&Number(s.difference)!==0?'has-difference':''}`}>{s.status==='open'?'Aberto — falta conferir':s.status==='cancelled'?'Cancelado — produtos devolvidos':Number(s.difference)===0?'Conferido pelo lojista — valores batem':`Encerrado com diferença de ${money(s.difference)}`}</span><small>{date(s.opened_at)} · {snapshot.locations.find(l=>l.id===s.location_id)?.name||'Local de origem'}</small></span><ArrowRight size={18}/></button>)}</div>
    </section>
    {session && <section className="admin-card"><h2>{session.name}</h2><p>Aberto em {date(session.opened_at)}{session.closed_at && ` · Encerrado em ${date(session.closed_at)}`}</p>
      {detailLoading ? <p role="status">Consultando os produtos…</p> : detail && <>
        <div className="counter-table-scroll"><table><caption>Produtos separados neste período</caption><thead><tr><th>Produto</th><th>Preço</th><th>Separados + repostos</th><th>Retirados</th>{session.status !== 'open' && <><th>Sobras</th><th>Perdas</th><th>Cortesias</th><th>Saída para venda</th></>}</tr></thead><tbody>{detail.items.map(i => <tr key={i.product_id}><th scope="row">{i.product_name}</th><td>{money(i.unit_price)}</td><td>{i.allocated}</td><td>{i.withdrawn}</td>{session.status !== 'open' && <><td>{i.remaining}</td><td>{i.losses}</td><td>{i.gifts}</td><td>{i.sold}</td></>}</tr>)}</tbody></table></div>
        {session.status === 'open' ? <>
          <SmoothCollapse className="counter-material" variant="bare" open={materialOpen} onOpenChange={setMaterialOpen} title={<span className="vw-inline-icon"><Printer size={19}/>2. Gerar material para o ponto</span>}>{materialOpen&&<Suspense fallback={<p role="status">Abrindo editor de material…</p>}><CounterSalePoster key={`poster:${session.id}`} settings={settings} name={session.name} products={products} sessionId={session.id} items={detail.items.filter(i => products.some(p => p.id === i.product_id && p.storeId === settings.id && p.active))}/></Suspense>}</SmoothCollapse>
          <Movement key={`move:${session.id}:${session.revision}`} session={session} items={detail.items} busy={busy} command={command}/>
          <SmoothCollapse className="counter-close-details" variant="bare" keepMounted title={<span className="vw-inline-icon"><ClipboardCheck size={19}/>3. Conferir e encerrar este período</span>}><Closing key={`close:${session.id}:${session.revision}`} session={session} items={detail.items} products={products} busy={busy} command={command}/></SmoothCollapse>
          <SmoothCollapse className="counter-cancel" variant="bare" title="Cancelar e devolver todos os produtos"><Cancel session={session} busy={busy} command={command}/></SmoothCollapse>
        </> : <ClosingSummary session={session}/>}
        <SmoothCollapse className="counter-history" variant="bare" title="Histórico de movimentações"><p>Últimos 100 registros deste período.</p><ul>{detail.events.map(event => <li key={event.id}>{date(event.created_at)} · {event.action === 'open' ? 'Separação inicial' : event.action === 'close' ? 'Conferência manual de fechamento' : event.action === 'cancel' ? 'Cancelamento e devolução' : `${event.payload.kind === 'restock' ? 'Reposição' : 'Retirada para o estoque'}: ${detail.items.find(i => i.product_id === event.payload.product_id)?.product_name || 'produto'} (${event.payload.quantity})`}{typeof event.payload.reason === 'string' && ` · ${event.payload.reason}`}</li>)}</ul></SmoothCollapse>
      </>}
    </section>}
    <p><Link to="/admin/configuracoes#settings-counter">Configuração da venda presencial</Link> · <Link to="/admin/estoque">Estoque e locais</Link></p>
  </div>;
}

type Command = (action: string, data: Record<string, unknown>) => Promise<boolean>;
function Movement({ session, items, busy, command }: { session: CounterSession; items: CounterItem[]; busy: boolean; command: Command }) {
  const [product, setProduct] = useState(items[0]?.product_id || '');
  const [kind, setKind] = useState('restock'); const [quantity, setQuantity] = useState(''); const [reason, setReason] = useState('');
  return <SmoothCollapse className="counter-movement" variant="bare" keepMounted title="Repor produtos ou retirar de volta para o estoque"><form onSubmit={e => { e.preventDefault(); void command('move', { id: session.id, revision: session.revision, product_id: product, kind, quantity, reason: reason.trim() }); }}><fieldset disabled={busy}><legend>Movimentação durante o período</legend><div className="counter-form-grid">
    <label>O que aconteceu?<select value={kind} onChange={e => setKind(e.target.value)}><option value="restock">Levei mais produtos ao ponto</option><option value="withdraw">Retirei produtos e devolvi ao estoque de origem</option></select></label>
    <label>Produto<select value={product} onChange={e => setProduct(e.target.value)}>{items.map(i => <option key={i.product_id} value={i.product_id}>{i.product_name}</option>)}</select></label>
    <label>Quantidade<input type="number" required min={1} max={9999999} step={1} value={quantity} onChange={e => setQuantity(e.target.value)}/></label>
    <label>Motivo<input required maxLength={160} value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: reposição da tarde"/></label></div><p>Retirada é produto devolvido fisicamente ao estoque. Perdas e cortesias são informadas no fechamento.</p><button className="secondary-button">Registrar movimentação</button></fieldset></form></SmoothCollapse>;
}

function Closing({ session, items, products, busy, command }: { session: CounterSession; items: CounterItem[]; products: Product[]; busy: boolean; command: Command }) {
  const [counts, setCounts] = useState<Record<string, Count>>(() => Object.fromEntries(items.map(i => [i.product_id, { remaining: '', losses: '0', gifts: '0' }])));
  const [pix, setPix] = useState(''); const [cash, setCash] = useState('');
  const [pixChecked, setPixChecked] = useState(false); const [cashChecked, setCashChecked] = useState(false);
  const [note, setNote] = useState(''); const [error, setError] = useState('');
  const [review, setReview] = useState(false);
  const calculated = items.map(i => { const c = counts[i.product_id] || { remaining: '', losses: '0', gifts: '0' }; const valid = [c.remaining, c.losses, c.gifts].every(integer); const sold = i.allocated - i.withdrawn - Number(c.remaining) - Number(c.losses) - Number(c.gifts); return { ...i, count: c, sold, valid: valid && sold >= 0 }; });
  const countsValid = calculated.every(i => i.valid);
  const expectedCents = calculated.reduce((sum, i) => sum + i.sold * Math.round(Number(i.unit_price) * 100), 0);
  let receivedCents: number | null = null;
  try { receivedCents = Math.round(Number(amount(pix)) * 100) + Math.round(Number(amount(cash)) * 100); } catch { /* Campos ainda não preenchidos. */ }
  const differenceCents = receivedCents !== null && countsValid ? receivedCents - expectedCents : null;
  const needsNote = calculated.some(i => Number(i.count.losses) > 0 || Number(i.count.gifts) > 0) || differenceCents !== null && differenceCents !== 0;
  const update = (id: string, field: keyof Count, value: string) => { setReview(false); setCounts(current => ({ ...current, [id]: { ...current[id], [field]: value } })); };
  const submit = (e: FormEvent) => {
    e.preventDefault(); setError('');
    try {
      if (!countsValid) throw new Error('Confira as contagens: sobras, perdas e cortesias não podem ultrapassar as unidades separadas.');
      const pixAmount = amount(pix), cashAmount = amount(cash);
      if (!pixChecked || !cashChecked) throw new Error('Confirme a conferência do extrato Pix e a contagem do dinheiro.');
      if (needsNote && note.trim().length < 3) throw new Error('Explique a diferença, perda ou cortesia na observação.');
      if (!review) { setReview(true); return; }
      void command('close', { id: session.id, revision: session.revision, items: calculated.map(i => ({ product_id: i.product_id, remaining: i.count.remaining, losses: i.count.losses, gifts: i.count.gifts })), pix_received: pixAmount, cash_received: cashAmount, pix_checked: pixChecked, cash_checked: cashChecked, note: note.trim() });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Confira os campos.'); }
  };
  return <form className="counter-closing" onSubmit={submit}><h3>Conferir e encerrar</h3><fieldset disabled={busy}><legend>Conte os produtos que sobraram</legend><div className="counter-count-progress"><span>{calculated.filter(i=>i.valid).length} de {items.length} produtos contados</span><button className="secondary-button" type="button" onClick={()=>{setReview(false);setCounts(current=>Object.fromEntries(Object.entries(current).map(([id,c])=>[id,{...c,remaining:c.remaining.trim() || '0'}])));}}>Zerar só as sobras em branco</button></div><p>Informe as sobras de cada produto, mesmo que sejam zero. Sobras voltam ao estoque de origem. Perdas e cortesias não geram cobrança.</p>
    <p role="status">{countsValid
      ? calculated.reduce((n,i)=>n+i.sold,0)+' un. para venda · '+calculated.reduce((n,i)=>n+Number(i.count.remaining),0)+' de volta ao estoque · '+calculated.reduce((n,i)=>n+Number(i.count.losses)+Number(i.count.gifts),0)+' em perdas e cortesias'
      : 'Falta conferir: '+calculated.filter(i=>!i.valid).map(i=>i.product_name).join(', ')}</p>
    {calculated.map(i => <div className="counter-count" key={i.product_id}><div className="counter-count-product"><ImageWithFallback src={products.find(p=>p.id===i.product_id)?.imageUrl} alt={i.product_name} fallbackSrc="/assets/placeholder-catalog.svg"/><div><strong>{i.product_name}</strong><small>{i.allocated - i.withdrawn} unidades neste controle · {money(i.unit_price)} cada</small></div></div><label>Sobras<input aria-label={`Sobras de ${i.product_name}`} type="number" min={0} max={i.allocated - i.withdrawn} step={1} required value={i.count.remaining} onChange={e => update(i.product_id, 'remaining', e.target.value)}/></label><SmoothCollapse className="counter-adjustments" variant="bare" keepMounted title="Houve perda ou cortesia?"><div className="counter-form-grid">{(['losses', 'gifts'] as const).map(field => <label key={field}>{field === 'losses' ? 'Perdas' : 'Cortesias'}<input aria-label={`${field === 'losses' ? 'Perdas' : 'Cortesias'} de ${i.product_name}`} type="number" min={0} max={i.allocated - i.withdrawn} step={1} required value={i.count[field]} onChange={e => update(i.product_id, field, e.target.value)}/></label>)}</div></SmoothCollapse><p>{i.valid ? `Saída para venda: ${i.sold} × ${money(i.unit_price)} = ${money(i.sold * Number(i.unit_price))}` : 'Preencha as sobras e confira se as quantidades cabem no que foi separado.'}</p></div>)}
    <h3 className="counter-receipts-title"><Banknote size={24}/>Confira o que realmente recebeu</h3><p>Considere somente os recebimentos deste ponto e período. Desconte valores de outras vendas, pagamentos devolvidos e fundo de troco.</p><div className="counter-form-grid">
    <label>Pix recebido no extrato (R$)<input inputMode="decimal" required value={pix} onChange={e => { setPix(e.target.value); setPixChecked(false); setReview(false); }} placeholder="Ex.: 120,00"/><small>Abra o banco e some apenas os Pix creditados deste período. Comprovante enviado pelo cliente não confirma crédito.</small></label>
    <label>Dinheiro recebido e contado (R$)<input inputMode="decimal" required value={cash} onChange={e => { setCash(e.target.value); setCashChecked(false); setReview(false); }} placeholder="Ex.: 30,00"/><small>Conte o dinheiro que chegou até você. Não inclua fundo de troco nem valores ainda com outra pessoa.</small></label></div>
    <label className="counter-check"><input type="checkbox" checked={pixChecked} onChange={e => { setPixChecked(e.target.checked); setReview(false); }}/><span>Conferi os Pix creditados no extrato do banco, inclusive se o total é zero.</span></label>
    <label className="counter-check"><input type="checkbox" checked={cashChecked} onChange={e => { setCashChecked(e.target.checked); setReview(false); }}/><span>Contei o dinheiro recebido em mãos, inclusive se o total é zero.</span></label>
    <div className="counter-totals" aria-live="polite"><div><span>Esperado pela saída dos produtos</span><strong>{countsValid ? money(expectedCents / 100) : 'Falta contar as sobras'}</strong></div><div><span>Recebido e informado por você</span><strong>{receivedCents !== null ? money(receivedCents / 100) : 'Falta informar Pix e dinheiro'}</strong></div><div><span>Conferência</span><strong>{differenceCents === null ? 'Preencha as contagens e os recebimentos' : differenceCents === 0 ? 'Os valores batem' : differenceCents < 0 ? `Faltam ${money(-differenceCents / 100)}` : `Sobraram ${money(differenceCents / 100)}`}</strong></div></div>
    <label>Observação {needsNote ? '(obrigatória)' : '(opcional)'}<textarea rows={3} maxLength={1000} required={needsNote} minLength={needsNote ? 3 : undefined} value={note} onChange={e => { setNote(e.target.value); setReview(false); }} placeholder="Ex.: faltam R$ 10; conferir com o responsável pelo ponto."/></label>
    {error && <p role="alert">{error}</p>}{review && <div className="counter-notice"><strong>Revise antes de confirmar</strong><p>{differenceCents === 0 ? 'Os valores informados batem com a saída para venda.' : 'Este fechamento ficará registrado com diferença para acompanhamento.'} As sobras informadas voltarão ao estoque. O fechamento preserva o histórico e não pode ser editado nesta tela.</p></div>}
    <button className="primary-button">{busy ? 'Salvando…' : review ? 'Confirmar fechamento' : 'Revisar conferência'}</button></fieldset></form>;
}

function ClosingSummary({ session }: { session: CounterSession }) {
  if (session.status === 'cancelled') return <p>Período cancelado. Produtos restantes devolvidos ao estoque. Motivo: {session.closing_note}</p>;
  return <div><h3>Conferência registrada pelo lojista</h3><div className="counter-totals"><div><span>Esperado</span><strong>{money(session.expected_amount)}</strong></div><div><span>Pix conferido no extrato</span><strong>{money(session.pix_received)}</strong></div><div><span>Dinheiro contado</span><strong>{money(session.cash_received)}</strong></div><div><span>Diferença</span><strong>{Number(session.difference) === 0 ? 'Os valores batem' : Number(session.difference) < 0 ? `Faltam ${money(-Number(session.difference))}` : `Sobraram ${money(session.difference)}`}</strong></div></div><p>{session.closing_note}</p><p>Valores conferidos manualmente. Saída para venda é apurada pela contagem; não identifica quem pagou. Este é um controle próprio, sem gerar pedidos ou duplicar lançamentos no Financeiro. Valor recebido não é lucro.</p></div>;
}

function Cancel({ session, busy, command }: { session: CounterSession; busy: boolean; command: Command }) {
  const [note, setNote] = useState(''); const [checked, setChecked] = useState(false);
  return <form onSubmit={e => { e.preventDefault(); void command('cancel', { id: session.id, revision: session.revision, note: note.trim(), stock_returned: checked }); }}><fieldset disabled={busy}><legend>Cancelar sem vendas</legend><p>Use somente se não houve vendas, perdas ou cortesias. Havendo qualquer saída, faça o fechamento acima. O cancelamento devolve todas as unidades ainda separadas ao estoque de origem.</p><label>Motivo<input required minLength={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)}/></label><label className="counter-check"><input type="checkbox" required checked={checked} onChange={e => setChecked(e.target.checked)}/><span>Conferi que todas as unidades restantes voltaram fisicamente ao estoque de origem.</span></label><button className="secondary-button">Cancelar período e devolver produtos</button></fieldset></form>;
}

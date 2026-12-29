import CodeLookupButton from '../../components/admin/CodeLookupButton';
import { restFetch } from '../../lib/supabaseRest';
import {CalendarDays,Package,Truck,Wrench,RefreshCw} from 'lucide-react';
import RentalCalendar from './RentalCalendar';
import { InfoHint } from '../../components/ui/InfoHint';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { useEffect, useRef, useState } from 'react';
import { moduleMoney } from '../calculator';
import RentalEventLogistics from './RentalEventLogistics';
import { modulesApi } from '../api';
import { rentalInPeriod, rentalSituation, rentalSituationLabels } from '../rentals';
import type { RentalSituation } from '../rentals';
import type { ModuleOrder, Offer, RentalAsset, RentalAvailability, RentalEvent, RentalPhysicalUnit, RentalReservation } from '../types';
import type { ModuleCommand } from './OffersPanel';

const date = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const templates = { assembly_checklist: ['Local e piso verificados', 'Equipamento fixado', 'Energia e proteção verificadas', 'Responsável orientado'], return_checklist: ['Equipamento desligado', 'Inspeção de danos', 'Limpeza e secagem', 'Retirada confirmada'] };
const actionLabels: Record<string, string> = { unit_maintenance: 'Manutenção por unidade', checked_out: 'Saída registrada', returned: 'Devolução registrada', status_changed: 'Situação alterada', reservation_updated: 'Dados e checklists atualizados', maintenance_started: 'Manutenção iniciada', maintenance_finished: 'Manutenção concluída', maintenance_notes: 'Observações de manutenção', followup: 'Acompanhamento registrado' };

function History({ storeId, offerId }: { storeId: string; offerId: string }) {
  const [rows, setRows] = useState<RentalEvent[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const load = async (before?: number) => {
    setLoading(true); setError('');
    try { const value = await modulesApi.rentalHistory(storeId, offerId, before); setRows(current => before ? [...current, ...value] : value); setMore(value.length === 50); }
    catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [storeId, offerId]);
  return <section aria-label="Histórico do equipamento"><h4>Histórico do equipamento</h4>
    {error && <p role="alert">{error}<button type="button" className="button" onClick={() => void load()}>Tentar novamente</button></p>}
    <ol className="rental-history">{rows.map(event => <li key={event.id}>
      <strong>{actionLabels[event.action] || event.action}</strong> · {date(event.occurred_at)}
      <p>Responsável: {event.actor_id || 'Rotina do sistema'}{event.reservation_id ? ` · Reserva ${event.reservation_id.slice(0, 8)}` : ''}</p>
      {event.details.notes && <p>{event.details.notes}</p>}
      {event.action === 'reservation_updated' && event.details.before?.deposit_cents !== event.details.after?.deposit_cents && <p>Sinal manual: {moduleMoney(Number(event.details.before?.deposit_cents || 0))} → {moduleMoney(Number(event.details.after?.deposit_cents || 0))}</p>}
      {typeof event.details.after?.return_notes === 'string' && event.action === 'returned' && <p>{event.details.after.return_notes}</p>}
      {typeof event.details.after?.notes === 'string' && event.details.after.notes && <p>{event.details.after.notes}</p>}
    </li>)}</ol>
    {loading && <p role="status">Carregando histórico...</p>}{!loading && !error && !rows.length && <p>Sem eventos registrados desde a implantação deste histórico.</p>}
    {more && <button className="button" type="button" disabled={loading} onClick={() => void load(rows.at(-1)?.id)}>Carregar eventos anteriores</button>}
  </section>;
}

function usePhysicalUnits(storeId: string, offerId: string, active: boolean) {
  const [units, setUnits] = useState<RentalPhysicalUnit[]>([]);
  const [error, setError] = useState('');
  const refresh = async () => {
    const rows = await restFetch<RentalPhysicalUnit[]>(
      `food_rental_physical_units?select=id,code,maintenance&store_id=eq.${encodeURIComponent(storeId)}&offer_id=eq.${encodeURIComponent(offerId)}&order=code`,
    );
    return rows;
  };
  useEffect(() => {
    if (!active) return;
    let alive = true;
    setError('');
    void refresh().then((rows) => { if (alive) setUnits(rows); })
      .catch(() => { if (alive) setError('O cadastro de unidades ainda está indisponível.'); });
    return () => { alive = false; };
  }, [storeId, offerId, active]);
  return { units, error, refresh: () => refresh().then(setUnits) };
}

function ReservationForm({ reservation: r, command, busy, storeId, onOrder, refresh }: { reservation: RentalReservation; command: ModuleCommand; busy: boolean; storeId: string; onOrder: (orderId:string) => void; refresh: () => Promise<void> }) {
  const [form, setForm] = useState(r);
  const [method, setMethod] = useState('pickup');
  const [notes, setNotes] = useState('');
  const [unitCode, setUnitCode] = useState('');
  const [accessories, setAccessories] = useState('');
  const [maintenance, setMaintenance] = useState(false);
  const [followup, setFollowup] = useState('');
  const [event, setEvent] = useState<'checkout' | 'return' | ''>('');
  const [history, setHistory] = useState(false);
  const physical = usePhysicalUnits(storeId, r.offer_id, event === 'checkout');
  const [denyReason, setDenyReason] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [decideError, setDecideError] = useState('');
  const situation = rentalSituation(r);
  return <div className="rental-detail">
    <div className="rental-values"><p>Preço reservado: <strong>{r.total_cents == null ? 'Consulte o pedido' : moduleMoney(r.total_cents)}</strong></p>
      <p>Sinal manual: <strong>{moduleMoney(r.deposit_cents)}</strong></p>
      <p>{r.billing_status === 'paid' ? 'Pedido consta pago. Confira a composição em Pedidos e valores.' : r.total_cents == null ? 'Saldo: consulte o pedido.' : `Saldo estimado após sinal: ${moduleMoney(Math.max(0, r.total_cents - r.deposit_cents))}`}</p>
      {r.total_cents != null && r.deposit_cents > r.total_cents && <p role="status">Sinal superior ao preço reservado: confira os valores registrados.</p>}
      <p>Cobrança: {({ paid: 'pedido pago', draft: 'em revisão', payment_pending: 'aguardando conferência', cancelled: 'pedido cancelado' } as Record<string, string>)[r.billing_status || ''] || 'consulte a loja vendedora'}.</p>
      <p className="module-caption">O sinal não é caução nem validação bancária automática. Confira os recebimentos antes de cobrar o saldo; o sistema de cobrança mantém os valores existentes.</p>
      <button type="button" className="button" disabled={!r.order_id} onClick={()=>{if(r.order_id)onOrder(r.order_id);}}>Abrir pedidos e valores · FW-E{r.order_code || '—'}</button>
    </div>
    {r.physical_unit_code && <p>Unidade: {r.physical_unit_code}</p>}
    {r.checkout_accessories && <p>Acessórios na saída: {r.checkout_accessories}</p>}
    {r.return_accessories && <p>Acessórios devolvidos: {r.return_accessories}</p>}
    {r.checked_out_at && <p>Saída: {date(r.checked_out_at)} · {r.handover_method === 'delivery' ? 'Entrega' : 'Retirada'} · Responsável: {r.checked_out_by || 'não informado'}</p>}
    {r.returned_at && <p>Devolução: {date(r.returned_at)} · Responsável: {r.returned_by || 'não informado'}<br />{r.return_notes}</p>}
    {r.status === 'cancelled' && r.checked_out_at && !r.returned_at && <p className="module-message module-error">Pedido cancelado com equipamento fora da loja. A devolução continua pendente.</p>}
    {r.status === 'returned' && !r.returned_at && <p>Registro anterior sem data de devolução comprovada. Consulte o histórico antes de operar.</p>}

    <div className="module-actions">
      {!r.checked_out_at && r.status === 'reserved' && <button className="button button-primary" disabled={busy} onClick={() => setEvent(event === 'checkout' ? '' : 'checkout')}>Registrar instalação / entrega ou retirada</button>}
      {r.checked_out_at && !r.returned_at && <button className="button button-primary" disabled={busy} onClick={() => setEvent(event === 'return' ? '' : 'return')}>Registrar recolhimento / devolução</button>}
    </div>
    {event && <form className="module-card" onSubmit={e => { e.preventDefault(); void command(event === 'checkout' ? 'rental_checkout' : 'rental_return', { id: r.id, method, notes, maintenance, accessories, unit_code: event === 'checkout' ? unitCode : undefined, [event === 'checkout'? 'assembly_checklist' : 'return_checklist']: form[event === 'checkout' ? 'assembly_checklist' : 'return_checklist'] }).then(ok => { if (ok) setEvent(''); }); }}>
      <h4>{event === 'checkout' ? 'Confirmar saída / instalação realizada' : 'Confirmar recolhimento / devolução realizada'}</h4>
      {event === 'checkout' ? <label>Modalidade<select value={method} onChange={e => setMethod(e.target.value)}><option value="delivery">Instalação / entrega pela loja</option><option value="pickup">Retirada pelo cliente</option></select></label> : <><label>Condições observadas no recolhimento / devolução<textarea required maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label><label className="module-check"><input type="checkbox" checked={maintenance} onChange={e => setMaintenance(e.target.checked)} />Encaminhar equipamento para manutenção</label></>}
      {event === 'checkout' && <>
        <label>Código da unidade <input list={`unit-codes-${r.id}`} value={unitCode} maxLength={80}
          onChange={(e) => setUnitCode(e.target.value)} disabled={Boolean(physical.error)} /></label>
        {!physical.error && <CodeLookupButton onCode={setUnitCode} maxLength={80} action="Usar código"/>}
        <datalist id={`unit-codes-${r.id}`}>
          {physical.units.filter((unit) => !unit.maintenance).map((unit) => <option key={unit.id} value={unit.code} />)}
        </datalist>
        {physical.error ? <p role="status">{physical.error}</p> : <p>Digite, leia ou selecione o código. Deixe em branco para equipamentos ainda sem identificação.</p>}
      </>}
      <label>{event === 'checkout' ? 'Acessórios na saída' : 'Acessórios devolvidos'}
        <input maxLength={500} value={accessories} onChange={(e) => setAccessories(e.target.value)} />
      </label>
      <fieldset disabled={busy}><legend>{event==='checkout' ?'Checklist de montagem / saída':'Checklist de recolhimento / devolução'}</legend>{(form[event==='checkout'?'assembly_checklist':'return_checklist'].length?form[event==='checkout'?'assembly_checklist':'return_checklist']:templates[event==='checkout'?'assembly_checklist':'return_checklist'].map(label=>({label,checked:false}))).map((entry,index,list)=><label key={`${index}:${entry.label}`} className="module-check"><input type="checkbox" checked={entry.checked} onChange={e=>{const key=event==='checkout'?'assembly_checklist':'return_checklist';setForm({...form,[key]:list.map((item,n)=>n===index?{...item,checked:e.target.checked}:item)});}}/>{entry.label}</label>)}</fieldset><p>Data e responsável serão registrados agora, junto com este checklist. Preço e sinal são preservados.</p>
      <button className="button button-primary" disabled={busy}>Confirmar {event === 'checkout' ? 'instalação / saída' : 'recolhimento / devolução'}</button>
    </form>}
    <SmoothCollapse title="Editar sinal, contrato e outros checklists" className="rental-secondary-data" variant="bare"><form onSubmit={e => { e.preventDefault(); void command('rental_update', { id: r.id, deposit_cents: form.deposit_cents, deposit_reference: form.deposit_reference, contract: form.contract, assembly_checklist: form.assembly_checklist, return_checklist: form.return_checklist }); }}>
      <fieldset disabled={busy}><legend>Dados da reserva e checklists</legend>
        <div className="module-grid"><label>Sinal recebido manualmente (R$)<input type="number" min="0" step="0.01" required value={form.deposit_cents / 100} onChange={e => setForm({ ...form, deposit_cents: Math.round(Number(e.target.value) * 100) })} /></label>
          <label>Referência do sinal<input value={form.deposit_reference || ''} maxLength={200} required={form.deposit_cents > 0} onChange={e => setForm({ ...form, deposit_reference: e.target.value })} /></label></div>
        <SmoothCollapse title="Contrato e condições" variant="bare"><label>Condições registradas<textarea value={form.contract} maxLength={20000} onChange={e => setForm({ ...form, contract: e.target.value })} /></label></SmoothCollapse>
        <div className="module-grid">{(['assembly_checklist', 'return_checklist'] as const).map(key => <fieldset key={key}><legend>{key === 'assembly_checklist' ? 'Checklist de montagem / saída' : 'Checklist de devolução / retirada'}</legend>
          {(form[key].length ? form[key] : templates[key].map(label => ({ label, checked: false }))).map((c, i, checklist) => <label key={`${i}:${c.label}`} className="module-check"><input type="checkbox" checked={c.checked} onChange={e => setForm({ ...form, [key]: checklist.map((entry, index) => index === i ? { ...entry, checked: e.target.checked } : entry) })} />{c.label}</label>)}
        </fieldset>)}</div>
        <p className="module-caption">Marcar o checklist não confirma saída ou devolução. Use a ação correspondente para registrar o evento real.</p>
        <button className="button" disabled={busy}>Salvar dados e checklists</button>
      </fieldset>
    </form></SmoothCollapse>
    {r.status==='requested'&&<section className="module-card"><h3>Decisão do lojista sobre a reserva</h3><p>A data está bloqueada aguardando sua decisão. Confirme após conferir o pagamento ou negue para liberar a data.</p>
      {decideError && <p className="module-message module-error" role="alert">{decideError}</p>}
      <div className="module-actions">
        <button type="button" className="button button-primary" disabled={busy||deciding||!r.order_id||(form.deposit_cents>0&&!form.deposit_reference?.trim())} onClick={async()=>{if(!r.order_id)return;setDeciding(true);setDecideError('');try{await modulesApi.rentalDecide(storeId,r.order_id,'confirm',{deposit_cents:form.deposit_cents,reference:form.deposit_reference||undefined});await refresh();}catch(e){setDecideError((e as Error).message);}finally{setDeciding(false);}}}>Confirmar pagamento e travar data</button>
      </div>
      <div className="module-grid" style={{marginTop:'0.75rem'}}>
        <label>Motivo para negar (obrigatório ao negar)<input value={denyReason} maxLength={500} placeholder="Ex.: Pagamento não identificado" onChange={e=>setDenyReason(e.target.value)}/></label>
        <div className="module-actions" style={{alignSelf:'end'}}>
          <button type="button" className="button" disabled={busy||deciding||!r.order_id||denyReason.trim().length<3} onClick={async()=>{if(!r.order_id)return;setDeciding(true);setDecideError('');try{await modulesApi.rentalDecide(storeId,r.order_id,'deny',{reason:denyReason.trim()});await refresh();}catch(e){setDecideError((e as Error).message);}finally{setDeciding(false);}}}>Negar e liberar data</button>
        </div>
      </div>
    </section>}
    {['overdue', 'unrecorded', 'return_due'].includes(situation) && <form className="module-card" onSubmit={e => { e.preventDefault(); void command('rental_followup', { id: r.id, notes: followup }).then(ok => { if (ok) setFollowup(''); }); }}>
      <h4>Acompanhar pendência</h4><label>Observação do acompanhamento<textarea required maxLength={2000} value={followup} onChange={e => setFollowup(e.target.value)} /></label><p>Nenhuma mensagem será enviada. Registre o contato ou a providência tomada.</p><button className="button" disabled={busy}>Registrar acompanhamento</button>
    </form>}
    <button type="button" className="button" aria-expanded={history} onClick={() => setHistory(!history)}>Histórico do equipamento</button>
    {history && <History storeId={storeId} offerId={r.offer_id} />}
  </div>;
}

function PhysicalUnitMaintenance({ storeId, offerId, command, busy }: {
  storeId: string; offerId: string; command: ModuleCommand; busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { units, error, refresh } = usePhysicalUnits(storeId, offerId, open);
  const [refreshError, setRefreshError] = useState('');
  return <SmoothCollapse open={open} onOpenChange={setOpen} title="Manutenção por unidade" variant="bare">
    {(error || refreshError) && <p role="alert">{error || refreshError}</p>}
    {!error && open && !units.length && <p>Informe o código ao registrar a saída para identificar uma unidade.</p>}
    <ul>{units.map((unit) => <li key={unit.id}>
      <strong>{unit.code}</strong> · {unit.maintenance ? 'Em manutenção' : 'Sem bloqueio de manutenção'}
      <button type="button" className="button" disabled={busy} onClick={async () => {
        setRefreshError('');
        const ok = await command('rental_unit_maintenance', { offer_id: offerId, unit_id: unit.id, maintenance: !unit.maintenance });
        if (ok) await refresh().catch(() => setRefreshError('Salvo. Reabra a lista para conferir a nova situação.'));
      }}>{unit.maintenance ? 'Concluir manutenção da unidade' : 'Colocar unidade em manutenção'}</button>
    </li>)}</ul>
  </SmoothCollapse>;
}

function AssetForm({ asset: a, name, storeId, command, busy }: { asset: RentalAsset; name: string; storeId: string; command: ModuleCommand; busy: boolean }) {
  const [notes, setNotes] = useState(a.maintenance_notes);
  const [units, setUnits] = useState(a.units ?? 1);
  const [history, setHistory] = useState(false);
  return <SmoothCollapse className="rental-asset" title={`${name} · ${a.units ?? 1} un. · ${a.maintenance ? 'Em manutenção' : a.maintenance_units ? `${a.maintenance_units} em manutenção` : 'Sem bloqueio de manutenção'}`}>
    <form onSubmit={e => { e.preventDefault(); void command('rental_asset', { offer_id: a.offer_id, maintenance: !a.maintenance, notes, units }); }}>
      <div className="module-grid">
        <label>Quantidade de unidades iguais<input type="number" min={1} max={1000} step={1} required value={units} onChange={e => setUnits(Math.max(1, Math.min(1000, Math.trunc(Number(e.target.value) || 1))))} /></label>
        <label>Observações de manutenção<textarea value={notes} maxLength={2000} onChange={e => setNotes(e.target.value)} /></label>
      </div>
      <p>Concluir manutenção mantém os bloqueios das reservas e os registros de saída. A disponibilidade diária conta quantas unidades estão livres na data.</p><div className="module-actions"><button className="button" disabled={busy}>{a.maintenance ? 'Concluir manutenção' : 'Colocar em manutenção'}</button>
        <button type="button" className="button" disabled={busy} onClick={() => void command('rental_asset', { offer_id: a.offer_id, maintenance: a.maintenance, notes, units })}>Salvar unidades e observações</button></div>
    </form>
    <PhysicalUnitMaintenance storeId={storeId} offerId={a.offer_id} command={command} busy={busy} />
    <button className="button" type="button" aria-expanded={history} onClick={() => setHistory(!history)}>Ver histórico</button>{history && <History storeId={storeId} offerId={a.offer_id} />}
  </SmoothCollapse>;
}

export default function RentalsPanel({ assets, offers, orders, reservations, command, busy, storeId, refresh, onOrder, active=true }: { active?:boolean; orders: ModuleOrder[]; assets: RentalAsset[]; offers: Offer[]; reservations: RentalReservation[]; command: ModuleCommand; busy: boolean; storeId: string; refresh: () => Promise<void>; onOrder: (orderId:string) => void }) {
  const [search, setSearch] = useState(''); const [equipment, setEquipment] = useState(''); const [situation, setSituation] = useState('');
  const [period, setPeriod] = useState({ starts: '', ends: '' });
  const [availability, setAvailability] = useState<RentalAvailability>();
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [checking, setChecking] = useState(false); const [error, setError] = useState(''); const [selected, setSelected] = useState('');
  const [now, setNow] = useState(() => new Date());
  const detailRef = useRef<HTMLDivElement>(null);
  const availabilityRef = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 60000); return () => window.clearInterval(timer); }, []);
  useEffect(() => { request.current++; setAvailability(undefined); setChecking(false); }, [storeId, assets, reservations]);
  useEffect(()=>{if(active&&selected)requestAnimationFrame(()=>{detailRef.current?.focus();detailRef.current?.scrollIntoView({block:'start',behavior:'instant'});});},[active,selected]);
  const name = (id: string) => assets.find(a => a.offer_id === id)?.equipment_name || offers.find(o => o.id === id)?.name || reservations.find(r => r.offer_id === id)?.equipment_name || 'Equipamento';
  const validPeriod = !!period.starts && !!period.ends && Date.parse(period.ends) > Date.parse(period.starts);
  const periodError = (!!period.starts || !!period.ends) && !validPeriod;
  const filtered = reservations.filter(r => (!equipment || r.offer_id === equipment) && (!situation || (situation === 'maintenance' ? assets.some(a => a.offer_id === r.offer_id && (a.maintenance || a.maintenance_units)) : situation === 'in_use' ? !!r.checked_out_at && !r.returned_at : rentalSituation(r, now) === situation))
    && (!search || `${name(r.offer_id)} ${r.order_code || ''} ${r.id} ${r.physical_unit_code || ''} ${orders.find(o => o.id === r.order_id)?.customer_name || ''} ${orders.find(o => o.id === r.order_id)?.customer_phone || ''}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')))
    && (!validPeriod || rentalInPeriod(r, Date.parse(period.starts), Date.parse(period.ends), now.getTime())))
    .sort((a, b) => { const rank = (r: RentalReservation) => r.checked_out_at && !r.returned_at ? 0 : r.status === 'reserved' ? 1 : 2; return rank(a) - rank(b) || Date.parse(a.starts_at) - Date.parse(b.starts_at); });
  const current = reservations.find(r => r.id === selected);
  const openReservation = (id: string) => { setSelected(id); window.setTimeout(() => { detailRef.current?.focus(); detailRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, 0); };
  const check = async () => {
    const version = ++request.current; setChecking(true); setError(''); setAvailability(undefined);
    try { const result = await modulesApi.rentalAvailability(storeId, new Date(period.starts).toISOString(), new Date(period.ends).toISOString()); if (request.current === version) setAvailability(result); }
    catch (e) { if (request.current === version) setError((e as Error).message); } finally { if(request.current===version)setChecking(false); }
  };
  const changePeriod = (value: typeof period) => { request.current++; setPeriod(value); setAvailability(undefined); setChecking(false); setError(''); };
  const visibleAvailability = availability?.assets.filter(asset => (!equipment || asset.offer_id === equipment)
    && asset.equipment_name.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))) ?? [];
  const upcoming = reservations.filter(r => !r.checked_out_at && r.status === 'reserved' && Date.parse(r.starts_at) >= now.getTime() && Date.parse(r.starts_at) < now.getTime() + 7 * 86400000).length;
  const pendingReservations = reservations.filter(r => r.status === 'requested');
  const stalePending = pendingReservations.filter(r => now.getTime() - Date.parse(r.starts_at) > 24 * 3600000 || (r.order_id && orders.find(o => o.id === r.order_id && now.getTime() - Date.parse(o.scheduled_for) > 24 * 3600000))).length;
  return <section className="module-card rental-workspace"><header className="module-row"><div><h2 className="vw-inline-icon"><CalendarDays size={22} aria-hidden="true"/>Operação de aluguel</h2><p>Confirme pagamentos, prepare instalações/entregas e acompanhe cada recolhimento.</p></div><button type="button" className="button" disabled={busy || checking} onClick={() => { setError(''); void refresh().catch(e => setError((e as Error).message)); }}><RefreshCw size={16} aria-hidden="true"/>Atualizar operação</button></header>
    <InfoHint label="Sobre a operação de aluguel">Cada item pode ter uma ou mais unidades iguais. Só o registro real de instalação/retirada ou recolhimento/devolução altera a situação física do equipamento.</InfoHint>
    {pendingReservations.length > 0 && <p className="module-message" role="status"><strong>{pendingReservations.length} reserva(s) aguardando sua confirmação.</strong> A data fica bloqueada até você confirmar o pagamento ou negar.{stalePending > 0 ? ` Atenção: ${stalePending} pendência(s) aguardando decisão há mais de 24h.` : ''}</p>}
    <div className="rental-summary" aria-label="Resumo atual de toda a operação">
      <div><strong>{pendingReservations.length}</strong><span>Aguardando decisão</span></div><div><strong>{upcoming}</strong><span>Saídas nos próximos 7 dias</span></div><div><strong>{reservations.filter(r => ['in_use', 'return_due', 'overdue'].includes(rentalSituation(r, now))).length}</strong><span>Equipamentos em uso</span></div>
      <div><strong>{reservations.filter(r => rentalSituation(r, now) === 'overdue').length}</strong><span>Devoluções atrasadas</span></div><div><strong>{assets.filter(a => a.maintenance || a.maintenance_units).length}</strong><span>Em manutenção</span></div>
    </div>
    <div className="rental-workspace__controls"><div className="module-grid"><label>Buscar cliente, equipamento ou reserva<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label><CodeLookupButton onCode={setSearch}/>
      <label>Equipamento<select value={equipment} onChange={e => setEquipment(e.target.value)}><option value="">Todos os equipamentos</option>{assets.map(a => <option key={a.offer_id} value={a.offer_id}>{name(a.offer_id)}</option>)}</select></label>
      <label>Situação operacional<select value={situation} onChange={e => setSituation(e.target.value)}><option value="">Todas as situações</option><option value="maintenance">Equipamento em manutenção</option>{Object.entries(rentalSituationLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
    </div>
    <div ref={availabilityRef}>
      <SmoothCollapse
        open={availabilityOpen}
        onOpenChange={setAvailabilityOpen}
        className="vw-density-details rental-availability-details"
        variant="bare"
        title={<><CalendarDays size={16} aria-hidden="true"/>Consultar disponibilidade por período</>}
      >
        <form className="rental-period vw-density-details__body" onSubmit={e => { e.preventDefault(); void check(); }}><div className="module-grid"><label>Início do período<input type="datetime-local" required value={period.starts} onChange={e => changePeriod({ ...period, starts: e.target.value })} /></label><label>Término do período<input type="datetime-local" required value={period.ends} onChange={e => changePeriod({ ...period, ends: e.target.value })} /></label></div>
        {periodError && <p role="status">Preencha início e término, com o término após o início.</p>}
        <div className="module-actions"><button className="button" disabled={!validPeriod || checking || busy}>{checking ? 'Consultando...' : 'Consultar no servidor'}</button><button className="button" type="button" onClick={() => { changePeriod({ starts: '', ends: '' }); setSituation(''); setEquipment(''); setSearch(''); }}>Limpar filtros</button></div>
        </form>
      </SmoothCollapse>
    </div></div>
    {error && <p className="module-message module-error" role="alert">{error}</p>}
    {availability && <section aria-label="Disponibilidade consultada"><h3>Disponibilidade de {date(period.starts)} até {date(period.ends)}</h3><p>Consulta em {date(availability.checked_at)}. A reserva será validada novamente ao salvar. Confira a agenda logística antes de aceitar a data.</p>
      {visibleAvailability.map(a => <article className="module-row" key={a.offer_id}><div><strong className="vw-inline-icon">{a.status==="maintenance"?<Wrench size={18} aria-hidden="true"/>:<Package size={18} aria-hidden="true"/>}{a.equipment_name}</strong><p>{a.status === 'maintenance' ? 'Em manutenção' : a.status === 'reserved' ? 'Indisponível no período' : 'Disponível no período'}{typeof a.free_units==='number'&&typeof a.units==='number'? ` · ${a.free_units} de ${a.units} unidades livres` : ''}{a.maintenance_units ? ` · ${a.maintenance_units} em manutenção` : ''}{a.in_use ? ' · Em uso agora: devolução ainda não registrada' : ''}</p></div><div className="module-actions">{a.reservation_ids.map(id => <button key={id} className="button" type="button" onClick={() => openReservation(id)}>Abrir reserva {id.slice(0, 8)}</button>)}</div></article>)}
      {!visibleAvailability.length && <p role="status">{availability.assets.length
        ? 'Nenhum equipamento corresponde à busca ou ao filtro selecionado.'
        : 'Nenhum equipamento ativo cadastrado.'}</p>}
    </section>}
    <h3>Reservas e pendências <span className="module-caption">({filtered.length})</span></h3>
    {!filtered.length && <p>Nenhuma reserva para estes filtros. Reservas começam pelo catálogo da loja.</p>}
    <div className="rental-reservations">{filtered.map(r => { const state: RentalSituation = rentalSituation(r, now); return <article key={r.id} className={`rental-reservation ${state === 'overdue' ? 'rental-overdue' : ''}`}>
      <div><span className="rental-status">{rentalSituationLabels[state]}</span><h4>{name(r.offer_id)}</h4><p>Início: {date(r.starts_at)}<br />Término: {date(r.ends_at)}</p><p>Pedido FW-E{r.order_code || '—'} · Reserva {r.id.slice(0, 8)}{r.physical_unit_code && ` · Unidade ${r.physical_unit_code}`}</p>{orders.find(o => o.id === r.order_id) && <p>Cliente: {orders.find(o => o.id === r.order_id)?.customer_name} · {orders.find(o => o.id === r.order_id)?.customer_phone}</p>}</div>
      <button type="button" className="button" aria-expanded={selected === r.id} aria-controls="rental-reservation-detail" onClick={() => openReservation(r.id)}>Abrir reserva</button>
    </article>; })}</div>
    {current && <div id="rental-reservation-detail" className="module-card" ref={detailRef} tabIndex={-1}><div className="module-row"><div><h3>{name(current.offer_id)} · Reserva {current.id.slice(0, 8)}</h3><p>{date(current.starts_at)} até {date(current.ends_at)} · {rentalSituationLabels[rentalSituation(current, now)]}</p></div><button type="button" className="button" onClick={() => setSelected('')}>Fechar detalhes</button></div>
      {current.order_id&&<RentalEventLogistics store={storeId} order={current.order_id} reservations={reservations.filter(r=>r.order_id===current.order_id).map(r=>({
        id:r.id, name:[name(r.offer_id),r.physical_unit_code].filter(Boolean).join(' · '), situation:rentalSituationLabels[rentalSituation(r, now)],
      }))} onOpenReservation={openReservation} command={command} busy={busy}/>}
      <ReservationForm key={JSON.stringify(current)} reservation={current} command={command} busy={busy} storeId={storeId} onOrder={onOrder} refresh={refresh} />
    </div>}
    {active&&<RentalCalendar key={storeId} store={storeId} assets={assets} reservations={reservations} name={name} open={openReservation} selectPeriod={(starts,ends)=>{changePeriod({starts,ends});
      setAvailabilityOpen(true);
      const disclosure = availabilityRef.current;
      if (!disclosure) return;
      disclosure.querySelector<HTMLButtonElement>('.vw-collapse__trigger')?.focus({ preventScroll: true });
      disclosure.scrollIntoView({block:'start'});}}/>}
    <SmoothCollapse className="rental-maintenance" variant="bare" title={`Equipamentos, unidades e manutenção (${assets.length})`}><p>Defina a quantidade de unidades iguais de cada brinquedo ou equipamento e gerencie bloqueios por manutenção.</p>{assets.map(a => <AssetForm key={`${a.offer_id}:${a.units ?? 1}:${a.maintenance}:${a.maintenance_notes}`} asset={a} name={name(a.offer_id)} storeId={storeId} command={command} busy={busy} />)}{!assets.length && <p>Cadastre uma oferta de aluguel na aba Catálogo para começar.</p>}</SmoothCollapse>
  </section>;
}

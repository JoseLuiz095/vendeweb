import { Banknote, CheckCircle2, Lock, Plus, Printer, Unlock } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import { loadCommercialSuite, syncCommercialSuiteFromServer, updateCommercialSuite, type CashRegisterSession } from '../../services/commercialSuiteStore';
import { summarizeCashSessionSales } from '../../utils/cashRegisterSummary';
import { currency } from '../../utils/format';
import { createId } from '../../utils/id';
import { openThermalPrintWindow } from '../../utils/thermalPrintHtml';

export default function CashRegisterTab() {
  const { settings, orders } = useStore();
  const { showToast } = useToast();
  const [suite, setSuite] = useState(() => loadCommercialSuite(settings.id));
  useEffect(() => {
    void syncCommercialSuiteFromServer(settings.id).then(setSuite);
  }, [settings.id]);
  const [openingFloat, setOpeningFloat] = useState('100');
  const [moveKind, setMoveKind] = useState<'supply' | 'bleed'>('bleed');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveNote, setMoveNote] = useState('');
  const [countedCash, setCountedCash] = useState('');
  const [closingNote, setClosingNote] = useState('');

  const session = suite.cashSession;

  const salesSummary = useMemo(() => {
    if (!session) return { pix: 0, cash: 0, card: 0, confirm: 0, creditReceived: 0, creditCount: 0, serviceOrdersReceived: 0, serviceOrdersCount: 0, total: 0, count: 0 };
    return summarizeCashSessionSales(orders, suite.creditAccounts || [], session.openedAt, session.closedAt, suite.serviceOrders || []);
  }, [orders, suite.creditAccounts, suite.serviceOrders, session]);

  const drawerExpectedCash = useMemo(() => {
    if (!session) return 0;
    const supplies = session.movements.filter((m) => m.kind === 'supply').reduce((s, m) => s + m.amount, 0);
    const bleeds = session.movements.filter((m) => m.kind === 'bleed').reduce((s, m) => s + m.amount, 0);
    return session.openingFloat + salesSummary.cash + supplies - bleeds;
  }, [session, salesSummary.cash]);

  const openCash = (e: FormEvent) => {
    e.preventDefault();
    const value = Math.max(0, Number(openingFloat.replace(',', '.')) || 0);
    const nextSession: CashRegisterSession = {
      id: createId(),
      status: 'open',
      openedAt: new Date().toISOString(),
      openingFloat: value,
      movements: [{ id: createId(), kind: 'opening', amount: value, note: 'Fundo de troco inicial', createdAt: new Date().toISOString() }],
    };
    const updated = updateCommercialSuite(settings.id, (cur) => ({ ...cur, cashSession: nextSession }));
    setSuite(updated);
    showToast('Caixa aberto com sucesso!', 'success');
  };

  const addMovement = (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const amount = Number(moveAmount.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0 || !moveNote.trim()) {
      showToast('Informe valor positivo e motivo.', 'error');
      return;
    }
    const updated = updateCommercialSuite(settings.id, (cur) => {
      if (!cur.cashSession) return cur;
      return {
        ...cur,
        cashSession: {
          ...cur.cashSession,
          movements: [
            ...cur.cashSession.movements,
            { id: createId(), kind: moveKind, amount, note: moveNote.trim(), createdAt: new Date().toISOString() },
          ],
        },
      };
    });
    setSuite(updated);
    setMoveAmount('');
    setMoveNote('');
    showToast(moveKind === 'supply' ? 'Suprimento registrado.' : 'Sangria registrada.', 'success');
  };

  const closeCash = (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const counted = Number(countedCash.replace(',', '.'));
    if (!Number.isFinite(counted) || counted < 0) {
      showToast('Informe o valor contado na gaveta.', 'error');
      return;
    }
    const closed: CashRegisterSession = {
      ...session,
      status: 'closed',
      closedAt: new Date().toISOString(),
      expectedByMethod: {
        pix: salesSummary.pix,
        cash: drawerExpectedCash,
        card: salesSummary.card,
        confirm: salesSummary.confirm,
      },
      countedCash: counted,
      difference: Math.round((counted - drawerExpectedCash) * 100) / 100,
      closingNote: closingNote.trim() || undefined,
    };
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      cashSession: null,
      cashHistory: [closed, ...cur.cashHistory].slice(0, 50),
    }));
    setSuite(updated);
    setCountedCash('');
    setClosingNote('');
    showToast('Caixa fechado e salvo no histórico!', 'success');
  };

  const printClosing = (s: CashRegisterSession) => {
    const html = `
      <div class="center bold">${settings.name}</div>
      <div class="center bold">FECHAMENTO DE CAIXA</div>
      <div class="hr"></div>
      <div>Abertura: ${new Date(s.openedAt).toLocaleString('pt-BR')}</div>
      ${s.closedAt ? `<div>Fechamento: ${new Date(s.closedAt).toLocaleString('pt-BR')}</div>` : ''}
      <div class="hr"></div>
      <div class="row"><span>Fundo de troco</span><span>${currency.format(s.openingFloat)}</span></div>
      <div class="row"><span>Esperado gaveta</span><span>${currency.format(s.expectedByMethod?.cash ?? drawerExpectedCash)}</span></div>
      ${s.countedCash != null ? `<div class="row"><span>Contado gaveta</span><span>${currency.format(s.countedCash)}</span></div>` : ''}
      ${s.difference != null ? `<div class="row bold"><span>Diferença</span><span>${currency.format(s.difference)}</span></div>` : ''}
      <div class="hr"></div>
      <div class="row"><span>PIX</span><span>${currency.format(s.expectedByMethod?.pix ?? salesSummary.pix)}</span></div>
      <div class="row"><span>Cartão</span><span>${currency.format(s.expectedByMethod?.card ?? salesSummary.card)}</span></div>
      <div class="row"><span>Crediário recebido</span><span>${currency.format(s.expectedByMethod?.credit ?? salesSummary.creditReceived)}</span></div>
      ${s.closingNote ? `<div class="hr"></div><div class="small">Obs: ${s.closingNote}</div>` : ''}
      <div class="cut">Conferência interna · VendeWeb</div>
    `;
    openThermalPrintWindow('Fechamento de Caixa', html, '80mm');
  };

  return (
    <div className="ops-stack">
      {!session ? (
        <form className="admin-card" onSubmit={openCash}>
          <div className="admin-card__header">
            <div>
              <span className="eyebrow">CAIXA DO DIA (GAVETA)</span>
              <h2>Abrir caixa do dia</h2>
              <p>Informe o fundo de troco inicial para controlar entradas, sangrias e conferência de gaveta.</p>
            </div>
            <Unlock size={22} />
          </div>
          <div className="form-grid">
            <label>
              Fundo de troco inicial (R$)
              <input type="number" step="0.01" min="0" required value={openingFloat} onChange={(e) => setOpeningFloat(e.target.value)} />
            </label>
          </div>
          <button type="submit" className="primary-button" style={{ marginTop: 10 }}>
            <Unlock size={16} />Abrir caixa agora
          </button>
        </form>
      ) : (
        <>
          <section className="admin-card">
            <div className="admin-card__header">
              <div>
                <span className="eyebrow">CAIXA ABERTO</span>
                <h2>Aberto em {new Date(session.openedAt).toLocaleString('pt-BR')}</h2>
              </div>
              <button type="button" className="secondary-button" onClick={() => printClosing(session)}>
                <Printer size={16} />Imprimir pré-fechamento
              </button>
            </div>

            <div className="ops-kpi-strip">
              <article className="ops-kpi-card is-info"><span>Fundo de troco</span><strong>{currency.format(session.openingFloat)}</strong></article>
              <article className="ops-kpi-card is-ok"><span>Esperado na gaveta</span><strong>{currency.format(drawerExpectedCash)}</strong></article>
              <article className="ops-kpi-card is-info"><span>PIX ({salesSummary.count} ped.)</span><strong>{currency.format(salesSummary.pix)}</strong></article>
              <article className="ops-kpi-card is-info"><span>Cartão</span><strong>{currency.format(salesSummary.card)}</strong></article>
              <article className="ops-kpi-card is-info"><span>Crediário ({salesSummary.creditCount} parc.)</span><strong>{currency.format(salesSummary.creditReceived)}</strong></article>
              <article className="ops-kpi-card is-info"><span>O.S. ({salesSummary.serviceOrdersCount})</span><strong>{currency.format(salesSummary.serviceOrdersReceived)}</strong></article>
            </div>

            <form className="form-grid" onSubmit={addMovement} style={{ marginTop: 12 }}>
              <label>
                Movimentação
                <select value={moveKind} onChange={(e) => setMoveKind(e.target.value as 'supply' | 'bleed')}>
                  <option value="bleed">Sangria (retirada da gaveta)</option>
                  <option value="supply">Suprimento (reforço de troco)</option>
                </select>
              </label>
              <label>
                Valor (R$)
                <input type="number" step="0.01" min="0.01" required value={moveAmount} onChange={(e) => setMoveAmount(e.target.value)} />
              </label>
              <label className="full">
                Motivo / Descrição
                <input required maxLength={120} value={moveNote} onChange={(e) => setMoveNote(e.target.value)} placeholder="Ex.: pagamento motoboy, reforço de moedas" />
              </label>
              <div>
                <button type="submit" className="secondary-button"><Plus size={16} />Registrar</button>
              </div>
            </form>
          </section>

          <form className="admin-card" onSubmit={closeCash}>
            <div className="admin-card__header">
              <div>
                <h2>Conferir gaveta e fechar caixa</h2>
                <p>Conte o dinheiro físico da gaveta e informe abaixo para apurar eventuais diferenças.</p>
              </div>
              <Lock size={20} />
            </div>
            <div className="form-grid">
              <label>
                Dinheiro contado na gaveta (R$)
                <input type="number" step="0.01" min="0" required value={countedCash} onChange={(e) => setCountedCash(e.target.value)} />
              </label>
              <label className="full">
                Observação de fechamento (opcional)
                <input maxLength={200} value={closingNote} onChange={(e) => setClosingNote(e.target.value)} placeholder="Ex.: tudo conferido" />
              </label>
            </div>
            <button type="submit" className="primary-button" style={{ marginTop: 10 }}>
              <CheckCircle2 size={16} />Confirmar fechamento do caixa
            </button>
          </form>
        </>
      )}

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Histórico de fechamentos</h2>
            <p>Últimos {suite.cashHistory.length} caixa(s) encerrado(s).</p>
          </div>
          <Banknote size={20} />
        </div>
        {suite.cashHistory.length === 0 ? (
          <p className="analytics-empty">Nenhum fechamento registrado ainda.</p>
        ) : (
          <div className="ops-stack">
            {suite.cashHistory.slice(0, 10).map((item) => (
              <article key={item.id} className="ops-alert-row">
                <div>
                  <strong>{new Date(item.closedAt || item.openedAt).toLocaleString('pt-BR')}</strong>
                  <p>
                    Esperado: {currency.format(item.expectedByMethod?.cash || 0)} · Contado: {currency.format(item.countedCash || 0)} · Diferença: {currency.format(item.difference || 0)}
                  </p>
                </div>
                <button type="button" className="secondary-button compact-button" onClick={() => printClosing(item)}>
                  <Printer size={14} />Imprimir
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

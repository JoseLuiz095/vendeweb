import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Plus, RefreshCw, Search, Wallet } from 'lucide-react';
import { financeApi } from '../services/financeApi';
import { useStore } from '../contexts/StoreContext';
import { planHasFeature } from '../utils/plan';
import type { FinancialCategory, FinancialEntry } from '../types';
import { currency } from '../utils/format';
import { officeFinance, plannedJobMargin } from './officeModel';
import type { PrintJob } from '../modules/printing3d';
import PrintingDialog from './PrintingDialog';
import PartnershipDrePanel from './PartnershipDrePanel';

export default function PrintingFinance({ jobs }: { jobs: PrintJob[] | undefined }) {
  const { settings, planUsage, orders } = useStore();
  const enabled = planHasFeature(planUsage.plan, 'finance');
  const [entries, setEntries] = useState<FinancialEntry[]>();
  const [categories, setCategories] = useState<FinancialCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  });
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settle, setSettle] = useState<FinancialEntry>();
  const [draft, setDraft] = useState({
    description: '',
    amount: '',
    direction: 'expense' as 'expense' | 'income',
    status: 'paid' as 'paid' | 'pending',
    date: new Date().toLocaleDateString('en-CA'),
    due: '',
    category: '',
    paymentMethod: '',
  });
  const lock = useRef(false);
  const version = useRef(0);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const v = ++version.current;
    setLoading(true);
    try {
      const [e, c] = await Promise.all([financeApi.listAllEntries(settings.id), financeApi.listCategories(settings.id)]);
      if (v === version.current) {
        setEntries(e);
        setCategories(c);
        setError('');
      }
    } catch (err) {
      if (v === version.current) {
        setEntries(undefined);
        setError((err as Error).message);
      }
    } finally {
      if (v === version.current) setLoading(false);
    }
  }, [settings.id, enabled]);

  useEffect(() => {
    void reload();
    return () => {
      ++version.current;
    };
  }, [reload]);

  if (!enabled)
    return (
      <div className="p3-empty">
        <Wallet aria-hidden="true" />
        <h2>Financeiro indisponível neste plano</h2>
        <p>Os pedidos e orçamentos continuam na oficina. Consulte seu plano para habilitar o financeiro.</p>
        <Link className="primary-button" to="/admin/plano">
          Ver meu plano
        </Link>
      </div>
    );

  const summary = entries ? officeFinance(entries, month) : null;
  const estimate = jobs ? plannedJobMargin(jobs) : null;
  const shown =
    summary?.entries.filter(
      (e) =>
        (filter === 'all' || (filter === 'pending' && e.status === 'pending') || filter === e.direction) &&
        (!query || [e.description, e.counterparty].some((t) => t?.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')))),
    ) || [];

  const totalCashVolume = summary ? Math.max(1, summary.income + summary.expense) : 1;
  const incomePct = summary ? Math.round((summary.income / totalCashVolume) * 100) : 0;
  const expensePct = summary ? Math.round((summary.expense / totalCashVolume) * 100) : 0;

  const save = async (fn: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
      setOpen(false);
      setSettle(undefined);
      setDraft((current) => ({ ...current, description: '', amount: '' }));
      setNotice('Lançamento confirmado.');
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <div className="p3-toolbar" data-tour="finance-toolbar">
        <label>
          Mês de referência
          <input type="month" required value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            setOpen(true);
            setError('');
          }}
        >
          <Plus size={17} aria-hidden="true" />
          Registrar entrada ou despesa
        </button>
        <button type="button" className="secondary-button" disabled={loading} onClick={() => void reload()}>
          <RefreshCw size={16} aria-hidden="true" />
          Atualizar
        </button>
        <Link className="secondary-button" to="/admin/financeiro?avancado=1">
          Documentos e análise detalhada
        </Link>
      </div>
      <PartnershipDrePanel storeId={settings.id} month={month} entries={entries} orders={orders} />
      {error && (
        <p role="alert" className="p3-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="p3-success">
          {notice}
        </p>
      )}
      {loading && <p role="status">Consultando os lançamentos da loja…</p>}
      <div className="p3-metrics" data-tour="finance-metrics">
        {[
          { label: 'Entrou no caixa', value: summary?.income, icon: ArrowDownLeft, tone: 'green' },
          { label: 'Saiu do caixa', value: summary?.expense, icon: ArrowUpRight, tone: 'amber' },
          { label: 'Resultado de caixa', value: summary?.result, icon: Wallet, tone: 'violet' },
          { label: 'Contas a pagar', value: summary?.pendingExpense, icon: Wallet, tone: 'neutral' },
        ].map(({ label, value, icon: Icon, tone }) => (
          <article className={'p3-metric ' + tone} key={label}>
            <Icon size={21} aria-hidden="true" />
            <span>{label}</span>
            <strong>{value == null ? '—' : currency.format(value)}</strong>
            <small>Lançamentos do mês selecionado</small>
          </article>
        ))}
      </div>

      {summary && (summary.income > 0 || summary.expense > 0) && (
        <div className="p3-panel p3-cash-bar-panel" aria-label="Proporção de entradas e saídas no mês">
          <div className="p3-row">
            <strong>Proporção do mês: {incomePct}% entradas · {expensePct}% saídas</strong>
            <span>Resultado: {currency.format(summary.result)}</span>
          </div>
          <div className="p3-composition-track">
            {incomePct > 0 && <span style={{ width: `${incomePct}%`, backgroundColor: '#16a34a' }} />}
            {expensePct > 0 && <span style={{ width: `${expensePct}%`, backgroundColor: '#d97706' }} />}
          </div>
        </div>
      )}

      <div className="p3-finance-note">
        <div>
          <span className="p3-eyebrow">PRODUÇÃO ≠ CAIXA</span>
          <h2>Não confunda preço com lucro</h2>
          <p>O caixa usa lançamentos confirmados. A estimativa dos lotes usa os custos informados e ainda depende de consumo, taxas e despesas reais.</p>
        </div>
        <div>
          <small>Lotes com preço e custo previstos</small>
          <strong>{estimate ? currency.format((estimate.revenue - estimate.cost) / 100) : '—'}</strong>
          <span>{estimate?.count ?? '—'} lotes originais · saldo estimado antes de taxas</span>
        </div>
      </div>

      <section className="p3-panel">
        <div className="p3-section-heading">
          <div>
            <h2>Movimentações da oficina</h2>
            <p>{summary ? 'A receber no mês: ' + currency.format(summary.pendingIncome) : 'Os valores aparecem após consultar o financeiro.'}</p>
          </div>
          <label className="p3-search">
            <Search size={17} aria-hidden="true" />
            <input
              aria-label="Buscar lançamento"
              placeholder="Descrição ou fornecedor"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <div className="p3-chips">
          {[
            ['all', 'Tudo'],
            ['income', 'Entradas'],
            ['expense', 'Despesas'],
            ['pending', 'Pendentes'],
          ].map(([id, label]) => (
            <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="p3-ledger">
          {shown.map((entry) => (
            <article key={entry.id}>
              <span className={'p3-ledger-icon ' + entry.direction}>
                {entry.direction === 'income' ? <ArrowDownLeft size={19} aria-hidden="true" /> : <ArrowUpRight size={19} aria-hidden="true" />}
              </span>
              <div>
                <strong>{entry.description}</strong>
                <p>
                  {entry.occurredOn.split('-').reverse().join('/')} ·{' '}
                  {entry.counterparty || categories.find((c) => c.id === entry.categoryId)?.name || 'Sem categoria'} ·{' '}
                  {entry.source === 'order' ? 'Receita de pedido' : entry.source === 'purchase' ? 'Compra de material' : 'Lançamento manual'}
                </p>
                {entry.orderId && <Link to="/admin/pedidos">Conferir pedido de origem</Link>}
              </div>
              <div>
                <strong>
                  {entry.direction === 'expense' ? '− ' : ''}
                  {currency.format(entry.amount)}
                </strong>
                <span className={'p3-badge ' + (entry.status === 'paid' ? 'is-green' : 'is-amber')}>
                  {entry.status === 'paid' ? 'Realizado' : 'Pendente'}
                </span>
                {entry.status === 'pending' && entry.direction === 'expense' && ['manual', 'purchase'].includes(entry.source) && (
                  <button type="button" className="p3-text-button" disabled={busy} onClick={() => setSettle(entry)}>
                    Registrar quitação
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
        {entries && !shown.length && (
          <div className="p3-empty">
            <p>Nenhum lançamento neste período e filtro.</p>
          </div>
        )}
      </section>

      {open && (
        <PrintingDialog title="Novo lançamento da oficina" busy={busy} close={() => setOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save(() =>
                financeApi.saveEntry({
                  storeId: settings.id,
                  description: draft.description,
                  amount: Number(draft.amount),
                  direction: draft.direction,
                  status: draft.status,
                  occurredOn: draft.date,
                  dueOn: draft.due || undefined,
                  categoryId: draft.category || undefined,
                  paymentMethod: draft.paymentMethod,
                  documentType: 'none',
                }),
              );
            }}
          >
            <div className="p3-form-grid">
              <label>
                Tipo
                <select
                  value={draft.direction}
                  onChange={(e) => setDraft({ ...draft, direction: e.target.value as 'income' | 'expense', category: '' })}
                >
                  <option value="expense">Despesa</option>
                  <option value="income">Outra entrada</option>
                </select>
              </label>
              <label>
                Valor (R$)
                <input
                  required
                  type="number"
                  min=".01"
                  step=".01"
                  value={draft.amount}
                  onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                />
              </label>
              <label>
                Data
                <input required type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
              </label>
              <label>
                Situação
                <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as 'paid' | 'pending' })}>
                  <option value="paid">Realizado</option>
                  <option value="pending">Pendente</option>
                </select>
              </label>
              <label>
                Categoria
                <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                  <option value="">Sem categoria</option>
                  {categories
                    .filter((c) => c.direction === 'both' || c.direction === draft.direction)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              {draft.status === 'pending' && (
                <label>
                  Vencimento
                  <input type="date" value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} />
                </label>
              )}
            </div>
            <label>
              Descrição
              <input
                required
                minLength={3}
                maxLength={300}
                placeholder="Ex.: manutenção do bico, embalagem ou energia"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
            </label>
            <p>
              Para uma compra de filamento, registre o recebimento em Materiais. Para receber uma venda, confira o pedido. Assim você evita
              lançamentos em duplicidade.
            </p>
            {error && (
              <p className="p3-error" role="alert">
                {error}
              </p>
            )}
            <button className="primary-button" disabled={busy}>
              Salvar lançamento
            </button>
          </form>
        </PrintingDialog>
      )}
      {settle && (
        <PrintingDialog title="Registrar quitação" busy={busy} close={() => setSettle(undefined)}>
          <h3>{settle.description}</h3>
          <p>{currency.format(settle.amount)} · Confirme somente após pagar esta despesa.</p>
          {error && (
            <p className="p3-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="primary-button"
            disabled={busy}
            onClick={() =>
              void save(() =>
                settle.source === 'purchase'
                  ? financeApi.markPurchasePaid(settings.id, settle.id)
                  : financeApi.saveEntry({ ...settle, status: 'paid', paidAt: new Date().toISOString() }),
              )
            }
          >
            Confirmar despesa paga
          </button>
        </PrintingDialog>
      )}
    </>
  );
}

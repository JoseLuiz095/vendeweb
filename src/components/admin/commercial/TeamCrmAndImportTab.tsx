import { Cake, Download, FileSpreadsheet, MessageCircle, Plus, RotateCcw, Search, StickyNote, Users } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useStore } from '../../../contexts/StoreContext';
import { useToast } from '../../../contexts/ToastContext';
import { loadCommercialSuite, saveCommercialSuite, syncCommercialSuiteFromServer, updateCommercialSuite } from '../../../services/commercialSuiteStore';
import { financeApi } from '../../../services/financeApi';
import { buildCustomer360Profiles, filterCustomer360Profiles } from '../../../utils/customer360';
import { currency } from '../../../utils/format';
import { createId } from '../../../utils/id';
import { parseSpreadsheetText } from '../../../utils/spreadsheetImport';
import { getWhatsAppUrl } from '../../../utils/whatsapp';

export default function TeamCrmAndImportTab() {
  const { settings, orders, dataMode } = useStore();
  const { showToast } = useToast();
  const [suite, setSuite] = useState(() => loadCommercialSuite(settings.id));
  useEffect(() => {
    void syncCommercialSuiteFromServer(settings.id).then(setSuite);
  }, [settings.id]);

  const [sellerName, setSellerName] = useState('');
  const [sellerPct, setSellerPct] = useState('5');
  const [noteText, setNoteText] = useState('');
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custBirth, setCustBirth] = useState('');
  const [csvRaw, setCsvRaw] = useState('');
  const [lastBatchId, setLastBatchId] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDueDay, setExpDueDay] = useState('10');
  const [customerSearch, setCustomerSearch] = useState('');

  const customer360List = useMemo(
    () =>
      filterCustomer360Profiles(
        buildCustomer360Profiles({
          orders,
          crmCustomers: suite.customers,
          serviceOrders: suite.serviceOrders,
          quotes: suite.quotes,
          creditAccounts: suite.creditAccounts,
          agenda: suite.agenda,
        }),
        customerSearch,
      ).slice(0, 12),
    [orders, suite.customers, suite.serviceOrders, suite.quotes, suite.creditAccounts, suite.agenda, customerSearch],
  );

  const currentMonth = new Date().getMonth() + 1;
  const birthdays = useMemo(
    () =>
      suite.customers.filter((c) => {
        if (!c.birthDate) return false;
        const m = Number(c.birthDate.split('-')[1]);
        return m === currentMonth;
      }),
    [suite.customers, currentMonth],
  );

  const addSeller = (e: FormEvent) => {
    e.preventDefault();
    const pct = Math.max(0, Math.min(100, Number(sellerPct.replace(',', '.')) || 0));
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      sellers: [...cur.sellers, { id: createId(), name: sellerName.trim(), commissionPercent: pct, active: true }],
    }));
    setSuite(updated);
    setSellerName('');
    showToast('Vendedor cadastrado!', 'success');
  };

  const addCustomer = (e: FormEvent) => {
    e.preventDefault();
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      customers: [...cur.customers, { id: createId(), name: custName.trim(), phone: custPhone.trim() || undefined, birthDate: custBirth || undefined }],
    }));
    setSuite(updated);
    setCustName('');
    setCustPhone('');
    setCustBirth('');
    showToast('Cliente salvo!', 'success');
  };

  const addNote = (e: FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      notes: [{ id: createId(), author: 'Equipe', text: noteText.trim(), createdAt: new Date().toISOString() }, ...cur.notes],
    }));
    setSuite(updated);
    setNoteText('');
  };

  const importCustomersCsv = () => {
    try {
      const parsed = parseSpreadsheetText(csvRaw);
      const batchId = createId();
      const imported = parsed.rows
        .map((r) => {
          const vals = Object.values(r.raw);
          const name = r.raw.nome || r.raw.Nome || r.raw.cliente || vals[0] || '';
          const phone = r.raw.telefone || r.raw.whatsapp || r.raw.Telefone || vals[1] || '';
          const birthDate = r.raw.nascimento || r.raw.aniversario || vals[2] || '';
          return name.trim() ? { id: createId(), name: name.trim(), phone: phone.trim() || undefined, birthDate: birthDate.trim() || undefined, importBatchId: batchId } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const updated = updateCommercialSuite(settings.id, (cur) => ({
        ...cur,
        customers: [...imported, ...cur.customers],
      }));
      setSuite(updated);
      setLastBatchId(batchId);
      setCsvRaw('');
      showToast(`${imported.length} cliente(s) importado(s)!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao importar planilha.', 'error');
    }
  };

  const undoImport = () => {
    if (!lastBatchId) return;
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      customers: cur.customers.filter((c) => c.importBatchId !== lastBatchId),
    }));
    setSuite(updated);
    setLastBatchId('');
    showToast('Última importação desfeita.', 'info');
  };

  const exportBackupJson = () => {
    const blob = new Blob([JSON.stringify(suite, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vendeweb-backup-${settings.slug || settings.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBackupJson = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Formato inválido');
      }
      saveCommercialSuite(settings.id, parsed as ReturnType<typeof loadCommercialSuite>);
      setSuite(loadCommercialSuite(settings.id));
      showToast('Backup restaurado!', 'success');
    } catch {
      showToast('Arquivo de backup inválido.', 'error');
    }
  };

  const addFixedExpense = (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(expAmount.replace(',', '.'));
    const dueDay = Math.max(1, Math.min(31, Math.trunc(Number(expDueDay) || 10)));
    if (!expDesc.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      fixedExpenses: [{ id: createId(), description: expDesc.trim(), amount, dueDay, active: true }, ...cur.fixedExpenses],
    }));
    setSuite(updated);
    setExpDesc('');
    setExpAmount('');
    showToast('Despesa fixa cadastrada!', 'success');
  };

  const launchFixedExpenseNow = async (exp: { id: string; description: string; amount: number; dueDay: number }) => {
    if (dataMode !== 'supabase') {
      showToast('Conecte ao Supabase para lançar no Financeiro.', 'info');
      return;
    }
    const today = new Date();
    const dueOn = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(Math.min(28, exp.dueDay)).padStart(2, '0')}`;
    try {
      await financeApi.saveEntry({
        storeId: settings.id,
        direction: 'expense',
        description: exp.description,
        amount: exp.amount,
        occurredOn: today.toISOString().slice(0, 10),
        dueOn,
        status: 'pending',
        documentType: 'other',
      });
      showToast(`Despesa "${exp.description}" lançada no Financeiro!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao lançar despesa.', 'error');
    }
  };

  return (
    <div className="ops-stack">
      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Vendedores e Comissões</h2>
            <p>Acompanhe vendas por vendedor no PDV Express.</p>
          </div>
          <Users size={20} />
        </div>
        <form className="form-grid" onSubmit={addSeller}>
          <label>Nome do vendedor *<input required value={sellerName} onChange={(e) => setSellerName(e.target.value)} /></label>
          <label>Comissão (%)<input type="number" step="0.1" min="0" max="100" value={sellerPct} onChange={(e) => setSellerPct(e.target.value)} /></label>
          <div><button type="submit" className="primary-button"><Plus size={16} />Cadastrar vendedor</button></div>
        </form>
        <div className="ops-stack" style={{ marginTop: 10 }}>
          {suite.sellers.map((s) => {
            const sales = suite.sellerSales.filter((x) => x.sellerId === s.id);
            const totalSold = sales.reduce((sum, x) => sum + x.total, 0);
            const totalComm = sales.reduce((sum, x) => sum + x.commissionAmount, 0);
            return (
              <div key={s.id} className="ops-alert-row">
                <span><strong>{s.name}</strong> ({s.commissionPercent}%) · {sales.length} venda(s)</span>
                <strong>Vendido: {currency.format(totalSold)} · Comissão: {currency.format(totalComm)}</strong>
              </div>
            );
          })}
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Clientes &amp; Aniversariantes do Mês ({birthdays.length})</h2>
          </div>
          <Cake size={20} />
        </div>
        <form className="form-grid" onSubmit={addCustomer}>
          <label>Nome *<input required value={custName} onChange={(e) => setCustName(e.target.value)} /></label>
          <label>WhatsApp<input value={custPhone} onChange={(e) => setCustPhone(e.target.value)} /></label>
          <label>Nascimento<input type="date" value={custBirth} onChange={(e) => setCustBirth(e.target.value)} /></label>
          <div><button type="submit" className="secondary-button"><Plus size={16} />Salvar cliente</button></div>
        </form>
        {birthdays.map((b) => (
          <div key={b.id} className="ops-alert-row" style={{ marginTop: 8 }}>
            <span>🎂 {b.name} ({b.birthDate})</span>
            {b.phone && (
              <a className="primary-button compact-button" href={getWhatsAppUrl(b.phone, `Parabéns ${b.name}! Desejamos muitas felicidades! Temos uma condição especial para você este mês na ${settings.name}.`)} target="_blank" rel="noreferrer">
                <MessageCircle size={14} />Dar parabéns
              </a>
            )}
          </div>
        ))}
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Importar Planilha (CSV / Excel colado) &amp; Backup</h2>
          </div>
          <FileSpreadsheet size={20} />
        </div>
        <textarea rows={4} value={csvRaw} onChange={(e) => setCsvRaw(e.target.value)} placeholder="Cole aqui linhas do Excel (Nome;Telefone;Nascimento)..." style={{ width: '100%' }} />
        <div className="ops-toolbar">
          <button type="button" className="primary-button" disabled={!csvRaw.trim()} onClick={importCustomersCsv}>Importar clientes</button>
          {lastBatchId && <button type="button" className="secondary-button" onClick={undoImport}><RotateCcw size={14} />Desfazer importação</button>}
          <button type="button" className="secondary-button" onClick={exportBackupJson}><Download size={14} />Exportar Backup JSON</button>
          <label className="secondary-button" style={{ cursor: 'pointer' }}>
            Restaurar Backup
            <input type="file" accept=".json" hidden onChange={(e) => void importBackupJson(e.target.files?.[0])} />
          </label>
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Despesas Fixas Mensais ({suite.fixedExpenses.length})</h2>
            <p>Cadastre aluguel, internet e contas fixas para lançar no Financeiro com 1 clique.</p>
          </div>
        </div>
        <form className="form-grid" onSubmit={addFixedExpense}>
          <label>Descrição *<input required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Ex.: Aluguel da loja" /></label>
          <label>Valor (R$) *<input required type="number" step="0.01" min="0.01" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} /></label>
          <label>Dia vencimento<input type="number" min={1} max={31} value={expDueDay} onChange={(e) => setExpDueDay(e.target.value)} /></label>
          <div><button type="submit" className="secondary-button"><Plus size={16} />Cadastrar despesa fixa</button></div>
        </form>
        <div className="ops-stack" style={{ marginTop: 8 }}>
          {suite.fixedExpenses.map((exp) => (
            <div key={exp.id} className="ops-alert-row">
              <span><strong>{exp.description}</strong> · Dia {exp.dueDay} · {currency.format(exp.amount)}</span>
              <button type="button" className="secondary-button compact-button" onClick={() => void launchFixedExpenseNow(exp)}>
                Lançar este mês no Financeiro
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Visão 360° de Clientes</h2>
            <p>Consolida pedidos, O.S., orçamentos, crediário e agenda sem mesclar homônimos sem telefone/documento.</p>
          </div>
          <Search size={20} />
        </div>
        <input
          type="search"
          value={customerSearch}
          onChange={(e) => setCustomerSearch(e.target.value)}
          placeholder="Buscar por nome, telefone ou CPF/CNPJ..."
          aria-label="Buscar cliente na visão 360"
          style={{ width: '100%', marginBottom: 10 }}
        />
        {customer360List.length === 0 ? (
          <p className="analytics-empty">Nenhum cliente encontrado para este filtro.</p>
        ) : (
          <div className="ops-stack">
            {customer360List.map((c) => {
              const waMessage = c.overdueCreditAmount > 0
                ? `Olá ${c.name}, tudo bem? Passando para lembrar da parcela em aberto de ${currency.format(c.overdueCreditAmount)} na ${settings.name}.`
                : `Olá ${c.name}, tudo bem? Aqui é da ${settings.name}. Posso te ajudar com um novo pedido ou atendimento?`;
              return (
                <article key={c.key} className="ops-alert-row">
                  <div>
                    <strong>{c.name}</strong>
                    {c.phone ? ` · ${c.phone}` : ''}
                    <p>
                      {c.ordersCount} pedido(s) ({currency.format(c.totalSpent)}) · {c.serviceOrdersCount} O.S. · {c.quotesCount} orçamento(s)
                      {c.openCreditAmount > 0 ? ` · Crediário aberto: ${currency.format(c.openCreditAmount)}` : ''}
                      {c.overdueCreditAmount > 0 ? ` (Vencido: ${currency.format(c.overdueCreditAmount)})` : ''}
                      {c.nextAgendaAt ? ` · Próx. agenda: ${new Date(c.nextAgendaAt).toLocaleDateString('pt-BR')}` : ''}
                    </p>
                  </div>
                  {c.phone && (
                    <a className="secondary-button compact-button" href={getWhatsAppUrl(c.phone, waMessage)} target="_blank" rel="noreferrer">
                      <MessageCircle size={14} />WhatsApp
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <h2>Mural de Anotações Internas</h2>
          <StickyNote size={20} />
        </div>
        <form onSubmit={addNote} style={{ display: 'flex', gap: 8 }}>
          <input value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Escreva um recado para a equipe..." style={{ flex: 1 }} />
          <button type="submit" className="secondary-button">Anotar</button>
        </form>
        <div className="ops-stack" style={{ marginTop: 8 }}>
          {suite.notes.slice(0, 10).map((n) => (
            <div key={n.id} className="ops-alert-row">
              <span>{n.text}</span>
              <small>{new Date(n.createdAt).toLocaleString('pt-BR')}</small>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

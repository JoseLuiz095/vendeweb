import { buildCreditInstallments } from '../../../utils/commercialCredit';
import CommercialCustomerLookup from './CommercialCustomerLookup';
import { CheckCircle2, CreditCard, MessageCircle, Plus, Printer } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useStore } from '../../../contexts/StoreContext';
import { useToast } from '../../../contexts/ToastContext';
import {
  loadCommercialSuite,
  nextSequentialCode,
  receiveCommercialOrigin,
  syncCommercialSuiteFromServer,
  updateCommercialSuite,
  type CreditAccount,
} from '../../../services/commercialSuiteStore';
import { currency } from '../../../utils/format';
import { createId } from '../../../utils/id';
import { buildCarneThermalHtml, openThermalPrintWindow } from '../../../utils/thermalPrintHtml';
import { getWhatsAppUrl } from '../../../utils/whatsapp';

export default function CreditAndCarneTab() {
  const { settings } = useStore();
  const { showToast } = useToast();
  const [suite, setSuite] = useState(() => loadCommercialSuite(settings.id));
  useEffect(() => {
    void syncCommercialSuiteFromServer(settings.id).then(setSuite);
  }, [settings.id]);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerDoc, setCustomerDoc] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [downPayment, setDownPayment] = useState('0');
  const [installmentsCount, setInstallmentsCount] = useState('3');
  const [firstDueDate, setFirstDueDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  });

  const summary = useMemo(() => {
    let pending = 0;
    let overdue = 0;
    const todayStr = new Date().toISOString().slice(0, 10);
    for (const acc of suite.creditAccounts) {
      for (const inst of acc.installments) {
        if (inst.status === 'pending') {
          pending += inst.amount;
          if (inst.dueDate < todayStr) overdue += inst.amount;
        }
      }
    }
    return { pending, overdue };
  }, [suite.creditAccounts]);

  const createContract = (e: FormEvent) => {
    e.preventDefault();
    const total = Number(totalAmount.replace(',', '.'));
    const down = Math.max(0, Number(downPayment.replace(',', '.')) || 0);
    const count = Math.max(1, Math.min(36, Math.trunc(Number(installmentsCount) || 1)));
    if (!Number.isFinite(total) || total <= 0 || down > total) {
      showToast('Confira o valor total e a entrada.', 'error');
      return;
    }

    let installments: CreditAccount['installments'];
    try {
      installments = buildCreditInstallments(total, down, count, firstDueDate);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Confira os dados do parcelamento.', 'error');
      return;
    }
    const contract: CreditAccount = {
      id: createId(),
      contractNumber: nextSequentialCode('CR-', suite.creditAccounts.length),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined,
      customerDoc: customerDoc.trim() || undefined,
      totalAmount: total,
      downPayment: down,
      installments,
      createdAt: new Date().toISOString(),
    };

    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      creditAccounts: [contract, ...cur.creditAccounts],
    }));
    setSuite(updated);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerDoc('');
    setTotalAmount('');
    showToast(`Crediário ${contract.contractNumber} criado!`, 'success');
  };

  const [payingKey, setPayingKey] = useState('');
  const [receiveMethod, setReceiveMethod] = useState<'pix' | 'cash' | 'card'>('pix');

  const payInstallment = async (accountId: string, instNumber: number, amount: number) => {
    const key = `${accountId}:${instNumber}`;
    if (payingKey === key) return;
    setPayingKey(key);
    try {
      const result = await receiveCommercialOrigin(settings.id, {
        originKind: 'credit_installment',
        originId: accountId,
        installmentNumber: instNumber,
        amount,
        method: receiveMethod,
      });
      setSuite(result.suite);
      showToast(
        result.idempotent
          ? `Parcela ${instNumber} já estava registrada como paga.`
          : `Parcela ${instNumber} baixada e lançada no Financeiro!`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Não foi possível registrar o pagamento da parcela.', 'error');
    } finally {
      setPayingKey('');
    }
  };

  const printCarne = (acc: CreditAccount) => {
    const html = buildCarneThermalHtml({
      storeName: settings.name,
      customerName: acc.customerName,
      customerDoc: acc.customerDoc,
      contractNumber: acc.contractNumber,
      totalAmount: acc.totalAmount,
      downPayment: acc.downPayment,
      installments: acc.installments.map((i) => ({
        number: i.number,
        dueDate: new Date(`${i.dueDate}T12:00:00`).toLocaleDateString('pt-BR'),
        amount: i.amount,
        status: i.status === 'paid' ? 'PAGA' : 'ABERTA',
      })),
    });
    openThermalPrintWindow(`Carnê ${acc.contractNumber}`, html, '80mm');
  };

  return (
    <div className="ops-stack">
      <div className="ops-kpi-strip">
        <article className="ops-kpi-card is-info"><span>Total a receber</span><strong>{currency.format(summary.pending)}</strong></article>
        <article className={`ops-kpi-card ${summary.overdue > 0 ? 'is-danger' : 'is-ok'}`}><span>Em atraso</span><strong>{currency.format(summary.overdue)}</strong></article>
      </div>

      <form className="admin-card" onSubmit={createContract}>
        <div className="admin-card__header">
          <div>
            <span className="eyebrow">CREDIÁRIO PRÓPRIO &amp; CARNÊ</span>
            <h2>Novo parcelamento</h2>
          </div>
          <CreditCard size={20} />
        </div>
        <div className="form-grid">
          <CommercialCustomerLookup key={settings.id} suite={suite} onSelect={c => { setCustomerName(c.name); setCustomerPhone(c.phone || ""); setCustomerDoc(c.doc || ""); }} />
          <label>Cliente *<input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></label>
          <label>WhatsApp<input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} /></label>
          <label>CPF / Doc<input value={customerDoc} onChange={(e) => setCustomerDoc(e.target.value)} /></label>
          <label>Valor total (R$) *<input type="number" step="0.01" min="0.01" required value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} /></label>
          <label>Entrada (R$)<input type="number" step="0.01" min="0" value={downPayment} onChange={(e) => setDownPayment(e.target.value)} /></label>
          <label>Parcelas<input type="number" min="1" max="36" value={installmentsCount} onChange={(e) => setInstallmentsCount(e.target.value)} /></label>
          <label>1º vencimento<input type="date" required value={firstDueDate} onChange={(e) => setFirstDueDate(e.target.value)} /></label>
        </div>
        <button type="submit" className="primary-button" style={{ marginTop: 10 }}>
          <Plus size={16} />Gerar crediário e carnê
        </button>
      </form>

      <section className="admin-card">
        <h2>Contratos de Crediário ({suite.creditAccounts.length})</h2>
        {suite.creditAccounts.length === 0 ? (
          <p className="analytics-empty">Nenhum contrato de crediário cadastrado.</p>
        ) : (
          <div className="ops-stack">
            {suite.creditAccounts.map((acc) => (
              <article key={acc.id} className="admin-card" style={{ margin: 0 }}>
                <div className="admin-card__header">
                  <div>
                    <strong>{acc.contractNumber} · {acc.customerName}</strong>
                    <p>Total: {currency.format(acc.totalAmount)} · Entrada: {currency.format(acc.downPayment)}</p>
                  </div>
                  <button type="button" className="secondary-button compact-button" onClick={() => printCarne(acc)}>
                    <Printer size={14} />Imprimir Carnê
                  </button>
                </div>
                <div className="ops-stack" style={{ marginTop: 8 }}>
                  {acc.installments.map((inst) => (
                    <div key={inst.number} className="ops-alert-row">
                      <span>
                        Parcela {inst.number}/{acc.installments.length} · Venc: {new Date(`${inst.dueDate}T12:00:00`).toLocaleDateString('pt-BR')} · <strong>{currency.format(inst.amount)}</strong>
                      </span>
                      <div className="ops-toolbar" style={{ margin: 0 }}>
                        {inst.status === 'pending' ? (
                          <>
                            <select
                              aria-label={`Forma de pagamento parcela ${inst.number}`}
                              value={receiveMethod}
                              onChange={(e) => setReceiveMethod(e.target.value as 'pix' | 'cash' | 'card')}
                            >
                              <option value="pix">PIX</option>
                              <option value="cash">Dinheiro</option>
                              <option value="card">Cartão</option>
                            </select>
                            <button
                              type="button"
                              className="primary-button compact-button"
                              disabled={payingKey === `${acc.id}:${inst.number}`}
                              onClick={() => void payInstallment(acc.id, inst.number, inst.amount)}
                            >
                              <CheckCircle2 size={14} />{payingKey === `${acc.id}:${inst.number}` ? 'Registrando...' : 'Receber'}
                            </button>
                            {acc.customerPhone && (
                              <a
                                className="secondary-button compact-button"
                                href={getWhatsAppUrl(acc.customerPhone, `Olá ${acc.customerName}! Lembrando da parcela ${inst.number}/${acc.installments.length} (${currency.format(inst.amount)}) com vencimento em ${new Date(`${inst.dueDate}T12:00:00`).toLocaleDateString('pt-BR')}.`)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <MessageCircle size={14} />Lembrar
                              </a>
                            )}
                          </>
                        ) : (
                          <span className="ops-pill is-ok">Paga</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

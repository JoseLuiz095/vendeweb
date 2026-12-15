import { FileText, MessageCircle, Plus, Printer, Search, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useStore } from '../../../contexts/StoreContext';
import { useToast } from '../../../contexts/ToastContext';
import {
  loadCommercialSuite,
  nextSequentialCode,
  syncCommercialSuiteFromServer,
  updateCommercialSuite,
  type ServiceOrder,
  type ServiceOrderStatus,
} from '../../../services/commercialSuiteStore';
import { downloadPdfBlob, generateCommercialPdfBlob } from '../../../utils/commercialDocumentPdf';
import { currency } from '../../../utils/format';
import { createId } from '../../../utils/id';
import { buildServiceOrderThermalHtml, openThermalPrintWindow } from '../../../utils/thermalPrintHtml';
import { getWhatsAppUrl } from '../../../utils/whatsapp';

const OS_STATUS_FLOW: Array<{ id: ServiceOrderStatus; label: string }> = [
  { id: 'received', label: 'Recebido' },
  { id: 'analyzing', label: 'Em análise' },
  { id: 'awaiting_part', label: 'Aguardando peça' },
  { id: 'repairing', label: 'Em conserto' },
  { id: 'ready', label: 'Pronto' },
  { id: 'delivered', label: 'Entregue' },
];

export default function ServiceOrdersTab() {
  const { settings } = useStore();
  const { showToast } = useToast();
  const [suite, setSuite] = useState(() => loadCommercialSuite(settings.id));
  useEffect(() => {
    void syncCommercialSuiteFromServer(settings.id).then(setSuite);
  }, [settings.id]);
  const [query, setQuery] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerDoc, setCustomerDoc] = useState('');
  const [equipment, setEquipment] = useState('');
  const [imeiOrSerial, setImeiOrSerial] = useState('');
  const [defect, setDefect] = useState('');
  const [laborCost, setLaborCost] = useState('120');
  const [warrantyDays, setWarrantyDays] = useState('90');

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR');
    if (!q) return suite.serviceOrders;
    return suite.serviceOrders.filter((os) =>
      `${os.number} ${os.customerName} ${os.customerDoc || ''} ${os.imeiOrSerial || ''} ${os.equipment}`
        .toLocaleLowerCase('pt-BR')
        .includes(q),
    );
  }, [suite.serviceOrders, query]);

  const createOs = (e: FormEvent) => {
    e.preventDefault();
    const labor = Math.max(0, Number(laborCost.replace(',', '.')) || 0);
    const now = new Date().toISOString();
    const os: ServiceOrder = {
      id: createId(),
      number: nextSequentialCode('OS-', suite.serviceOrders.length),
      status: 'received',
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined,
      customerDoc: customerDoc.trim() || undefined,
      equipment: equipment.trim(),
      imeiOrSerial: imeiOrSerial.trim() || undefined,
      defect: defect.trim(),
      items: [],
      laborCost: labor,
      discount: 0,
      total: labor,
      warrantyDays: Math.max(0, Math.trunc(Number(warrantyDays) || 90)),
      createdAt: now,
      updatedAt: now,
    };
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      serviceOrders: [os, ...cur.serviceOrders],
    }));
    setSuite(updated);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerDoc('');
    setEquipment('');
    setImeiOrSerial('');
    setDefect('');
    showToast(`Ordem de Serviço ${os.number} aberta!`, 'success');
  };

  const setStatus = (id: string, status: ServiceOrderStatus) => {
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      serviceOrders: cur.serviceOrders.map((os) =>
        os.id === id
          ? {
              ...os,
              status,
              deliveredAt: status === 'delivered' ? new Date().toISOString() : os.deliveredAt,
              updatedAt: new Date().toISOString(),
            }
          : os,
      ),
    }));
    setSuite(updated);
    showToast('Status da O.S. atualizado.', 'success');
  };

  const printThermal = (os: ServiceOrder) => {
    const label = OS_STATUS_FLOW.find((s) => s.id === os.status)?.label || os.status;
    const html = buildServiceOrderThermalHtml({
      storeName: settings.name,
      storePhone: settings.whatsapp,
      osNumber: os.number,
      createdAt: new Date(os.createdAt).toLocaleString('pt-BR'),
      statusLabel: label,
      customerName: os.customerName,
      customerPhone: os.customerPhone,
      equipment: os.equipment,
      imeiOrSerial: os.imeiOrSerial,
      defect: os.defect,
      diagnosis: os.diagnosis,
      items: os.items.map((i) => ({ name: i.name, quantity: i.quantity, total: i.quantity * i.unitPrice })),
      laborCost: os.laborCost,
      discount: os.discount,
      total: os.total,
      warrantyDays: os.warrantyDays,
    });
    openThermalPrintWindow(`O.S. ${os.number}`, html, '80mm');
  };

  const exportPdf = async (os: ServiceOrder) => {
    const blob = await generateCommercialPdfBlob({
      kind: 'ORDEM DE SERVIÇO',
      documentNumber: os.number,
      issuedAt: new Date(os.createdAt).toLocaleDateString('pt-BR'),
      storeName: settings.name,
      storePhone: settings.whatsapp,
      storeCity: settings.city,
      primaryColor: settings.visualTheme.primaryColor,
      customerName: os.customerName,
      customerPhone: os.customerPhone,
      items: [
        { name: `Serviço / Mão de obra · ${os.equipment}`, details: `Defeito: ${os.defect}`, quantity: 1, unitPrice: os.laborCost, total: os.laborCost },
        ...os.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: i.unitPrice, total: i.quantity * i.unitPrice })),
      ],
      subtotal: os.total,
      discount: os.discount,
      total: os.total,
      warrantyText: `${os.warrantyDays} dias após a entrega`,
      pixConfig: {
        enabled: settings.pixEnabled,
        receiptMode: settings.pixReceiptMode,
        copyPaste: settings.pixCopyPaste,
        key: settings.pixKey,
        receiver: settings.pixReceiver,
        city: settings.city,
      },
    });
    downloadPdfBlob(blob, `os-${os.number}.pdf`);
  };

  return (
    <div className="ops-stack">
      <form className="admin-card" onSubmit={createOs}>
        <div className="admin-card__header">
          <div>
            <span className="eyebrow">ASSISTÊNCIA TÉCNICA · FLUXSON</span>
            <h2>Nova Ordem de Serviço (O.S.)</h2>
          </div>
          <Wrench size={20} />
        </div>
        <div className="form-grid">
          <label>Cliente *<input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></label>
          <label>WhatsApp<input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="(27) 99999-9999" /></label>
          <label>CPF / Documento<input value={customerDoc} onChange={(e) => setCustomerDoc(e.target.value)} /></label>
          <label>Equipamento / Aparelho *<input required value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder="Ex.: iPhone 13, Notebook Dell" /></label>
          <label>IMEI / Nº de Série<input value={imeiOrSerial} onChange={(e) => setImeiOrSerial(e.target.value)} /></label>
          <label>Mão de obra (R$)<input type="number" step="0.01" min="0" value={laborCost} onChange={(e) => setLaborCost(e.target.value)} /></label>
          <label>Garantia (dias)<input type="number" min="0" value={warrantyDays} onChange={(e) => setWarrantyDays(e.target.value)} /></label>
          <label className="full">Defeito relatado *<textarea required rows={2} value={defect} onChange={(e) => setDefect(e.target.value)} /></label>
        </div>
        <button type="submit" className="primary-button" style={{ marginTop: 10 }}>
          <Plus size={16} />Abrir Ordem de Serviço
        </button>
      </form>

      <section className="admin-card">
        <div className="admin-card__header">
          <h2>Ordens de Serviço ({filtered.length})</h2>
          <label className="counter-period-search">
            <Search size={16} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por O.S., IMEI, CPF ou cliente..." />
          </label>
        </div>

        {filtered.length === 0 ? (
          <p className="analytics-empty">Nenhuma O.S. encontrada.</p>
        ) : (
          <div className="ops-stack">
            {filtered.map((os) => {
              const statusLabel = OS_STATUS_FLOW.find((s) => s.id === os.status)?.label || os.status;
              return (
                <article key={os.id} className="admin-card" style={{ margin: 0 }}>
                  <div className="admin-card__header">
                    <div>
                      <strong>{os.number} · {os.equipment}</strong>
                      <p>{os.customerName} {os.imeiOrSerial ? `· IMEI/Série: ${os.imeiOrSerial}` : ''} · {currency.format(os.total)}</p>
                    </div>
                    <span className="ops-pill is-info">{statusLabel}</span>
                  </div>
                  <div className="ops-toolbar" style={{ margin: '8px 0' }}>
                    {OS_STATUS_FLOW.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={os.status === st.id ? 'primary-button compact-button' : 'secondary-button compact-button'}
                        onClick={() => setStatus(os.id, st.id)}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  <div className="ops-toolbar" style={{ margin: 0 }}>
                    <button type="button" className="secondary-button compact-button" onClick={() => printThermal(os)}>
                      <Printer size={14} />Térmica 80mm
                    </button>
                    <button type="button" className="secondary-button compact-button" onClick={() => void exportPdf(os)}>
                      <FileText size={14} />PDF + PIX
                    </button>
                    {os.customerPhone && (
                      <a
                        className="secondary-button compact-button"
                        href={getWhatsAppUrl(os.customerPhone, `Olá ${os.customerName}! Sua O.S. ${os.number} (${os.equipment}) está com status: *${statusLabel}*. Valor: ${currency.format(os.total)}.`)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle size={14} />Avisar WhatsApp
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

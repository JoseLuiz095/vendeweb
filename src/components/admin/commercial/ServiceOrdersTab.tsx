import { Link, useSearchParams } from 'react-router-dom';
import { getBusinessSegment } from '../../../segments/businessSegments';
import CommercialCustomerLookup from './CommercialCustomerLookup';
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
import QRCode from 'qrcode';
import { buildPixPayloadWithAmount } from '../../../utils/pix';
import { buildServiceOrderThermalHtml, openThermalPrintWindow } from '../../../utils/thermalPrintHtml';
import { getWhatsAppUrl } from '../../../utils/whatsapp';

const SERVICE_STAGES: Array<{ id: ServiceOrderStatus; label: string }> = [
  { id: 'received', label: 'A iniciar' },
  { id: 'repairing', label: 'Em execução' },
  { id: 'ready', label: 'Pronto para entrega' },
  { id: 'delivered', label: 'Entregue' },
];

const OS_STATUS_FLOW: Array<{ id: ServiceOrderStatus; label: string }> = [
  { id: 'received', label: 'Recebido' },
  { id: 'analyzing', label: 'Em análise' },
  { id: 'awaiting_part', label: 'Aguardando peça' },
  { id: 'repairing', label: 'Em conserto' },
  { id: 'ready', label: 'Pronto' },
  { id: 'delivered', label: 'Entregue' },
];

export default function ServiceOrdersTab() {
  const { settings, products } = useStore();
  const { showToast } = useToast();
  const [suite, setSuite] = useState(() => loadCommercialSuite(settings.id));
  useEffect(() => {
    void syncCommercialSuiteFromServer(settings.id).then(setSuite);
  }, [settings.id]);
  const [params] = useSearchParams();
  const isServices = getBusinessSegment(settings.visualTheme).id === 'services';
  const [query, setQuery] = useState(() => params.get('ordem') ?? '');
  const [responsible,setResponsible]=useState('');
  const [deadline,setDeadline]=useState('all');
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const nextWeek=new Date(new Date(today+'T12:00:00-03:00').getTime()+6*86400000).toISOString().slice(0,10);
  const responsibleNames=useMemo(()=>[...new Set(suite.serviceOrders.map(order=>order.responsible?.trim()).filter((name):name is string=>Boolean(name)))].sort((a,b)=>a.localeCompare(b,'pt-BR')),[suite.serviceOrders]);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerDoc, setCustomerDoc] = useState('');
  const [equipment, setEquipment] = useState('');
  const [imeiOrSerial, setImeiOrSerial] = useState('');
  const [devicePassword, setDevicePassword] = useState('');
  const [accessoriesLeft, setAccessoriesLeft] = useState('');
  const [defect, setDefect] = useState('');
  const [laborCost, setLaborCost] = useState('120');
  const [warrantyDays, setWarrantyDays] = useState('90');
  const [partProductIdByOs, setPartProductIdByOs] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR');
    const rows=suite.serviceOrders.filter(os=>{
      const matches=`${os.number} ${os.customerName} ${os.customerDoc || ''} ${os.imeiOrSerial || ''} ${os.equipment}`.toLocaleLowerCase('pt-BR').includes(q);
      if(!matches||!isServices)return matches;
      if(responsible&&os.responsible?.trim()!==responsible)return false;
      if(deadline==='all')return true;
      if(os.status==='delivered'||os.status==='cancelled')return false;
      if(deadline==='undated')return !os.serviceDueDate;
      if(!os.serviceDueDate)return false;
      if(deadline==='late')return os.serviceDueDate<today;
      return os.serviceDueDate>=today&&os.serviceDueDate<=nextWeek;
    });
    return isServices&&deadline!=='all'?rows.sort((a,b)=>(a.serviceDueDate||'').localeCompare(b.serviceDueDate||'')):rows;
  }, [suite.serviceOrders, query, isServices, responsible, deadline, today, nextWeek]);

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
      devicePassword: devicePassword.trim() || undefined,
      accessoriesLeft: accessoriesLeft.trim() || undefined,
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
    setDevicePassword('');
    setAccessoriesLeft('');
    setDefect('');
    showToast(`Ordem de Serviço ${os.number} aberta!`, 'success');
  };

  const addPartToOs = (osId: string) => {
    const prodId = partProductIdByOs[osId];
    const prod = products.find((p) => p.id === prodId && p.storeId === settings.id);
    if (!prod) return;
    const price = prod.promotionalPrice ?? prod.price;
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      serviceOrders: cur.serviceOrders.map((os) => {
        if (os.id !== osId) return os;
        const nextItems = [...os.items, { productId: prod.id, name: prod.name, quantity: 1, unitPrice: price }];
        const itemsTotal = nextItems.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
        return {
          ...os,
          items: nextItems,
          total: Math.max(0, Math.round((os.laborCost + itemsTotal - os.discount) * 100) / 100),
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
    setSuite(updated);
    setPartProductIdByOs((c) => ({ ...c, [osId]: '' }));
    showToast(`Peça ${prod.name} adicionada à O.S.`, 'success');
  };

  const updateDiagnosis = (osId: string, diagnosis: string) => {
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      serviceOrders: cur.serviceOrders.map((os) => (os.id === osId ? { ...os, diagnosis, updatedAt: new Date().toISOString() } : os)),
    }));
    setSuite(updated);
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

  const toggleChecklist = (id: string, key: keyof NonNullable<ServiceOrder['checklist']>) => {
    const updated = updateCommercialSuite(settings.id, (current) => ({
      ...current,
      serviceOrders: current.serviceOrders.map((order) => order.id === id && order.checklist ? {
        ...order,
        checklist: { ...order.checklist, [key]: !order.checklist[key] },
        updatedAt: new Date().toISOString(),
      } : order),
    }));
    setSuite(updated);
  };

  const printThermal = async (os: ServiceOrder) => {
    const label = OS_STATUS_FLOW.find((s) => s.id === os.status)?.label || os.status;
    let pixQrDataUrl: string | undefined;
    if (settings.pixEnabled && os.total > 0) {
      try {
        const payload = buildPixPayloadWithAmount({
          receiptMode: settings.pixReceiptMode,
          copyPaste: settings.pixCopyPaste,
          key: settings.pixKey,
          receiver: settings.pixReceiver || settings.name,
          city: settings.city || 'Brasil',
          amount: os.total,
          txid: os.number.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'OS',
        });
        pixQrDataUrl = await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 1, width: 200 });
      } catch {
        /* segue sem QR caso PIX não esteja completo */
      }
    }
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
      pixQrDataUrl,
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
          <CommercialCustomerLookup key={settings.id} suite={suite} onSelect={c => { setCustomerName(c.name); setCustomerPhone(c.phone || ""); setCustomerDoc(c.doc || ""); }} />
          <label>Cliente *<input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></label>
          <label>WhatsApp<input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="(27) 99999-9999" /></label>
          <label>CPF / Documento<input value={customerDoc} onChange={(e) => setCustomerDoc(e.target.value)} /></label>
          <label>Equipamento / Aparelho *<input required value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder="Ex.: iPhone 13, Notebook Dell" /></label>
          <label>IMEI / Nº de Série<input value={imeiOrSerial} onChange={(e) => setImeiOrSerial(e.target.value)} /></label>
          <label>Senha / Padrão <span className="optional-label">opcional</span><input value={devicePassword} onChange={(e) => setDevicePassword(e.target.value)} placeholder="Ex.: 1234" /></label>
          <label>Acessórios deixados <span className="optional-label">opcional</span><input value={accessoriesLeft} onChange={(e) => setAccessoriesLeft(e.target.value)} placeholder="Ex.: Carregador, capa" /></label>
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

        {isServices&&<div className="form-grid">
          <label>Responsável<select aria-label="Filtrar responsável" value={responsible} onChange={e=>setResponsible(e.target.value)}><option value="">Todos</option>{responsibleNames.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
          <label>Prazo de execução<select aria-label="Prazo de execução" value={deadline} onChange={e=>setDeadline(e.target.value)}><option value="all">Todos, inclusive concluídos</option><option value="late">Atrasadas</option><option value="next">Próximos 7 dias</option><option value="undated">Em aberto sem prazo</option></select></label>
        </div>}
        {filtered.length === 0 ? (
          <p className="analytics-empty">Nenhuma O.S. encontrada.</p>
        ) : (
          <div className="ops-stack">
            {filtered.map((os) => {
              const accepted = suite.quotes.find((quote) => quote.id === os.acceptedQuoteId);
              const stages = os.acceptedQuoteId ? SERVICE_STAGES : OS_STATUS_FLOW;
              const statusLabel = stages.find((s) => s.id === os.status)?.label || os.status;
              return (
                <article key={os.id} className="admin-card" style={{ margin: 0 }}>
                  <div className="admin-card__header">
                    <div>
                      <strong>{os.number} · {os.equipment}</strong>
                      <p>{os.customerName} {os.imeiOrSerial ? `· IMEI/Série: ${os.imeiOrSerial}` : ''} · {currency.format(os.total)}</p>
                    </div>
                    <span className="ops-pill is-info">{statusLabel}</span>
                    {isServices&&os.serviceDueDate&&os.serviceDueDate<today&&!['delivered','cancelled'].includes(os.status)&&<span className="ops-pill">Prazo vencido</span>}
                  </div>
                  {isServices && accepted && <div className="ops-stack">
                    <p>Proposta {accepted.number} · Responsável: {os.responsible} · Entrega prevista: {os.serviceDueDate?.split('-').reverse().join('/')}</p>
                    <ul>{accepted.items.map((item, index) => <li key={index}>{item.quantity} × {item.name}{item.details && ` · ${item.details}`}</li>)}</ul>
                    {os.checklist && <fieldset className="form-grid">
                      <legend>Checklist de execução</legend>
                      {([
                        ['scope', 'Conferir escopo e materiais'],
                        ['execution', 'Executar e revisar o serviço'],
                        ['delivery', 'Conferir entrega com o cliente'],
                      ] as const).map(([key, label]) => <label key={key}>
                        <input type="checkbox" checked={os.checklist?.[key] ?? false} onChange={() => toggleChecklist(os.id, key)} />
                        {label}
                      </label>)}
                    </fieldset>}
                    {os.status !== 'delivered' && <Link to={`?aba=orcamentos&revisao=${encodeURIComponent(accepted.id)}`}>Criar aditivo de escopo</Link>}
                  </div>}
                  <div className="ops-toolbar" style={{ margin: '8px 0' }}>
                    {stages.map((st) => (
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
                  <div className="form-grid" style={{ margin: '8px 0' }}>
                    <label>
                      Laudo técnico
                      <input value={os.diagnosis || ''} onChange={(e) => updateDiagnosis(os.id, e.target.value)} placeholder="Descreva o diagnóstico técnico..." />
                    </label>
                    {!os.acceptedQuoteId && <label>
                      Adicionar peça do catálogo
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select value={partProductIdByOs[os.id] || ''} onChange={(e) => setPartProductIdByOs((c) => ({ ...c, [os.id]: e.target.value }))}>
                          <option value="">Selecione...</option>
                          {products.filter((p) => p.storeId === settings.id && p.active).map((p) => (
                            <option key={p.id} value={p.id}>{p.name} · {currency.format(p.promotionalPrice ?? p.price)}</option>
                          ))}
                        </select>
                        <button type="button" className="secondary-button compact-button" disabled={!partProductIdByOs[os.id]} onClick={() => addPartToOs(os.id)}>+ Peça</button>
                      </div>
                    </label>}
                  </div>
                  <div className="ops-toolbar" style={{ margin: 0 }}>
                    <button type="button" className="secondary-button compact-button" onClick={() => void printThermal(os)}>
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

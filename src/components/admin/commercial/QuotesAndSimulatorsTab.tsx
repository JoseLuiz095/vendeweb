import { Link, useSearchParams } from 'react-router-dom';
import { getBusinessSegment } from '../../../segments/businessSegments';
import CommercialCustomerLookup from './CommercialCustomerLookup';
import { Calculator, CheckCircle2, FileText, MessageCircle, Plus, Ruler } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useStore } from '../../../contexts/StoreContext';
import { useToast } from '../../../contexts/ToastContext';
import {
  acceptServiceQuote,
  useCommercialSuite,
  nextSequentialCode,
  type CommercialQuote,
  type ServiceOrder,
} from '../../../services/commercialSuiteStore';
import { financeApi } from '../../../services/financeApi';
import {
  ESQUADRIA_TYPOLOGIES,
  calculateEsquadriaQuote,
  calculateGlassQuote,
  type EsquadriaTypologyId,
} from '../../../utils/cutPlanCalculator';
import { downloadPdfBlob, generateCommercialPdfBlob } from '../../../utils/commercialDocumentPdf';
import { currency } from '../../../utils/format';
import { createId } from '../../../utils/id';
import { getWhatsAppUrl } from '../../../utils/whatsapp';

export default function QuotesAndSimulatorsTab() {
  const { settings, products, dataMode, createManualOrder } = useStore();
  const { showToast } = useToast();
  const [suite, updateSuite] = useCommercialSuite(settings.id);
  const [params, setParams] = useSearchParams();
  const isServices = getBusinessSegment(settings.visualTheme).id === 'services';
  const revisionId = isServices ? params.get('revisao') : null;
  const original = suite.quotes.find((quote) => quote.id === revisionId && quote.serviceAcceptedAt);
  const [dueDate, setDueDate] = useState('');
  const [scope, setScope] = useState('');
  const [servicePrice, setServicePrice] = useState('');
  const [accepting, setAccepting] = useState<string>();
  const [acceptId, setAcceptId] = useState<string>();
  const [responsible, setResponsible] = useState('');
  const [mode, setMode] = useState<'vidracaria' | 'serralheria' | 'geral'>(isServices ? 'geral' : 'vidracaria');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');

  // Vidraçaria m²
  const [glassName, setGlassName] = useState('Box / Vidro Temperado 8mm Incolor');
  const [glassW, setGlassW] = useState(1200);
  const [glassH, setGlassH] = useState(1900);
  const [glassQty, setGlassQty] = useState(1);
  const [glassPriceM2, setGlassPriceM2] = useState(320);
  const [glassMinM2, setGlassMinM2] = useState(0.25);
  const [lapidacaoM, setLapidacaoM] = useState(12);
  const [holesCount, setHolesCount] = useState(0);
  const [holePrice, setHolePrice] = useState(15);
  const [accessoriesVal, setAccessoriesVal] = useState(0);

  // Serralheria / Plano de Corte 6m
  const [typology, setTypology] = useState<EsquadriaTypologyId>('sliding_window_2');
  const [esqW, setEsqW] = useState(1500);
  const [esqH, setEsqH] = useState(1200);
  const [esqQty, setEsqQty] = useState(1);
  const [profilePriceM, setProfilePriceM] = useState(38);
  const [esqGlassM2, setEsqGlassM2] = useState(180);
  const [esqAcc, setEsqAcc] = useState(95);
  const [esqLabor, setEsqLabor] = useState(180);
  const [esqMargin, setEsqMargin] = useState(30);

  // Geral
  const [selectedProdId, setSelectedProdId] = useState('');
  const [selectedProdQty, setSelectedProdQty] = useState(1);
  const [generalItems, setGeneralItems] = useState<CommercialQuote['items']>([]);

  useEffect(() => {
    if (!original) return;
    setMode('geral');
    setCustomerName(original.customerName);
    setCustomerPhone(original.customerPhone ?? '');
    setCustomerAddress(original.customerAddress ?? '');
    setDueDate(original.serviceDueDate ?? '');
    setScope(original.items.map((item) => item.details || item.name).join('\n'));
    setServicePrice(String(original.total));
  }, [original]);

  const glassResult = useMemo(
    () =>
      calculateGlassQuote({
        widthMm: glassW,
        heightMm: glassH,
        quantity: glassQty,
        pricePerM2: glassPriceM2,
        minAreaM2: glassMinM2,
        lapidacaoPerMeter: lapidacaoM,
        holesCount,
        holeUnitPrice: holePrice,
        accessoriesTotal: accessoriesVal,
      }),
    [glassW, glassH, glassQty, glassPriceM2, glassMinM2, lapidacaoM, holesCount, holePrice, accessoriesVal],
  );

  const esqResult = useMemo(
    () =>
      calculateEsquadriaQuote({
        typology,
        widthMm: esqW,
        heightMm: esqH,
        quantity: esqQty,
        barLengthMm: 6000,
        kerfMm: 3,
        profilePricePerMeter: profilePriceM,
        glassPricePerM2: esqGlassM2,
        accessoriesPerUnit: esqAcc,
        laborPerUnit: esqLabor,
        marginPercent: esqMargin,
      }),
    [typology, esqW, esqH, esqQty, profilePriceM, esqGlassM2, esqAcc, esqLabor, esqMargin],
  );

  const saveQuote = (e: FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      showToast('Informe o nome do cliente.', 'error');
      return;
    }

    let items: CommercialQuote['items'] = [];
    if (mode === 'vidracaria') {
      items = [
        {
          name: glassName,
          details: `${glassW}x${glassH}mm · Área cobrada ${glassResult.billedAreaM2}m²/un · Perím. ${glassResult.perimeterMeters}m`,
          quantity: glassQty,
          unitPrice: glassResult.unitTotal,
          total: glassResult.grandTotal,
        },
      ];
    } else if (mode === 'serralheria') {
      items = [
        {
          name: `${esqResult.typologyLabel} (${esqW}x${esqH}mm)`,
          details: `${esqResult.totalLinearMeters}m perfis (${esqResult.totalWeightKg}kg) · Vidro ${esqResult.glassAreaM2}m²`,
          quantity: esqQty,
          unitPrice: Math.round((esqResult.finalPrice / Math.max(1, esqQty)) * 100) / 100,
          total: esqResult.finalPrice,
        },
      ];
    } else if (isServices) {
      const price = Math.round(Number(servicePrice) * 100) / 100;
      if (!scope.trim() || !Number.isFinite(price) || price < 0 || !dueDate || (revisionId && !original)) {
        showToast('Confira o escopo, o valor e o prazo do orçamento.', 'error');
        return;
      }
      items = [{ name: 'Execução do serviço', details: scope.trim(), quantity: 1, unitPrice: price, total: price }];
    } else {
      if (!generalItems.length) {
        showToast('Adicione pelo menos 1 item ao orçamento.', 'error');
        return;
      }
      items = generalItems;
    }

    const total = items.reduce((s, i) => s + i.total, 0);
    const quote: CommercialQuote = {
      id: createId(),
      number: nextSequentialCode('ORC-', suite.quotes.length),
      segmentKind: mode === 'geral' ? 'general' : mode,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined,
      customerAddress: customerAddress.trim() || undefined,
      items,
      serviceDueDate: isServices ? dueDate : undefined,
      revisesQuoteId: original?.id,
      discount: 0,
      total,
      status: 'open',
      createdAt: new Date().toISOString(),
    };

    updateSuite((cur) => ({
      ...cur,
      quotes: [quote, ...cur.quotes],
    }));
    setGeneralItems([]);
    if (original) setParams({ aba: 'orcamentos' }, { replace: true });
    showToast(`Orçamento ${quote.number} salvo!`, 'success');
  };

  const exportQuotePdf = async (q: CommercialQuote) => {
    const blob = await generateCommercialPdfBlob({
      kind: 'PROPOSTA COMERCIAL',
      documentNumber: q.number,
      issuedAt: new Date(q.createdAt).toLocaleDateString('pt-BR'),
      storeName: settings.name,
      storePhone: settings.whatsapp,
      storeCity: settings.city,
      primaryColor: settings.visualTheme.primaryColor,
      customerName: q.customerName,
      customerPhone: q.customerPhone,
      customerAddress: q.customerAddress,
      items: q.items,
      subtotal: q.total,
      discount: q.discount,
      total: q.total,
      notes: q.serviceDueDate ? `Prazo de execução: ${q.serviceDueDate.split('-').reverse().join('/')}` : q.notes,
      pixConfig: {
        enabled: settings.pixEnabled,
        receiptMode: settings.pixReceiptMode,
        copyPaste: settings.pixCopyPaste,
        key: settings.pixKey,
        receiver: settings.pixReceiver,
        city: settings.city,
      },
    });
    downloadPdfBlob(blob, `proposta-${q.number}.pdf`);
  };

  const exportRomaneioPdf = async () => {
    const items = esqResult.cutPlanByProfile.flatMap((p) =>
      p.bars.map((b) => ({
        name: `${p.profileName} · Barra #${b.barIndex} (6000mm)`,
        details: `Cortes (mm): ${b.cutsMm.join(' + ')} | Sobra: ${b.wasteMm}mm (${b.utilizationPercent}% aprov.)`,
        quantity: 1,
        unitPrice: 0,
        total: 0,
      })),
    );
    const blob = await generateCommercialPdfBlob({
      kind: 'ROMANEIO DE CORTE',
      documentNumber: `CORTE-${Date.now().toString().slice(-4)}`,
      issuedAt: new Date().toLocaleDateString('pt-BR'),
      storeName: settings.name,
      storeCity: settings.city,
      primaryColor: settings.visualTheme.primaryColor,
      customerName: customerName.trim() || 'Produção Interna',
      items,
      subtotal: esqResult.finalPrice,
      total: esqResult.finalPrice,
      notes: `Lista de compras: ${esqResult.shoppingList.map((s) => `${s.barsNeeded}x barra ${s.profileName} (${s.barLengthMm}mm)`).join(' · ')}`,
    });
    downloadPdfBlob(blob, `romaneio-corte-${esqW}x${esqH}.pdf`);
  };

  const approveAndConvert = async (q: CommercialQuote) => {
    if (isServices) {
      if (accepting) return;
      setAccepting(q.id);
      try {
        const number = await acceptServiceQuote(settings.id, q, responsible);
        setAcceptId(undefined);
        showToast(`Aceite registrado na ${number}.`, 'success');
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Falha ao registrar o aceite. Tente novamente.', 'error');
      } finally {
        setAccepting(undefined);
      }
      return;
    }
    const isPureCatalogQuote =
      q.discount === 0 &&
      q.items.length > 0 &&
      q.items.every((item) => item.productId && products.some((p) => p.id === item.productId && p.storeId === settings.id && p.active));

    let createdOrderId = '';
    let createdOsNumber = '';

    if (isPureCatalogQuote) {
      const res = await createManualOrder({
        customerName: q.customerName,
        customerPhone: q.customerPhone,
        fulfillment: 'pickup',
        source: 'whatsapp',
        paymentMethod: 'pix',
        status: 'confirmed',
        received: false,
        notes: `Orçamento ${q.number} aprovado (${currency.format(q.total)}): ${q.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`,
        items: q.items.map((item) => {
          const prod = products.find((p) => p.id === item.productId)!;
          const requiredOptions = (prod.optionGroups || [])
            .filter((g) => g.active && g.minChoices > 0)
            .flatMap((g) => g.items.filter((opt) => opt.active).slice(0, g.minChoices).map((opt) => ({ groupId: g.id, itemId: opt.id, quantity: 1 })));
          return { productId: prod.id, quantity: Math.max(1, Math.trunc(item.quantity || 1)), options: requiredOptions };
        }),
      });
      createdOrderId = res.orderId;
    } else {
      const now = new Date().toISOString();
      createdOsNumber = nextSequentialCode('OS-', suite.serviceOrders.length);
      const os: ServiceOrder = {
        id: createId(),
        number: createdOsNumber,
        status: 'received',
        customerName: q.customerName,
        customerPhone: q.customerPhone,
        equipment: q.segmentKind === 'vidracaria' ? 'Vidraçaria sob medida' : q.segmentKind === 'serralheria' ? 'Esquadria / Serralheria' : `Orçamento ${q.number}`,
        defect: q.items.map((i) => `${i.quantity}x ${i.name}${i.details ? ` (${i.details})` : ''}`).join(' | '),
        items: q.items.map((i) => ({ productId: i.productId, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice })),
        laborCost: 0,
        discount: q.discount,
        total: q.total,
        warrantyDays: 90,
        createdAt: now,
        updatedAt: now,
      };
      if (dataMode === 'supabase') {
        void financeApi
          .saveEntry({
            storeId: settings.id,
            direction: 'income',
            description: `Orçamento ${q.number} (${q.customerName})`,
            amount: q.total,
            occurredOn: now.slice(0, 10),
            dueOn: now.slice(0, 10),
            status: 'pending',
            counterparty: q.customerName,
            documentType: 'other',
            documentNumber: q.number,
          })
          .catch(() => {});
      }
      updateSuite((cur) => ({
        ...cur,
        serviceOrders: [os, ...cur.serviceOrders],
        quotes: cur.quotes.map((item) =>
          item.id === q.id ? { ...item, status: 'converted', convertedServiceOrderNumber: createdOsNumber } : item,
        ),
        agenda: q.customerAddress
          ? [
              {
                id: createId(),
                kind: 'medicao',
                title: `Medição/Instalação · ${q.number}`,
                customerName: q.customerName,
                customerPhone: q.customerPhone,
                address: q.customerAddress,
                scheduledAt: new Date(Date.now() + 86_400_000).toISOString().slice(0, 16),
                status: 'scheduled',
              },
              ...cur.agenda,
            ]
          : cur.agenda,
      }));
      showToast(`Orçamento ${q.number} aprovado e convertido na ${createdOsNumber}!`, 'success');
      return;
    }

    updateSuite((cur) => ({
      ...cur,
      quotes: cur.quotes.map((item) => (item.id === q.id ? { ...item, status: 'converted', convertedOrderId: createdOrderId } : item)),
      agenda: q.customerAddress
        ? [
            {
              id: createId(),
              kind: 'medicao',
              title: `Medição/Instalação · ${q.number}`,
              customerName: q.customerName,
              customerPhone: q.customerPhone,
              address: q.customerAddress,
              scheduledAt: new Date(Date.now() + 86_400_000).toISOString().slice(0, 16),
              status: 'scheduled',
            },
            ...cur.agenda,
          ]
        : cur.agenda,
    }));
    showToast(`Orçamento ${q.number} aprovado e convertido em pedido!`, 'success');
  };

  return (
    <div className="ops-stack">
      {!revisionId && <div className="ops-toolbar">
        <button type="button" className={mode === 'vidracaria' ? 'primary-button' : 'secondary-button'} onClick={() => setMode('vidracaria')}>
          <Ruler size={16} />Vidraçaria (m²)
        </button>
        <button type="button" className={mode === 'serralheria' ? 'primary-button' : 'secondary-button'} onClick={() => setMode('serralheria')}>
          <Calculator size={16} />Serralheria &amp; Plano de Corte 6m
        </button>
        <button type="button" className={mode === 'geral' ? 'primary-button' : 'secondary-button'} onClick={() => setMode('geral')}>
          <Plus size={16} />Orçamento Geral
        </button>
      </div>}

      <form className="admin-card" onSubmit={saveQuote}>
        <h2>{revisionId ? 'Aditivo de escopo' : mode === 'vidracaria' ? 'Orçamento por m² (Vidraçaria)' : mode === 'serralheria' ? 'Simulador de Esquadrias e Plano de Corte' : 'Novo Orçamento Comercial'}</h2>
        <div className="form-grid">
          <CommercialCustomerLookup key={settings.id} suite={suite} onSelect={c => { setCustomerName(c.name); setCustomerPhone(c.phone || ""); setCustomerAddress(c.address || ""); }} />
          <label>Cliente *<input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nome do cliente" /></label>
          <label>WhatsApp<input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="(27) 99999-9999" /></label>
          <label className="full">Endereço da obra/entrega<input value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="Rua, número, bairro..." /></label>
        </div>

        {mode === 'vidracaria' && (
          <div style={{ marginTop: 12 }}>
            <div className="form-grid">
              <label className="full">Descrição do vidro<input value={glassName} onChange={(e) => setGlassName(e.target.value)} /></label>
              <label>Largura (mm)<input type="number" min={50} value={glassW} onChange={(e) => setGlassW(Number(e.target.value))} /></label>
              <label>Altura (mm)<input type="number" min={50} value={glassH} onChange={(e) => setGlassH(Number(e.target.value))} /></label>
              <label>Quantidade<input type="number" min={1} value={glassQty} onChange={(e) => setGlassQty(Number(e.target.value))} /></label>
              <label>Preço por m² (R$)<input type="number" step="0.01" min={0} value={glassPriceM2} onChange={(e) => setGlassPriceM2(Number(e.target.value))} /></label>
              <label>Área mínima (m²)<input type="number" step="0.05" min={0} value={glassMinM2} onChange={(e) => setGlassMinM2(Number(e.target.value))} /></label>
              <label>Lapidação (R$/m)<input type="number" step="0.01" min={0} value={lapidacaoM} onChange={(e) => setLapidacaoM(Number(e.target.value))} /></label>
              <label>Qtd. furos<input type="number" min={0} value={holesCount} onChange={(e) => setHolesCount(Number(e.target.value))} /></label>
              <label>Valor/furo (R$)<input type="number" step="0.01" min={0} value={holePrice} onChange={(e) => setHolePrice(Number(e.target.value))} /></label>
              <label>Acessórios / ferragens (R$)<input type="number" step="0.01" min={0} value={accessoriesVal} onChange={(e) => setAccessoriesVal(Number(e.target.value))} /></label>
            </div>
            <div className="ops-kpi-strip" style={{ marginTop: 12 }}>
              <article className="ops-kpi-card is-info"><span>Área cobrada</span><strong>{glassResult.totalBilledAreaM2} m²</strong></article>
              <article className="ops-kpi-card is-info"><span>Perímetro</span><strong>{glassResult.perimeterMeters} m</strong></article>
              <article className="ops-kpi-card is-ok"><span>Total calculado</span><strong>{currency.format(glassResult.grandTotal)}</strong></article>
            </div>
          </div>
        )}

        {mode === 'serralheria' && (
          <div style={{ marginTop: 12 }}>
            <div className="form-grid">
              <label className="full">
                Tipologia da esquadria
                <select value={typology} onChange={(e) => setTypology(e.target.value as EsquadriaTypologyId)}>
                  {ESQUADRIA_TYPOLOGIES.map((t) => (
                    <option key={t.id} value={t.id}>{t.label} — {t.description}</option>
                  ))}
                </select>
              </label>
              <label>Largura (mm)<input type="number" min={200} value={esqW} onChange={(e) => setEsqW(Number(e.target.value))} /></label>
              <label>Altura (mm)<input type="number" min={200} value={esqH} onChange={(e) => setEsqH(Number(e.target.value))} /></label>
              <label>Quantidade<input type="number" min={1} value={esqQty} onChange={(e) => setEsqQty(Number(e.target.value))} /></label>
              <label>Perfil (R$/m)<input type="number" step="0.01" value={profilePriceM} onChange={(e) => setProfilePriceM(Number(e.target.value))} /></label>
              <label>Vidro (R$/m²)<input type="number" step="0.01" value={esqGlassM2} onChange={(e) => setEsqGlassM2(Number(e.target.value))} /></label>
              <label>Acessórios/un (R$)<input type="number" step="0.01" value={esqAcc} onChange={(e) => setEsqAcc(Number(e.target.value))} /></label>
              <label>Mão de obra/un (R$)<input type="number" step="0.01" value={esqLabor} onChange={(e) => setEsqLabor(Number(e.target.value))} /></label>
              <label>Margem (%)<input type="number" step="1" value={esqMargin} onChange={(e) => setEsqMargin(Number(e.target.value))} /></label>
            </div>
            <div className="ops-kpi-strip" style={{ marginTop: 12 }}>
              <article className="ops-kpi-card is-info"><span>Perfis / Peso</span><strong>{esqResult.totalLinearMeters}m · {esqResult.totalWeightKg}kg</strong></article>
              <article className="ops-kpi-card is-info"><span>Barras 6m</span><strong>{esqResult.shoppingList.reduce((s, b) => s + b.barsNeeded, 0)} barra(s)</strong></article>
              <article className="ops-kpi-card is-ok"><span>Preço final</span><strong>{currency.format(esqResult.finalPrice)}</strong></article>
            </div>
            <div className="ops-toolbar">
              <button type="button" className="secondary-button" onClick={() => void exportRomaneioPdf()}>
                <FileText size={16} />Baixar Romaneio de Corte (PDF)
              </button>
            </div>
          </div>
        )}

        {mode === 'geral' && !isServices && (
          <div style={{ marginTop: 12 }}>
            <div className="form-grid">
              <label>
                Adicionar produto do catálogo
                <select value={selectedProdId} onChange={(e) => setSelectedProdId(e.target.value)}>
                  <option value="">Selecione...</option>
                  {products.filter((p) => p.storeId === settings.id && p.active).map((p) => (
                    <option key={p.id} value={p.id}>{p.name} · {currency.format(p.promotionalPrice ?? p.price)}</option>
                  ))}
                </select>
              </label>
              <label>
                Qtd
                <input type="number" min={1} max={999} value={selectedProdQty} onChange={(e) => setSelectedProdQty(Math.max(1, Number(e.target.value) || 1))} style={{ width: 84 }} />
              </label>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={!selectedProdId}
                  onClick={() => {
                    const p = products.find((x) => x.id === selectedProdId);
                    if (!p) return;
                    const price = p.promotionalPrice ?? p.price;
                    const qty = Math.max(1, Math.trunc(selectedProdQty || 1));
                    setGeneralItems((cur) => [...cur, { productId: p.id, name: p.name, quantity: qty, unitPrice: price, total: Math.round(price * qty * 100) / 100 }]);
                    setSelectedProdId('');
                    setSelectedProdQty(1);
                  }}
                >
                  Adicionar item
                </button>
              </div>
            </div>
            {generalItems.map((i, idx) => (
              <div key={idx} className="ops-alert-row" style={{ marginTop: 6 }}>
                <span>{i.quantity}x {i.name} · {currency.format(i.total)}</span>
                <button type="button" className="secondary-button compact-button" onClick={() => setGeneralItems((cur) => cur.filter((_, k) => k !== idx))}>Remover</button>
              </div>
            ))}
          </div>
        )}

        {isServices && <div className="form-grid">
          {mode === 'geral' && <>
            <label className="full">Escopo do serviço<textarea required value={scope} onChange={(event) => setScope(event.target.value)} /></label>
            <label>Valor total (R$)<input required type="number" min="0" step="0.01" value={servicePrice} onChange={(event) => setServicePrice(event.target.value)} /></label>
          </>}
          <label>Prazo de execução<input required type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
        </div>}
        {revisionId && <Link to="?aba=orcamentos">Cancelar aditivo</Link>}
        <button type="submit" className="primary-button" style={{ marginTop: 12 }}>
          <Plus size={16} />Salvar Orçamento
        </button>
      </form>

      <section className="admin-card">
        <h2>Orçamentos salvos ({suite.quotes.length})</h2>
        {suite.quotes.length === 0 ? (
          <p className="analytics-empty">Nenhum orçamento criado ainda.</p>
        ) : (
          <div className="ops-stack">
            {suite.quotes.map((q) => (
              <article key={q.id} className="ops-alert-row">
                <div>
                  <strong>{q.number} · {q.customerName} · {currency.format(q.total)}</strong>
                  <p>{q.items.map((i) => i.name).join(', ')} · Status: {q.status === 'converted' ? (q.convertedServiceOrderNumber ? `Convertido na ${q.convertedServiceOrderNumber}` : 'Aprovado e convertido') : 'Em aberto'}</p>
                </div>
                <div className="ops-toolbar" style={{ margin: 0 }}>
                  <button type="button" className="secondary-button compact-button" onClick={() => void exportQuotePdf(q)}>
                    <FileText size={14} />PDF + PIX
                  </button>
                  {q.customerPhone && (
                    <a
                      className="secondary-button compact-button"
                      href={getWhatsAppUrl(q.customerPhone, `Olá ${q.customerName}! Segue sua proposta ${q.number} no valor de ${currency.format(q.total)}.`)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle size={14} />WhatsApp
                    </a>
                  )}
                  {isServices && q.serviceAcceptedAt && (
                    <Link className="secondary-button compact-button" to={`?aba=os&ordem=${encodeURIComponent(q.convertedServiceOrderNumber ?? '')}`}>Abrir execução</Link>
                  )}
                  {isServices && q.status === 'open' && acceptId !== q.id && (
                    <button type="button" className="primary-button compact-button" disabled={dataMode !== 'supabase'} onClick={() => { setResponsible(''); setAcceptId(q.id); }}>
                      <CheckCircle2 size={14} />Registrar aceite
                    </button>
                  )}
                  {q.status === 'open' && !isServices && (
                    <button type="button" className="primary-button compact-button" onClick={() => void approveAndConvert(q)}>
                      <CheckCircle2 size={14} />Aprovar e converter
                    </button>
                  )}
                </div>
                {isServices && acceptId === q.id && <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void approveAndConvert(q); }}>
                  <p className="full">{q.items.map((item) => item.details || item.name).join(' · ')} · Prazo {q.serviceDueDate || 'a definir'}</p>
                  {!q.serviceDueDate && <label>Prazo acordado<input type="date" required onBlur={(event) => {
                    const value = event.currentTarget.value;
                    if (value) updateSuite((current) => ({
                      ...current,
                      quotes: current.quotes.map((quote) => quote.id === q.id && quote.status === 'open' ? { ...quote, serviceDueDate: value } : quote),
                    }));
                  }} /></label>}
                  <label>Responsável pela execução<input required maxLength={120} value={responsible} onChange={(event) => setResponsible(event.target.value)} /></label>
                  <div className="ops-toolbar">
                    <button className="primary-button compact-button" disabled={Boolean(accepting) || !q.serviceDueDate}>Confirmar aceite do cliente</button>
                    <button type="button" className="secondary-button compact-button" disabled={Boolean(accepting)} onClick={() => setAcceptId(undefined)}>Cancelar</button>
                  </div>
                </form>}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

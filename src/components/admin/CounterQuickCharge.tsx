import { readBasket, validateBasket } from './quickBasket';
import { useAuth } from '../../contexts/AuthContext';
import { Banknote, CheckCircle2, Copy, CreditCard, FileText, MessageCircle, Printer, QrCode, RefreshCw, Search, ShoppingBag } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import { getBusinessSegment } from '../../segments/businessSegments';
import type { ManualOrderItemInput, ManualOrderSource, PaymentMethod, Product } from '../../types';
import { copyText } from '../../utils/clipboard';
import { normalizeWhatsappPhone } from '../../utils/customerSales';
import { currency } from '../../utils/format';
import { buildPixPayloadWithAmount } from '../../utils/pix';
import type { KnownCustomerRef } from '../../utils/whatsappOrderParser';
import { WhatsAppOrderImportPanel, type WhatsAppOrderImportApplyPayload } from './WhatsAppOrderImportPanel';
import { updateCommercialSuite, useCommercialSuite } from '../../services/commercialSuiteStore';
import { buildOrderThermalHtml, openThermalPrintWindow } from '../../utils/thermalPrintHtml';
import { downloadPdfBlob, generateCommercialPdfBlob } from '../../utils/commercialDocumentPdf';
import { createId } from '../../utils/id';
import { SmoothCollapse } from '../ui/MotionPrimitives';

const PARTY_CONFIG_GROUP = '__foodweb_party_order_config__';

const defaultOptionsForProduct = (product: Product): ManualOrderItemInput['options'] => {
  const result: ManualOrderItemInput['options'] = [];
  for (const group of product.optionGroups || []) {
    if (!group.active || group.name === PARTY_CONFIG_GROUP || group.minChoices <= 0) continue;
    const activeItems = group.items.filter((item) => item.active).slice(0, group.minChoices);
    for (const choice of activeItems) {
      result.push({ groupId: group.id, itemId: choice.id, quantity: 1 });
    }
  }
  return result;
};

type ChargeResult = {
  orderId: string;
  orderNumber: number;
  grossTotal: number;
  voucherCredit: number;
  netTotal: number;
  total: number;
  paymentMethod: PaymentMethod;
  pixPayload: string;
  pixError: string;
  confirmed: boolean;
};

export default function CounterQuickCharge() {
  const { settings, products, orders, createManualOrder, confirmOrderPayment } = useStore();
  const { showToast } = useToast();

  const { user } = useAuth();
  const favoriteKey = 'vw:pdv:'+settings.id+':'+user?.id;
  const [favorites,setFavorites] = useState<string[]>(()=>{
    try {
      const ids:unknown=JSON.parse(localStorage.getItem(favoriteKey)||'[]');
      return Array.isArray(ids)?ids.filter(id=>typeof id==='string'):[];
    } catch { return []; }
  });
  function toggleFavorite(id:string){
    const next=favorites.includes(id)?favorites.filter(key=>key!==id):[id,...favorites];
    setFavorites(next);
    try {localStorage.setItem(favoriteKey,JSON.stringify(next));} catch {showToast('Favoritos disponíveis apenas nesta tela.','error');}
  }
  const [lastItems,setLastItems]=useState<Record<string,number>>({});
  const [spoken,setSpoken]=useState('');
  const [query, setQuery] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [later,setLater]=useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [orderSource, setOrderSource] = useState<ManualOrderSource>('counter');
  const [whatsappImportOpen, setWhatsappImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ChargeResult | null>(null);
  const [qrImage, setQrImage] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [selectedSellerId, setSelectedSellerId] = useState('');
  const [voucherCode, setVoucherCode] = useState('');
  const [appliedVoucherAmount, setAppliedVoucherAmount] = useState(0);
  const [suite] = useCommercialSuite(settings.id);
  const requestIdRef = useRef<string>(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`);

  const knownCustomers = useMemo<KnownCustomerRef[]>(() => {
    const map = new Map<string, KnownCustomerRef>();
    for (const order of orders) {
      const name = order.customerName?.trim();
      if (!name || name === 'Venda anônima' || name === 'Cliente balcão') continue;
      const digits = normalizeWhatsappPhone(order.customerPhone);
      const key = digits || name.toLocaleLowerCase('pt-BR');
      if (!map.has(key)) map.set(key, { name, phone: order.customerPhone || undefined });
    }
    return [...map.values()];
  }, [orders]);

  const availableProducts = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    return products
      .filter((product) =>
        product.storeId === settings.id &&
        product.active &&
        product.availabilityStatus === 'available' &&
        product.stockStatus !== 'unavailable' &&
        (!term || `${product.name} ${product.internalCode || ''}`.toLocaleLowerCase('pt-BR').includes(term)),
      );
  }, [products, settings.id, query]);

  const allAvailableProducts = useMemo(
    () =>
      products.filter(
        (product) =>
          product.storeId === settings.id &&
          product.active &&
          product.availabilityStatus === 'available' &&
          product.stockStatus !== 'unavailable',
      ),
    [products, settings.id],
  );

  const selectedItems = useMemo(() => {
    return Object.entries(quantities)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => {
        const product = products.find((item) => item.id === productId);
        return product ? { product, quantity } : null;
      })
      .filter((entry): entry is { product: Product; quantity: number } => Boolean(entry));
  }, [quantities, products]);

  const total = useMemo(
    () => selectedItems.reduce((sum, { product, quantity }) => sum + (product.promotionalPrice ?? product.price) * quantity, 0),
    [selectedItems],
  );
  const activeVoucher = useMemo(() => {
    const code = voucherCode.trim();
    if (!code) return null;
    return suite.vouchers.find((v) => v.code === code && v.status === 'active') || null;
  }, [suite.vouchers, voucherCode]);
  const effectiveVoucherCredit = useMemo(() => {
    if (!activeVoucher || appliedVoucherAmount <= 0) return 0;
    return Math.max(0, Math.min(total, activeVoucher.remainingAmount, appliedVoucherAmount));
  }, [activeVoucher, appliedVoucherAmount, total]);
  const netPayable = Math.max(0, Math.round((total - effectiveVoucherCredit) * 100) / 100);

  useEffect(() => {
    if (!result?.pixPayload) {
      setQrImage('');
      return;
    }
    let active = true;
    void QRCode.toDataURL(result.pixPayload, { errorCorrectionLevel: 'M', margin: 2, width: 280 })
      .then((url) => { if (active) setQrImage(url); })
      .catch(() => { if (active) setQrImage(''); });
    return () => { active = false; };
  }, [result?.pixPayload]);

  const setQty = (product: Product, next: number) => {
    const maxStock = product.trackStock
      ? Math.max(0, Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0))
      : 99;
    const bounded = Math.max(0, Math.min(next, Math.min(99, maxStock)));
    setQuantities((current) => {
      const updated = { ...current };
      if (bounded <= 0) delete updated[product.id];
      else updated[product.id] = bounded;
      return updated;
    });
    setError('');
  };

  const resetSale = () => {
    setSpoken('');
    setQuery('');
    setPaymentMethod('pix');
    setQuantities({});
    setCustomerName('');
    setCustomerPhone('');
    setOrderNotes('');
    setLater(false);
    setOrderSource('counter');
    setWhatsappImportOpen(false);
    setError('');
    setResult(null);
    setQrImage('');
    setCashReceived('');
    setVoucherCode('');
    setAppliedVoucherAmount(0);
    requestIdRef.current = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  };

  const applyWhatsappImport = (parsed: WhatsAppOrderImportApplyPayload) => {
    const nextQuantities: Record<string, number> = {};
    const unavailableNames: string[] = [];

    for (const item of parsed.matchedItems) {
      if (!item.productId) continue;
      const product = allAvailableProducts.find((candidate) => candidate.id === item.productId);
      if (!product) {
        unavailableNames.push(item.productName || item.rawFragment);
        continue;
      }
      const maxStock = product.trackStock
        ? Math.max(0, Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0))
        : 99;
      const currentQty = nextQuantities[product.id] || 0;
      const bounded = Math.max(0, Math.min(currentQty + item.quantity, Math.min(99, maxStock)));
      if (bounded > 0) nextQuantities[product.id] = bounded;
      else unavailableNames.push(product.name);
    }

    setQuantities(nextQuantities);
    if (parsed.customerName) setCustomerName(parsed.customerName);
    if (parsed.customerPhone) setCustomerPhone(parsed.customerPhone);
    if (parsed.paymentMethod === 'pix' || parsed.paymentMethod === 'cash' || parsed.paymentMethod === 'card') {
      setPaymentMethod(parsed.paymentMethod);
    }
    setOrderNotes(parsed.compiledNotes);
    setLater(false);
    setOrderSource('whatsapp');
    setWhatsappImportOpen(false);
    if (unavailableNames.length) {
      setError(`Sem estoque disponível no balcão para: ${unavailableNames.join(', ')}. Use Pedidos > Lançar pedido avulso se precisar agendar.`);
    } else {
      setError('');
    }
    showToast('Itens e cliente preenchidos pelo WhatsApp! Confira e finalize.', 'success');
  };

  const submit = async () => {
    if (busy || !selectedItems.length) return;
    if(later && (!customerName.trim() || effectiveVoucherCredit>0 || paymentMethod!=='pix'||netPayable<=0)){
      setError('Identifique o cliente e retire o vale para registrar um Pix a receber.');return;
    }
    setBusy(true);
    setError('');
    try {
      const voucherNote = effectiveVoucherCredit > 0 && activeVoucher
        ? `[Vale-troca ${activeVoucher.code}: -${currency.format(effectiveVoucherCredit)} | A pagar: ${currency.format(netPayable)}]`
        : '';
      const compiledNotes = [later?'[Pix a receber]':'',orderNotes.trim(), voucherNote].filter(Boolean).join(' ').trim();
      const settledImmediately = netPayable === 0 || paymentMethod !== 'pix';
      const created = await createManualOrder({
        customerName: customerName.trim() || 'Cliente balcão',
        customerPhone: customerPhone.trim() || undefined,
        fulfillment: 'pickup',
        source: orderSource,
        paymentMethod,
        status: 'picked_up',
        received: settledImmediately,
        notes: compiledNotes || undefined,
        items: selectedItems.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
          options: defaultOptionsForProduct(product),
        })),
        requestId: requestIdRef.current,
      });

      let pixPayload = '';
      let pixError = '';
      if (paymentMethod === 'pix' && netPayable > 0) {
        try {
          pixPayload = buildPixPayloadWithAmount({
            receiptMode: settings.pixReceiptMode,
            copyPaste: settings.pixCopyPaste,
            key: settings.pixKey,
            receiver: settings.pixReceiver,
            city: settings.city || 'Linhares',
            amount: netPayable,
            txid: `PED${created.orderNumber}`,
          });
        } catch (cause) {
          pixError = cause instanceof Error ? cause.message : 'Configure a chave ou Copia e Cola Pix nas configurações da loja.';
        }
      }

      setLastItems(Object.fromEntries(selectedItems.map(({product,quantity})=>[product.id,quantity])));
      setResult({
        orderId: created.orderId,
        orderNumber: created.orderNumber,
        grossTotal: created.total,
        voucherCredit: effectiveVoucherCredit,
        netTotal: netPayable,
        total: netPayable,
        paymentMethod,
        pixPayload,
        pixError,
        confirmed: settledImmediately,
      });
      if (effectiveVoucherCredit > 0 && activeVoucher) {
        updateCommercialSuite(settings.id, (cur) => ({
          ...cur,
          vouchers: cur.vouchers.map((v) => {
            if (v.code !== activeVoucher.code || v.status !== 'active') return v;
            const remaining = Math.max(0, Math.round((v.remainingAmount - effectiveVoucherCredit) * 100) / 100);
            return { ...v, remainingAmount: remaining, status: remaining <= 0 ? 'used' : 'active' };
          }),
        }));
      }
      if (selectedSellerId) {
        const seller = suite.sellers.find((s) => s.id === selectedSellerId);
        if (seller) {
          updateCommercialSuite(settings.id, (cur) => ({
            ...cur,
            sellerSales: [
              {
                id: createId(),
                sellerId: seller.id,
                orderNumber: created.orderNumber,
                total: created.total,
                commissionAmount: Math.round(created.total * (seller.commissionPercent / 100) * 100) / 100,
                createdAt: new Date().toISOString(),
              },
              ...cur.sellerSales,
            ],
          }));
        }
      }
      showToast(`Venda #${created.orderNumber} registrada no sistema.`, 'success');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a venda.');
    } finally {
      setBusy(false);
    }
  };

  const confirmPixNow = async () => {
    if (!result || result.confirmed || confirming) return;
    setConfirming(true);
    try {
      await confirmOrderPayment(result.orderId);
      setResult((current) => current ? { ...current, confirmed: true } : current);
      showToast(`Recebimento do pedido #${result.orderNumber} confirmado no financeiro.`, 'success');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível confirmar o recebimento.');
    } finally {
      setConfirming(false);
    }
  };

  if (result) {
    return (
      <section className="admin-card" aria-live="polite">
        <div className="admin-card__header">
          <div>
            <span className="eyebrow">VENDA PRESENCIAL REGISTRADA</span>
            <h2>Pedido #{result.orderNumber} · {currency.format(result.total)}</h2>
          </div>
          <span className={`ops-pill ${result.confirmed ? 'is-ok' : 'is-warn'}`}>
            {result.confirmed ? 'Recebido e estoque atualizado' : 'Aguardando pagamento Pix'}
          </span>
        </div>

        {result.paymentMethod === 'pix' && (
          <div className="ops-pdv-qr-box">
            {!result.confirmed && <p>Confira o valor e o pagador no extrato do banco antes de confirmar.</p>}
            {qrImage ? (
              <>
                <strong>Mostre este QR Code para o cliente pagar o valor exato</strong>
                <img src={qrImage} alt={`QR Code Pix do pedido ${result.orderNumber}`} />
                <p>Valor já preenchido automaticamente: <strong>{currency.format(result.total)}</strong></p>
                <div className="ops-toolbar" style={{ justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void copyText(result.pixPayload).then(() => showToast('Pix Copia e Cola copiado.', 'success'))}
                  >
                    <Copy size={16} />Copiar Pix Copia e Cola
                  </button>
                  {!result.confirmed && (
                    <button type="button" className="primary-button" disabled={confirming} onClick={() => void confirmPixNow()}>
                      <CheckCircle2 size={16} />{confirming ? 'Confirmando…' : 'Confirmar recebimento agora'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div role="alert">
                <strong>Pedido #{result.orderNumber} salvo, mas o QR Code Pix não foi gerado</strong>
                <p>{result.pixError || 'Configure o Pix da loja para exibir o QR Code na tela.'}</p>
                <Link className="secondary-button compact-button" to="/admin/configuracoes#settings-pix">Configurar Pix da loja</Link>
              </div>
            )}
          </div>
        )}

        {result.paymentMethod !== 'pix' && (
          <div className="ops-summary-banner">
            <strong>Pagamento presencial registrado ({result.paymentMethod === 'cash' ? 'Dinheiro' : 'Cartão'})</strong>
            <span>Estoque baixado e receita lançada automaticamente no financeiro da loja.</span>
          </div>
        )}

        <div className="ops-toolbar" style={{ marginTop: '14px' }}>
          <button type="button" className="primary-button" onClick={resetSale}>
            <RefreshCw size={16} />Nova venda no balcão
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              const html = buildOrderThermalHtml({
                storeName: settings.name,
                storePhone: settings.whatsapp,
                orderNumber: result.orderNumber,
                createdAt: new Date().toLocaleString('pt-BR'),
                customerName: customerName.trim() || 'Cliente balcão',
                customerPhone: customerPhone.trim() || undefined,
                fulfillmentLabel: 'Balcão (PDV)',
                paymentLabel: result.paymentMethod.toUpperCase(),
                paymentStatusLabel: result.confirmed ? 'Pago' : 'Aguardando PIX',
                items: selectedItems.map(({ product, quantity }) => ({
                  name: product.name,
                  quantity,
                  unitPrice: product.promotionalPrice ?? product.price,
                  total: (product.promotionalPrice ?? product.price) * quantity,
                })),
                subtotal: result.grossTotal,
                discount: result.voucherCredit || undefined,
                total: result.netTotal,
                pixQrDataUrl: qrImage || undefined,
              });
              openThermalPrintWindow(`Cupom #${result.orderNumber}`, html, '80mm');
            }}
          >
            <Printer size={16} />Cupom térmico 80mm
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              void generateCommercialPdfBlob({
                kind: 'NOTA DE VENDA',
                documentNumber: String(result.orderNumber),
                issuedAt: new Date().toLocaleDateString('pt-BR'),
                storeName: settings.name,
                storePhone: settings.whatsapp,
                storeCity: settings.city,
                primaryColor: settings.visualTheme.primaryColor,
                customerName: customerName.trim() || 'Cliente balcão',
                customerPhone: customerPhone.trim() || undefined,
                items: selectedItems.map(({ product, quantity }) => ({
                  name: product.name,
                  quantity,
                  unitPrice: product.promotionalPrice ?? product.price,
                  total: (product.promotionalPrice ?? product.price) * quantity,
                })),
                subtotal: result.grossTotal,
                discount: result.voucherCredit || undefined,
                total: result.netTotal,
                pixConfig: {
                  enabled: settings.pixEnabled,
                  receiptMode: settings.pixReceiptMode,
                  copyPaste: settings.pixCopyPaste,
                  key: settings.pixKey,
                  receiver: settings.pixReceiver,
                  city: settings.city,
                },
              }).then((blob) => downloadPdfBlob(blob, `nota-venda-${result.orderNumber}.pdf`));
            }}
          >
            <FileText size={16} />Nota PDF + PIX
          </button>
          <Link className="secondary-button" to={`/admin/pedidos?highlight=${result.orderId}`}>Abrir pedido #{result.orderNumber}</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="admin-card" aria-labelledby="pdv-express-title">
      <div className="admin-card__header">
        <div>
          <span className="eyebrow">PDV EXPRESS · BALCÃO</span>
          <h2 id="pdv-express-title">Cobrar na hora com registro automático</h2>
          <p>Toque nos produtos para registrar o pedido, dar baixa no estoque e mostrar o Pix com valor exato — evitando Pix avulso sem histórico.</p>
        </div>
        <ShoppingBag size={22} />
      </div>

      <div className="ops-toolbar" style={{ marginTop: 0, marginBottom: '12px' }}>
        <button
          type="button"
          className={whatsappImportOpen ? 'primary-button compact-button' : 'secondary-button compact-button'}
          onClick={() => setWhatsappImportOpen((current) => !current)}
        >
          <MessageCircle size={16} />
          {whatsappImportOpen ? 'Fechar importação do WhatsApp' : 'Colar pedido ou Print do WhatsApp'}
        </button>
      </div>

      {whatsappImportOpen && (
        <WhatsAppOrderImportPanel
          products={allAvailableProducts}
          knownCustomers={knownCustomers}
          productLabel={getBusinessSegment(settings.visualTheme).productLabel.toLocaleLowerCase('pt-BR')}
          deliverySupported={false}
          onApply={applyWhatsappImport}
          onClose={() => setWhatsappImportOpen(false)}
          compact
        />
      )}

      {error && <p role="alert" className="counter-error">{error}</p>}

      <div className="ops-pdv-layout">
        <div>
          <label className="counter-period-search" style={{ marginBottom: '10px', width: '100%' }}>
            <Search size={17} />
            <input
              type="search"
              aria-label="Buscar produto no balcão"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                const code = query.trim().toLocaleLowerCase('pt-BR');
                if (!code) return;
                const exact = allAvailableProducts.find((p) => {
                  const meta = suite.productMeta[p.id];
                  return (
                    (p.internalCode && p.internalCode.toLocaleLowerCase('pt-BR') === code) ||
                    (meta?.sku && meta.sku.toLocaleLowerCase('pt-BR') === code) ||
                    (meta?.ean && meta.ean.toLocaleLowerCase('pt-BR') === code)
                  );
                });
                if (exact) {
                  event.preventDefault();
                  setQty(exact, (quantities[exact.id] || 0) + 1);
                  setQuery('');
                  showToast(`Bipado: +1 ${exact.name}`, 'success');
                }
              }}
              placeholder="Buscar ou bipar código de barras (Enter)..."
            />
          </label>

          {!selectedItems.length && !busy && <>
            {validateBasket(lastItems,allAvailableProducts) && <button type="button" className="secondary-button" onClick={()=>{
              setQuantities({...lastItems});setQuery('');setError('');
            }}>Repetir itens da última venda</button>}
            <SmoothCollapse variant="bare" title="Digitar ou ditar itens">
              <label>Use o microfone do teclado. Separe quantidade e nome exato por vírgulas, por exemplo “2 brownie, 1 trufa”.
                <input value={spoken} maxLength={500} onChange={e=>setSpoken(e.target.value)} />
              </label>
              <button type="button" className="secondary-button" onClick={()=>{
                const items=readBasket(spoken,allAvailableProducts);
                if(!items){setError('Confira nomes, quantidades e saldo. Produtos com opções ou nomes repetidos precisam de seleção manual.');return;}
                setQuantities(items);setQuery('');setSpoken('');setError('');
              }}>Montar para revisar</button>
            </SmoothCollapse>
          </>}
          {availableProducts.length ? (
            <div className="ops-pdv-products">
              {[...availableProducts].sort((a,b)=>Number(favorites.includes(b.id))-Number(favorites.includes(a.id))).map((product) => {
                const qty = quantities[product.id] || 0;
                const unit = product.promotionalPrice ?? product.price;
                const stockLeft = product.trackStock
                  ? Math.max(0, Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0))
                  : null;
                return (
                  <div key={product.id} className="ops-pdv-product">
                    <div>
                      <button type="button" aria-label={'Favorito: '+product.name} aria-pressed={favorites.includes(product.id)} style={{background:'none',border:0,fontSize:22,cursor:'pointer',color:'inherit',minWidth:40,minHeight:40}} onClick={()=>toggleFavorite(product.id)}>{favorites.includes(product.id)?'★':'☆'}</button>
                      <strong>{product.name}</strong>
                      <small>
                        {currency.format(unit)}
                        {stockLeft !== null ? ` · ${stockLeft} disponível(is)` : ''}
                      </small>
                    </div>
                    <div className="ops-pdv-qty">
                      <button type="button" aria-label={`Remover ${product.name}`} disabled={qty <= 0 || busy} onClick={() => setQty(product, qty - 1)}>-</button>
                      <span>{qty}</span>
                      <button type="button" aria-label={`Adicionar ${product.name}`} disabled={busy || (stockLeft !== null && qty >= stockLeft)} onClick={() => setQty(product, qty + 1)}>+</button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="analytics-empty">Nenhum produto disponível encontrado.</p>
          )}
        </div>

        <aside className="admin-card" style={{ margin: 0 }}>
          <span className="eyebrow">RESUMO DA COBRANÇA</span>
          <div className="ops-kpi-strip" style={{ marginTop: '8px' }}>
            <article className="ops-kpi-card is-info">
              <span>Itens</span>
              <strong>{selectedItems.reduce((sum, item) => sum + item.quantity, 0)}</strong>
            </article>
            <article className="ops-kpi-card is-ok">
              <span>{effectiveVoucherCredit > 0 ? 'A pagar (líquido)' : 'Total'}</span>
              <strong>{currency.format(netPayable)}</strong>
              {effectiveVoucherCredit > 0 && <small>Bruto {currency.format(total)} · Vale -{currency.format(effectiveVoucherCredit)}</small>}
            </article>
          </div>

          <div className="ops-toolbar" role="group" aria-label="Forma de pagamento no balcão">
            {([
              ['pix', 'PIX (QR na tela)', QrCode],
              ['cash', 'Dinheiro', Banknote],
              ['card', 'Cartão', CreditCard],
            ] as const).map(([method, label, Icon]) => (
              <button
                key={method}
                type="button"
                disabled={busy} className={!later && paymentMethod === method ? 'primary-button compact-button' : 'secondary-button compact-button'}
                onClick={() => {setLater(false);setPaymentMethod(method);}}
              >
                <Icon size={15} />{label}
              </button>
            ))}
            <button type="button" disabled={busy||effectiveVoucherCredit>0} aria-pressed={later}
              className={later?'primary-button compact-button':'secondary-button compact-button'}
              onClick={()=>{setLater(true);setPaymentMethod('pix');}}>Pix a receber</button>
          </div>
          {later&&<p role="status">Registre a retirada agora. Confira o Pix no pedido quando receber. Não lance a venda novamente no financeiro.</p>}
          <div className="form-grid">
            <label className="full">
              Cliente <span className="optional-label">{later?'obrigatório':'opcional'}</span>
              <input value={customerName} maxLength={80} onChange={(event) => setCustomerName(event.target.value)} placeholder="Cliente balcão" />
            </label>
            <label className="full">
              WhatsApp <span className="optional-label">opcional</span>
              <input value={customerPhone} maxLength={20} inputMode="tel" onChange={(event) => setCustomerPhone(event.target.value)} placeholder="(27) 99999-9999" />
            </label>
            {orderNotes && (
              <label className="full">
                Observações do pedido <span className="optional-label">importadas</span>
                <textarea rows={2} maxLength={500} value={orderNotes} onChange={(event) => setOrderNotes(event.target.value)} />
              </label>
            )}
            {paymentMethod === 'cash' && (
              <label className="full">
                Valor recebido em dinheiro (para troco)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  placeholder="Ex.: 100,00"
                />
                {Number(cashReceived) > netPayable && (
                  <small style={{ color: '#15803d', fontWeight: 700 }}>
                    Troco: {currency.format(Number(cashReceived) - netPayable)}
                  </small>
                )}
              </label>
            )}
            {suite.sellers.filter((s) => s.active).length > 0 && (
              <label className="full">
                Vendedor(a) <span className="optional-label">comissão</span>
                <select value={selectedSellerId} onChange={(e) => setSelectedSellerId(e.target.value)}>
                  <option value="">Sem vendedor</option>
                  {suite.sellers.filter((s) => s.active).map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.commissionPercent}%)</option>
                  ))}
                </select>
              </label>
            )}
            {!later && suite.vouchers.some((v) => v.status === 'active') && (
              <label className="full">
                Código Vale-Troca <span className="optional-label">opcional</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input value={voucherCode} onChange={(e) => setVoucherCode(e.target.value.toUpperCase())} placeholder="VT-XXXXXX" />
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    onClick={() => {
                      const found = suite.vouchers.find((v) => v.code === voucherCode.trim() && v.status === 'active');
                      if (!found) { showToast('Vale-troca não encontrado ou já utilizado.', 'error'); return; }
                      setAppliedVoucherAmount(found.remainingAmount);
                      showToast(`Vale-troca aplicado: ${currency.format(found.remainingAmount)}`, 'success');
                    }}
                  >
                    Aplicar
                  </button>
                </div>
                {appliedVoucherAmount > 0 && <small>Crédito aplicado: {currency.format(appliedVoucherAmount)}</small>}
              </label>
            )}
          </div>

          <button
            type="button"
            className="primary-button"
            style={{ width: '100%', marginTop: '12px', justifyContent: 'center' }}
            disabled={busy || !selectedItems.length}
            onClick={() => void submit()}
          >
            {busy ? 'Registrando…' : later ? `Retirada com Pix pendente · ${currency.format(netPayable)}` : `Gerar cobrança e registrar venda · ${currency.format(netPayable)}`}
          </button>

          <small style={{ display: 'block', marginTop: '8px', color: '#55665c' }}>
            Ative os avisos de Pix recebido no app do banco para acompanhar as vendas.
          </small>
        </aside>
      </div>
    </section>
  );
}

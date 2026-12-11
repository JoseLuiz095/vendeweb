import { Banknote, CheckCircle2, Copy, CreditCard, MessageCircle, QrCode, RefreshCw, Search, ShoppingBag } from 'lucide-react';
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
  total: number;
  paymentMethod: PaymentMethod;
  pixPayload: string;
  pixError: string;
  confirmed: boolean;
};

export default function CounterQuickCharge() {
  const { settings, products, orders, createManualOrder, confirmOrderPayment } = useStore();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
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
    setQuantities({});
    setCustomerName('');
    setCustomerPhone('');
    setOrderNotes('');
    setOrderSource('counter');
    setWhatsappImportOpen(false);
    setError('');
    setResult(null);
    setQrImage('');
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
    setBusy(true);
    setError('');
    try {
      const created = await createManualOrder({
        customerName: customerName.trim() || 'Cliente balcão',
        customerPhone: customerPhone.trim() || undefined,
        fulfillment: 'pickup',
        source: orderSource,
        paymentMethod,
        status: 'picked_up',
        received: paymentMethod !== 'pix',
        notes: orderNotes.trim() || undefined,
        items: selectedItems.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
          options: defaultOptionsForProduct(product),
        })),
        requestId: requestIdRef.current,
      });

      let pixPayload = '';
      let pixError = '';
      if (paymentMethod === 'pix') {
        try {
          pixPayload = buildPixPayloadWithAmount({
            receiptMode: settings.pixReceiptMode,
            copyPaste: settings.pixCopyPaste,
            key: settings.pixKey,
            receiver: settings.pixReceiver,
            city: settings.city || 'Linhares',
            amount: created.total,
            txid: `PED${created.orderNumber}`,
          });
        } catch (cause) {
          pixError = cause instanceof Error ? cause.message : 'Configure a chave ou Copia e Cola Pix nas configurações da loja.';
        }
      }

      setResult({
        orderId: created.orderId,
        orderNumber: created.orderNumber,
        total: created.total,
        paymentMethod,
        pixPayload,
        pixError,
        confirmed: paymentMethod !== 'pix',
      });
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
              placeholder="Buscar produto por nome ou código..."
            />
          </label>

          {availableProducts.length ? (
            <div className="ops-pdv-products">
              {availableProducts.map((product) => {
                const qty = quantities[product.id] || 0;
                const unit = product.promotionalPrice ?? product.price;
                const stockLeft = product.trackStock
                  ? Math.max(0, Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0))
                  : null;
                return (
                  <div key={product.id} className="ops-pdv-product">
                    <div>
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
              <span>Total</span>
              <strong>{currency.format(total)}</strong>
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
                className={paymentMethod === method ? 'primary-button compact-button' : 'secondary-button compact-button'}
                onClick={() => setPaymentMethod(method)}
              >
                <Icon size={15} />{label}
              </button>
            ))}
          </div>

          <div className="form-grid">
            <label className="full">
              Cliente <span className="optional-label">opcional</span>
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
          </div>

          <button
            type="button"
            className="primary-button"
            style={{ width: '100%', marginTop: '12px', justifyContent: 'center' }}
            disabled={busy || !selectedItems.length}
            onClick={() => void submit()}
          >
            {busy ? 'Registrando…' : `Gerar cobrança e registrar venda · ${currency.format(total)}`}
          </button>

          <small style={{ display: 'block', marginTop: '8px', color: '#55665c' }}>
            Ative os avisos de Pix recebido no app do banco para acompanhar as vendas.
          </small>
        </aside>
      </div>
    </section>
  );
}

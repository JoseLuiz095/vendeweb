import { CheckCircle2, Printer, QrCode, RefreshCw, Search, ShoppingBag, Users, UtensilsCrossed } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import { useCommercialSuite } from '../../services/commercialSuiteStore';
import type { Order, PaymentMethod, Product } from '../../types';
import { currency } from '../../utils/format';
import { buildPixPayloadWithAmount } from '../../utils/pix';
import { publicStorefrontUrl } from '../../utils/storefrontRoute';
import { buildOrderThermalHtml, openTableQrPrintWindow, openThermalPrintWindow, type ThermalWidth } from '../../utils/thermalPrintHtml';

const pad2 = (n: number) => String(n).padStart(2, '0');

export default function TablesAndWaiter() {
  const { settings, products, orders, createManualOrder, confirmOrderPayment, updateOrderStatuses, reloadOrders } = useStore();
  const { showToast } = useToast();
  const [suite, updateSuite] = useCommercialSuite(settings.id);
  const [tab, setTab] = useState<'waiter' | 'qrs'>('waiter');
  const tablesCount = suite.tablesCount || 15;
  const tables = useMemo(() => Array.from({ length: Math.max(1, Math.min(60, tablesCount)) }, (_, idx) => pad2(idx + 1)), [tablesCount]);
  const [selectedTable, setSelectedTable] = useState<string>('01');
  const [query, setQuery] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [waiterName, setWaiterName] = useState('');
  const [prepNotes, setPrepNotes] = useState('');
  const [splitCount, setSplitCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [closingQr, setClosingQr] = useState<{ table: string; total: number; qr: string } | null>(null);
  const [thermalWidth, setThermalWidth] = useState<ThermalWidth>('80mm');
  const reqRef = useRef<string>(crypto.randomUUID());

  const activeTableOrders = useMemo(() => {
    const map = new Map<string, Order[]>();
    const closedMap = suite.tableClosedAt || {};
    for (const order of orders) {
      if (order.status === 'cancelled' || order.status === 'delivered' || order.status === 'picked_up') continue;
      const match = /\[Mesa\s+([^\]]+)\]/i.exec(order.notes || '') || /Mesa\s+(\d+)/i.exec(order.customerName || '');
      if (!match) continue;
      const code = match[1].trim().padStart(2, '0');
      const closedAt = closedMap[code];
      if (closedAt && new Date(order.createdAt).getTime() <= new Date(closedAt).getTime()) continue;
      const list = map.get(code) || [];
      list.push(order);
      map.set(code, list);
    }
    return map;
  }, [orders, suite.tableClosedAt]);

  const availableProducts = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    return products.filter(
      (p) =>
        p.storeId === settings.id &&
        p.active &&
        p.availabilityStatus === 'available' &&
        p.stockStatus !== 'unavailable' &&
        (!term || `${p.name} ${p.internalCode || ''}`.toLocaleLowerCase('pt-BR').includes(term)),
    );
  }, [products, settings.id, query]);

  const selectedItems = useMemo(
    () =>
      Object.entries(quantities)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => {
          const product = products.find((p) => p.id === id);
          return product ? { product, qty } : null;
        })
        .filter((x): x is { product: Product; qty: number } => Boolean(x)),
    [quantities, products],
  );

  const draftTotal = useMemo(
    () => selectedItems.reduce((sum, { product, qty }) => sum + (product.promotionalPrice ?? product.price) * qty, 0),
    [selectedItems],
  );

  const selectedTableOrders = activeTableOrders.get(selectedTable) || [];
  const selectedTableOpenTotal = selectedTableOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);

  useEffect(() => {
    if (tab !== 'qrs' || !settings.slug) return;
    let active = true;
    const base = publicStorefrontUrl(settings.slug);
    void Promise.all(
      tables.map(async (code) => {
        const url = new URL(base);
        url.searchParams.set('mesa', code);
        const dataUrl = await QRCode.toDataURL(url.toString(), { errorCorrectionLevel: 'M', margin: 2, width: 220 });
        return [code, dataUrl] as const;
      }),
    ).then((entries) => {
      if (active) setQrMap(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [tab, tables, settings.slug]);

  const updateTablesCount = (next: number) => {
    const safe = Math.max(1, Math.min(60, Math.trunc(next) || 1));
    updateSuite((cur) => ({ ...cur, tablesCount: safe }));
  };

  const submitWaiterOrder = async (paymentMethod: PaymentMethod = 'confirm') => {
    if (busy || !selectedItems.length) return;
    setBusy(true);
    try {
      const noteParts = [`[Mesa ${selectedTable}]`];
      if (waiterName.trim()) noteParts.push(`Garçom: ${waiterName.trim()}`);
      if (prepNotes.trim()) noteParts.push(prepNotes.trim());

      const created = await createManualOrder({
        customerName: `Mesa ${selectedTable}`,
        fulfillment: 'pickup',
        source: 'counter',
        paymentMethod,
        status: 'preparing',
        received: false,
        notes: noteParts.join(' · '),
        items: selectedItems.map(({ product, qty }) => ({ productId: product.id, quantity: qty, options: [] })),
        requestId: reqRef.current,
      });

      reqRef.current = crypto.randomUUID();
      setQuantities({});
      setPrepNotes('');
      showToast(`Comanda #${created.orderNumber} lançada para Mesa ${selectedTable}!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Não foi possível lançar o pedido da mesa.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const printTableCommand = (order: Order) => {
    const html = buildOrderThermalHtml({
      storeName: settings.name,
      storePhone: settings.whatsapp,
      orderNumber: order.orderNumber,
      createdAt: new Date(order.createdAt).toLocaleString('pt-BR'),
      customerName: order.customerName,
      fulfillmentLabel: `Mesa ${selectedTable}`,
      paymentLabel: order.paymentMethod.toUpperCase(),
      paymentStatusLabel: order.paymentStatus === 'paid' ? 'Pago' : 'Em aberto',
      items: (order.items || []).map((i) => ({
        name: i.productName,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        total: i.itemTotal,
      })),
      subtotal: order.subtotal,
      total: order.total,
      notes: order.notes,
      width: thermalWidth,
    });
    openThermalPrintWindow(`Comanda Mesa ${selectedTable}`, html, thermalWidth);
  };

  const generateTablePix = async () => {
    if (selectedTableOpenTotal <= 0) return;
    try {
      const payload = buildPixPayloadWithAmount({
        receiptMode: settings.pixReceiptMode,
        copyPaste: settings.pixCopyPaste,
        key: settings.pixKey,
        receiver: settings.pixReceiver || settings.name,
        city: settings.city || 'Brasil',
        amount: selectedTableOpenTotal,
        txid: `MESA${selectedTable}`,
      });
      const qr = await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 2, width: 260 });
      setClosingQr({ table: selectedTable, total: selectedTableOpenTotal, qr });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Configure o PIX da loja nas configurações.', 'error');
    }
  };

  const closeAndSettleTable = async () => {
    if (!selectedTableOrders.length) return;
    setBusy(true);
    try {
      const pending = selectedTableOrders.filter((o) => o.paymentStatus !== 'paid');
      for (const order of pending) {
        await confirmOrderPayment(order.id);
      }
      await updateOrderStatuses(selectedTableOrders.map((o) => ({ orderId: o.id, status: 'picked_up' as const })));
      updateSuite((cur) => ({
        ...cur,
        tableClosedAt: { ...(cur.tableClosedAt || {}), [selectedTable]: new Date().toISOString() },
      }));
      setClosingQr(null);
      showToast(`Mesa ${selectedTable} fechada, paga e liberada!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao fechar mesa.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-page-content">
      <div className="admin-page-title">
        <div>
          <span className="eyebrow">ATENDIMENTO PRESENCIAL · ZUNU</span>
          <h1>Mesas e Pedido Garçom</h1>
          <p>Lance pedidos direto na mesa pelo celular, imprima comandas na térmica e gere QR Codes para autoatendimento.</p>
        </div>
        <div className="ops-toolbar">
          <select aria-label="Largura térmica" value={thermalWidth} onChange={(e) => setThermalWidth(e.target.value as ThermalWidth)}>
            <option value="80mm">Térmica 80mm</option>
            <option value="58mm">Térmica 58mm</option>
          </select>
          <button type="button" className="secondary-button" onClick={() => void reloadOrders({ silent: true })}>
            <RefreshCw size={16} />Atualizar mesas
          </button>
        </div>
      </div>

      <div className="ops-toolbar" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'waiter'} className={tab === 'waiter' ? 'primary-button' : 'secondary-button'} onClick={() => setTab('waiter')}>
          <UtensilsCrossed size={16} />Pedido Garçom &amp; Mapa
        </button>
        <button type="button" role="tab" aria-selected={tab === 'qrs'} className={tab === 'qrs' ? 'primary-button' : 'secondary-button'} onClick={() => setTab('qrs')}>
          <QrCode size={16} />QR Codes por Mesa
        </button>
      </div>

      {tab === 'waiter' ? (
        <div className="ops-pdv-layout">
          <section className="admin-card" style={{ margin: 0 }}>
            <div className="admin-card__header">
              <div>
                <h2>1. Escolha a mesa</h2>
                <p>Mesas com pedidos ativos aparecem destacadas.</p>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                Qtd. mesas:
                <input type="number" min={1} max={60} value={tablesCount} onChange={(e) => updateTablesCount(Number(e.target.value))} style={{ width: 68 }} />
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 8, marginBottom: 16 }}>
              {tables.map((code) => {
                const count = activeTableOrders.get(code)?.length || 0;
                const active = selectedTable === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setSelectedTable(code);
                      setClosingQr(null);
                    }}
                    className={active ? 'primary-button' : 'secondary-button'}
                    style={{ flexDirection: 'column', padding: '10px 6px', gap: 2, borderColor: count > 0 ? '#16a34a' : undefined }}
                  >
                    <strong>Mesa {code}</strong>
                    <small>{count > 0 ? `${count} ped.` : 'Livre'}</small>
                  </button>
                );
              })}
            </div>

            <label className="counter-period-search" style={{ width: '100%', marginBottom: 10 }}>
              <Search size={17} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar item do cardápio..." />
            </label>

            <div className="ops-pdv-products">
              {availableProducts.map((product) => {
                const qty = quantities[product.id] || 0;
                const unit = product.promotionalPrice ?? product.price;
                return (
                  <div key={product.id} className="ops-pdv-product">
                    <div>
                      <strong>{product.name}</strong>
                      <small>{currency.format(unit)}</small>
                    </div>
                    <div className="ops-pdv-qty">
                      <button type="button" disabled={qty <= 0 || busy} onClick={() => setQuantities((c) => ({ ...c, [product.id]: Math.max(0, qty - 1) }))}>-</button>
                      <span>{qty}</span>
                      <button type="button" disabled={busy} onClick={() => setQuantities((c) => ({ ...c, [product.id]: qty + 1 }))}>+</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <aside className="admin-card" style={{ margin: 0 }}>
            <span className="eyebrow">MESA {selectedTable}</span>
            <h2>Comanda e Fechamento</h2>

            <div className="form-grid" style={{ marginTop: 8 }}>
              <label>
                Garçom / Atendente
                <input value={waiterName} onChange={(e) => setWaiterName(e.target.value)} placeholder="Ex.: Carlos" />
              </label>
              <label>
                Observação de preparo
                <input value={prepNotes} onChange={(e) => setPrepNotes(e.target.value)} placeholder="Ex.: sem cebola, bem passado" />
              </label>
            </div>

            <button
              type="button"
              className="primary-button"
              style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
              disabled={busy || !selectedItems.length}
              onClick={() => void submitWaiterOrder('confirm')}
            >
              <ShoppingBag size={16} />
              {busy ? 'Enviando...' : `Lançar na Mesa ${selectedTable} · ${currency.format(draftTotal)}`}
            </button>

            <hr style={{ margin: '14px 0', border: 0, borderTop: '1px solid #e5e7eb' }} />

            <h3>Pedidos ativos na Mesa {selectedTable}</h3>
            {selectedTableOrders.length === 0 ? (
              <p className="analytics-empty">Nenhum pedido ativo nesta mesa.</p>
            ) : (
              <div className="ops-stack">
                {selectedTableOrders.map((order) => (
                  <article key={order.id} className="ops-alert-row" style={{ alignItems: 'center' }}>
                    <div>
                      <strong>Pedido #{order.orderNumber} · {currency.format(order.total)}</strong>
                      <p>{order.paymentStatus === 'paid' ? 'Pago' : 'Em aberto'} · {(order.items || []).map((i) => `${i.quantity}x ${i.productName}`).join(', ')}</p>
                    </div>
                    <button type="button" className="secondary-button compact-button" onClick={() => printTableCommand(order)}>
                      <Printer size={14} />Comanda
                    </button>
                  </article>
                ))}

                <div className="ops-kpi-strip">
                  <article className="ops-kpi-card is-info">
                    <span>Total da mesa</span>
                    <strong>{currency.format(selectedTableOpenTotal)}</strong>
                  </article>
                  <article className="ops-kpi-card is-ok">
                    <span>Por pessoa ({splitCount})</span>
                    <strong>{currency.format(selectedTableOpenTotal / Math.max(1, splitCount))}</strong>
                  </article>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={16} /> Dividir conta por:
                  <input type="number" min={1} max={30} value={splitCount} onChange={(e) => setSplitCount(Math.max(1, Number(e.target.value) || 1))} style={{ width: 64 }} />
                </label>

                <div className="ops-toolbar">
                  <button type="button" className="secondary-button" onClick={() => void generateTablePix()}>
                    <QrCode size={16} />Gerar PIX da mesa
                  </button>
                  <button type="button" className="primary-button" disabled={busy} onClick={() => void closeAndSettleTable()}>
                    <CheckCircle2 size={16} />Fechar e confirmar pago
                  </button>
                </div>

                {closingQr && closingQr.table === selectedTable && (
                  <div className="ops-pdv-qr-box" style={{ marginTop: 10 }}>
                    <strong>PIX Mesa {closingQr.table} · {currency.format(closingQr.total)}</strong>
                    <img src={closingQr.qr} alt={`PIX Mesa ${closingQr.table}`} />
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      ) : (
        <section className="admin-card">
          <div className="admin-card__header">
            <div>
              <h2>Plaquinhas QR Code das Mesas</h2>
              <p>O cliente escaneia com a câmera do celular e faz o pedido sem baixar app, já identificado na mesa.</p>
            </div>
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                const list = tables.filter((c) => qrMap[c]).map((c) => ({ code: c, qrDataUrl: qrMap[c] }));
                if (list.length) openTableQrPrintWindow(settings.name, list);
              }}
            >
              <Printer size={16} />Imprimir QR Codes
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14 }}>
            {tables.map((code) => (
              <article key={code} className="admin-card" style={{ margin: 0, textAlign: 'center', padding: 12 }}>
                <strong style={{ display: 'block', marginBottom: 4 }}>{settings.name}</strong>
                <span className="eyebrow">MESA {code}</span>
                {qrMap[code] ? <img src={qrMap[code]} alt={`QR Mesa ${code}`} style={{ width: 150, height: 150, margin: '8px auto' }} /> : <p>Gerando...</p>}
                <small style={{ display: 'block', color: '#555' }}>Aponte a câmera para pedir</small>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

import { ArrowLeftRight, Printer, Search, Ticket } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import { createVoucherCode, loadCommercialSuite, syncCommercialSuiteFromServer, updateCommercialSuite, type ExchangeVoucher } from '../../services/commercialSuiteStore';
import { currency } from '../../utils/format';
import { createId } from '../../utils/id';
import { buildExchangeVoucherThermalHtml, openThermalPrintWindow } from '../../utils/thermalPrintHtml';

export default function ExchangeVoucherTab() {
  const { settings, orders, products } = useStore();
  const { showToast } = useToast();
  const [suite, setSuite] = useState(() => loadCommercialSuite(settings.id));
  useEffect(() => {
    void syncCommercialSuiteFromServer(settings.id).then(setSuite);
  }, [settings.id]);
  const [orderQuery, setOrderQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [returnedIds, setReturnedIds] = useState<Record<string, boolean>>({});
  const [newProductId, setNewProductId] = useState('');
  const [newItems, setNewItems] = useState<Array<{ productId: string; name: string; price: number }>>([]);

  const matchedOrders = useMemo(() => {
    const q = orderQuery.trim().toLocaleLowerCase('pt-BR');
    if (!q) return orders.slice(0, 10);
    return orders.filter(
      (o) =>
        String(o.orderNumber).includes(q) ||
        o.customerName.toLocaleLowerCase('pt-BR').includes(q) ||
        (o.customerPhone || '').includes(q),
    ).slice(0, 15);
  }, [orders, orderQuery]);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || null;

  const returnedTotal = useMemo(() => {
    if (!selectedOrder?.items) return 0;
    return selectedOrder.items
      .filter((item) => returnedIds[item.id])
      .reduce((sum, item) => sum + Number(item.itemTotal || 0), 0);
  }, [selectedOrder, returnedIds]);

  const newTotal = useMemo(() => newItems.reduce((sum, item) => sum + item.price, 0), [newItems]);
  const balance = Math.round((returnedTotal - newTotal) * 100) / 100;

  const addNewProduct = () => {
    const product = products.find((p) => p.id === newProductId);
    if (!product) return;
    setNewItems((cur) => [...cur, { productId: product.id, name: product.name, price: product.promotionalPrice ?? product.price }]);
    setNewProductId('');
  };

  const finalizeExchange = () => {
    if (!selectedOrder) return;
    const returnedNames = (selectedOrder.items || []).filter((i) => returnedIds[i.id]).map((i) => `${i.quantity}x ${i.productName}`);
    if (!returnedNames.length) {
      showToast('Marque pelo menos 1 item devolvido.', 'error');
      return;
    }

    const voucher: ExchangeVoucher = {
      id: createId(),
      code: createVoucherCode(),
      customerName: selectedOrder.customerName,
      customerPhone: selectedOrder.customerPhone,
      originalOrderNumber: selectedOrder.orderNumber,
      returnedItems: returnedNames,
      newItems: newItems.map((i) => i.name),
      creditAmount: Math.max(0, balance),
      remainingAmount: Math.max(0, balance),
      status: balance > 0 ? 'active' : 'used',
      createdAt: new Date().toISOString(),
    };

    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      vouchers: [voucher, ...cur.vouchers],
    }));
    setSuite(updated);
    setReturnedIds({});
    setNewItems([]);

    const html = buildExchangeVoucherThermalHtml({
      storeName: settings.name,
      voucherCode: voucher.code,
      customerName: voucher.customerName,
      returnedItems: voucher.returnedItems,
      newItems: voucher.newItems,
      creditAmount: voucher.creditAmount,
      createdAt: new Date(voucher.createdAt).toLocaleString('pt-BR'),
    });
    openThermalPrintWindow(`Vale-Troca ${voucher.code}`, html, '80mm');
    showToast(balance > 0 ? `Vale-troca ${voucher.code} emitido (${currency.format(balance)})!` : 'Troca registrada!', 'success');
  };

  return (
    <div className="ops-stack">
      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <span className="eyebrow">MODA &amp; VAREJO · FLUXSON</span>
            <h2>Trocas e Vale-Troca</h2>
            <p>Localize a venda, marque as peças devolvidas, bipe as novas e emita o cupom de vale-troca com código de barras.</p>
          </div>
          <ArrowLeftRight size={22} />
        </div>

        <label className="counter-period-search" style={{ width: '100%', marginBottom: 12 }}>
          <Search size={17} />
          <input
            type="search"
            value={orderQuery}
            onChange={(e) => setOrderQuery(e.target.value)}
            placeholder="Buscar pedido por número, nome do cliente ou telefone..."
          />
        </label>

        <div className="ops-stack" style={{ maxHeight: 220, overflowY: 'auto' }}>
          {matchedOrders.map((order) => (
            <button
              key={order.id}
              type="button"
              onClick={() => {
                setSelectedOrderId(order.id);
                setReturnedIds({});
              }}
              className={selectedOrderId === order.id ? 'primary-button' : 'secondary-button'}
              style={{ justifyContent: 'space-between' }}
            >
              <span>#{order.orderNumber} · {order.customerName}</span>
              <strong>{currency.format(order.total)}</strong>
            </button>
          ))}
        </div>

        {selectedOrder && (
          <div style={{ marginTop: 16 }}>
            <h3>Itens do Pedido #{selectedOrder.orderNumber}</h3>
            <div className="ops-stack" style={{ marginBottom: 12 }}>
              {(selectedOrder.items || []).map((item) => (
                <label key={item.id} className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={Boolean(returnedIds[item.id])}
                    onChange={(e) => setReturnedIds((cur) => ({ ...cur, [item.id]: e.target.checked }))}
                  />
                  <span>Devolver: {item.quantity}x {item.productName} ({currency.format(item.itemTotal)})</span>
                </label>
              ))}
            </div>

            <div className="form-grid">
              <label>
                Adicionar nova peça na troca (opcional)
                <select value={newProductId} onChange={(e) => setNewProductId(e.target.value)}>
                  <option value="">Selecione um produto...</option>
                  {products.filter((p) => p.storeId === settings.id && p.active).map((p) => (
                    <option key={p.id} value={p.id}>{p.name} · {currency.format(p.promotionalPrice ?? p.price)}</option>
                  ))}
                </select>
              </label>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button type="button" className="secondary-button" onClick={addNewProduct} disabled={!newProductId}>
                  Adicionar peça
                </button>
              </div>
            </div>

            {newItems.length > 0 && (
              <ul style={{ marginTop: 8 }}>
                {newItems.map((i, idx) => (
                  <li key={idx}>{i.name} · {currency.format(i.price)}</li>
                ))}
              </ul>
            )}

            <div className="ops-kpi-strip" style={{ marginTop: 12 }}>
              <article className="ops-kpi-card is-info"><span>Devolvido</span><strong>{currency.format(returnedTotal)}</strong></article>
              <article className="ops-kpi-card is-info"><span>Novas peças</span><strong>{currency.format(newTotal)}</strong></article>
              <article className={`ops-kpi-card ${balance >= 0 ? 'is-ok' : 'is-warn'}`}>
                <span>{balance >= 0 ? 'Crédito / Vale-Troca' : 'Diferença a cobrar'}</span>
                <strong>{currency.format(Math.abs(balance))}</strong>
              </article>
            </div>

            <button type="button" className="primary-button" style={{ marginTop: 10 }} onClick={finalizeExchange}>
              <Printer size={16} />Finalizar troca e imprimir cupom
            </button>
          </div>
        )}
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Vales-Troca Emitidos</h2>
            <p>Use o código VT-... no PDV Express para abater o crédito na próxima compra.</p>
          </div>
          <Ticket size={20} />
        </div>
        {suite.vouchers.length === 0 ? (
          <p className="analytics-empty">Nenhum vale-troca emitido ainda.</p>
        ) : (
          <div className="ops-stack">
            {suite.vouchers.slice(0, 20).map((v) => (
              <article key={v.id} className="ops-alert-row">
                <div>
                  <strong>{v.code} · {v.customerName}</strong>
                  <p>Saldo: {currency.format(v.remainingAmount)} · Status: {v.status === 'active' ? 'Ativo' : 'Utilizado'}</p>
                </div>
                <button
                  type="button"
                  className="secondary-button compact-button"
                  onClick={() =>
                    openThermalPrintWindow(
                      `Vale-Troca ${v.code}`,
                      buildExchangeVoucherThermalHtml({
                        storeName: settings.name,
                        voucherCode: v.code,
                        customerName: v.customerName,
                        returnedItems: v.returnedItems,
                        newItems: v.newItems,
                        creditAmount: v.creditAmount,
                        createdAt: new Date(v.createdAt).toLocaleString('pt-BR'),
                      }),
                      '80mm',
                    )
                  }
                >
                  <Printer size={14} />Reimprimir
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

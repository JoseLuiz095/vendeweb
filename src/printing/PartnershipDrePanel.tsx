import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSpreadsheet, Users } from 'lucide-react';
import type { FinancialEntry, InventoryMovement, Order } from '../types';
import {
  buildOrderRevenuePartnershipReport,
  buildPartnershipReport,
  DEFAULT_ORDER_SPLIT_CONFIG,
} from './partnership';
import { partnershipApi, type PartnershipData } from './partnershipApi';
import { currency } from '../utils/format';

export default function PartnershipDrePanel({
  storeId,
  month,
  entries,
  orders = [],
}: {
  storeId: string;
  month: string;
  entries: FinancialEntry[] | undefined;
  orders?: Order[];
}) {
  const [data, setData] = useState<PartnershipData>();
  const [movements, setMovements] = useState<Pick<InventoryMovement, 'inventoryItemId' | 'quantityDelta' | 'totalCost' | 'createdAt'>[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void partnershipApi
      .load(storeId)
      .then(async (p) => {
        if (!active) return;
        const m =
          p.settings.enabled && (p.settings.split_mode || 'monthly_profit') === 'monthly_profit'
            ? await partnershipApi.monthConsumption(storeId, month)
            : [];
        if (active) {
          setData(p);
          setMovements(m);
          setError('');
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [storeId, month]);

  const splitMode = data?.settings.split_mode || 'monthly_profit';

  const orderReport = useMemo(() => {
    if (!data?.settings.enabled || splitMode !== 'order_revenue') return null;
    return buildOrderRevenuePartnershipReport({
      month,
      orders,
      partners: data.partners,
      reserveBps: data.settings.company_reserve_bps,
      filamentAllowanceBps: data.settings.filament_allowance_bps ?? DEFAULT_ORDER_SPLIT_CONFIG.filament_allowance_bps,
    });
  }, [data, splitMode, month, orders]);

  const report = useMemo(() => {
    if (!data?.settings.enabled || splitMode !== 'monthly_profit' || !entries) return null;
    return buildPartnershipReport({
      month,
      entries,
      movements,
      owners: data.owners,
      partners: data.partners,
      reserveBps: data.settings.company_reserve_bps,
    });
  }, [data, splitMode, entries, movements, month]);

  if (error) return <p role="alert" className="p3-error">{error}</p>;

  if (orderReport) {
    return (
      <section className="p3-two-columns" aria-label="Divisão automática por pedido">
        <div className="p3-panel">
          <div className="p3-section-heading">
            <div>
              <span className="p3-eyebrow">DIVISÃO POR PEDIDO</span>
              <h2>
                <FileSpreadsheet size={18} aria-hidden="true" /> Faturamento de {month}
              </h2>
            </div>
          </div>
          <div className="p3-batch-table-wrap">
            <table className="p3-batch-table">
              <tbody>
                {orderReport.dre.map((line) => (
                  <tr key={line.key} style={line.kind === 'revenue' ? { fontWeight: 700 } : undefined}>
                    <td>{line.label}</td>
                    <td style={{ textAlign: 'right' }}>{currency.format(line.cents / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            {orderReport.splitOrdersCount} pedido(s) recebido(s) já com divisão gravada · A receber no mês:{' '}
            <strong>{currency.format(orderReport.pendingOrdersCents / 100)}</strong> ({orderReport.pendingOrdersCount} pedido(s)).
          </p>
          {orderReport.unassignedPaidCount > 0 && (
            <p className="p3-inline-warning" role="status">
              {orderReport.unassignedPaidCount} pedido(s) recebido(s) ({currency.format(orderReport.unassignedPaidCents / 100)}) ainda sem
              sócio de impressão definido. <Link to="/admin/pedidos">Definir em Pedidos</Link>
            </p>
          )}
        </div>

        <div className="p3-panel">
          <div className="p3-section-heading">
            <div>
              <span className="p3-eyebrow">ACERTO ENTRE SÓCIOS</span>
              <h2>
                <Users size={18} aria-hidden="true" /> Quanto cada um recebe
              </h2>
            </div>
          </div>
          <div className="p3-batch-table-wrap">
            <table className="p3-batch-table">
              <thead>
                <tr>
                  <th>Sócio</th>
                  <th>Impressos</th>
                  <th>Cota</th>
                  <th>Ajuda filamento</th>
                  <th>Total a receber</th>
                </tr>
              </thead>
              <tbody>
                {orderReport.partners.map((p) => (
                  <tr key={p.partnerId}>
                    <td><strong>{p.name}</strong></td>
                    <td>{p.printedOrdersCount}</td>
                    <td>{currency.format(p.baseShareCents / 100)}</td>
                    <td>{currency.format(p.filamentAllowanceCents / 100)}</td>
                    <td><strong>{currency.format(p.toReceiveCents / 100)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Parte da empresa ({data?.settings.company_reserve_bps ? data.settings.company_reserve_bps / 100 : 0}%):{' '}
            <strong>{currency.format(orderReport.companyCents / 100)}</strong>. A ajuda de custo de filamento vai integralmente para quem
            imprimiu cada pedido.
          </p>
        </div>
      </section>
    );
  }

  if (!report) return null;

  return (
    <section className="p3-two-columns" aria-label="DRE e acerto da sociedade">
      <div className="p3-panel">
        <div className="p3-section-heading">
          <div>
            <span className="p3-eyebrow">DRE SIMPLIFICADO</span>
            <h2>
              <FileSpreadsheet size={18} aria-hidden="true" /> Resultado de {month}
            </h2>
          </div>
        </div>
        <div className="p3-batch-table-wrap">
          <table className="p3-batch-table">
            <tbody>
              {report.dre.map((line) => (
                <tr key={line.key} style={line.kind === 'result' ? { fontWeight: 700 } : undefined}>
                  <td>{line.label}</td>
                  <td style={{ textAlign: 'right' }}>{currency.format(line.cents / 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="p3-panel">
        <div className="p3-section-heading">
          <div>
            <span className="p3-eyebrow">ACERTO ENTRE SÓCIOS</span>
            <h2>
              <Users size={18} aria-hidden="true" /> Quanto cada um recebe
            </h2>
          </div>
        </div>
        <div className="p3-batch-table-wrap">
          <table className="p3-batch-table">
            <thead>
              <tr>
                <th>Sócio</th>
                <th>Filamento próprio</th>
                <th>Lucro ({report.partners.map((p) => `${p.shareBps / 100}%`).join(' / ')})</th>
                <th>Total a receber</th>
              </tr>
            </thead>
            <tbody>
              {report.partners.map((p) => (
                <tr key={p.partnerId}>
                  <td><strong>{p.name}</strong></td>
                  <td>{currency.format(p.materialCents / 100)}</td>
                  <td>{currency.format(p.profitShareCents / 100)}</td>
                  <td><strong>{currency.format(p.toReceiveCents / 100)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>Reserva que fica na empresa: <strong>{currency.format(report.reserveCents / 100)}</strong>. Compras pagas no mês ({currency.format(report.purchasesCents / 100)}) entram no DRE conforme o consumo do estoque.</p>
      </div>
    </section>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Users } from 'lucide-react';
import type { FinancialEntry, InventoryMovement } from '../types';
import { buildPartnershipReport } from './partnership';
import { partnershipApi, type PartnershipData } from './partnershipApi';
import { currency } from '../utils/format';

export default function PartnershipDrePanel({
  storeId,
  month,
  entries,
}: {
  storeId: string;
  month: string;
  entries: FinancialEntry[] | undefined;
}) {
  const [data, setData] = useState<PartnershipData>();
  const [movements, setMovements] = useState<Pick<InventoryMovement, 'inventoryItemId' | 'quantityDelta' | 'totalCost' | 'createdAt'>[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.all([partnershipApi.load(storeId), partnershipApi.monthConsumption(storeId, month)])
      .then(([p, m]) => {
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

  const report = useMemo(() => {
    if (!data?.settings.enabled || !entries) return null;
    return buildPartnershipReport({
      month,
      entries,
      movements,
      owners: data.owners,
      partners: data.partners,
      reserveBps: data.settings.company_reserve_bps,
    });
  }, [data, entries, movements, month]);

  if (error) return <p role="alert" className="p3-error">{error}</p>;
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

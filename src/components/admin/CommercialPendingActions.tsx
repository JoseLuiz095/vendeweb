import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useCommercialSuite } from '../../services/commercialSuiteStore';
import { getCommercialPendingActions } from '../../utils/commercialPendingActions';

export default function CommercialPendingActions({ storeId, timezone }: { storeId: string; timezone: string }) {
  const [suite] = useCommercialSuite(storeId);
  const formatDate = (zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  let parts: Intl.DateTimeFormatPart[];
  try { parts = formatDate(timezone); } catch { parts = formatDate('America/Sao_Paulo'); }
  const part = (name: string) => parts.find(p => p.type === name)?.value || '';
  const actions = getCommercialPendingActions(suite, [part('year'), part('month'), part('day')].join('-'));
  if (actions.length === 0) return null;
  return <section className="admin-card dashboard-today-card" aria-labelledby="commercial-pending-title">
    <h2 id="commercial-pending-title">Fazer agora · Central Comercial</h2>
    <div className="dashboard-today-grid">
      {actions.map(a => <Link key={a.to} to={a.to} className="dashboard-today-metric is-attention">
        <span><small>{a.label}</small><strong>{a.count}</strong></span><ArrowUpRight size={15} aria-hidden="true" />
      </Link>)}
    </div>
  </section>;
}

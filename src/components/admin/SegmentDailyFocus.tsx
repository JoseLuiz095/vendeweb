import { ArrowUpRight, CheckSquare, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getBusinessSegment, type BusinessSegment } from '../../segments/businessSegments';
import { getSegmentPlaybook } from '../../segments/segmentPlaybooks';

export function SegmentDailyFocus({
  segmentId,
  pendingOrders = 0,
  lowStockCount = 0,
  scheduledToday = 0,
}: {
  segmentId: BusinessSegment;
  pendingOrders?: number;
  lowStockCount?: number;
  scheduledToday?: number;
}) {
  const segment = getBusinessSegment(segmentId);
  const playbook = getSegmentPlaybook(segment.id);

  return (
    <section className="admin-card segment-daily-focus" aria-labelledby="segment-daily-focus-title">
      <div className="admin-card__header">
        <div>
          <span className="eyebrow">RESUMO OPERACIONAL · {segment.label.toUpperCase()}</span>
          <h2 id="segment-daily-focus-title">Foco do dia · {segment.label}</h2>
          <p>{playbook.dailyFocusTitle}</p>
        </div>
        <Sparkles size={20} aria-hidden="true" />
      </div>

      <div className="ops-pill-row" aria-label="Resumo de hoje">
        <span className={`ops-pill ${pendingOrders > 0 ? 'is-info' : 'is-neutral'}`}>
          {pendingOrders} em andamento
        </span>
        <span className={`ops-pill ${scheduledToday > 0 ? 'is-info' : 'is-neutral'}`}>
          {scheduledToday} agendado(s) hoje
        </span>
        <span className={`ops-pill ${lowStockCount > 0 ? 'is-warn' : 'is-ok'}`}>
          {lowStockCount > 0 ? `${lowStockCount} alerta(s) de estoque` : 'Estoque sob controle'}
        </span>
      </div>

      <div className="ops-quick-grid">
        {playbook.quickActions.map((action) => (
          <Link key={action.to + action.label} to={action.to} className="ops-quick-card">
            <span>
              <strong>{action.label}</strong>
              <small>{action.hint}</small>
            </span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        ))}
      </div>

      <details className="operational-details ops-disclosure" style={{ marginTop: '12px' }}>
        <summary>
          <span><CheckSquare size={15} aria-hidden="true" /> Checklist diário sugerido para {segment.label}</span>
        </summary>
        <ul>
          {playbook.dailyChecklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

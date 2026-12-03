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
          <span className="eyebrow">PAINEL INTELIGENTE · {segment.label.toUpperCase()}</span>
          <h2 id="segment-daily-focus-title">Foco do dia · {segment.label}</h2>
          <p>{playbook.dailyFocusTitle}</p>
        </div>
        <Sparkles size={20} aria-hidden="true" />
      </div>

      <p style={{ margin: '0 0 12px' }}>
        <strong>Resumo rápido:</strong> {pendingOrders} em andamento · {scheduledToday} agendado(s) hoje · {lowStockCount} alerta(s) de estoque.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
        {playbook.quickActions.map((action) => (
          <Link
            key={action.to + action.label}
            to={action.to}
            className="secondary-button"
            style={{ minHeight: '52px', justifyContent: 'space-between', textAlign: 'left', padding: '10px 14px' }}
          >
            <span>
              <strong style={{ display: 'block' }}>{action.label}</strong>
              <small style={{ display: 'block', fontWeight: 400 }}>{action.hint}</small>
            </span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        ))}
      </div>

      <details className="operational-details" style={{ marginTop: '12px' }}>
        <summary><CheckSquare size={15} aria-hidden="true" /> Checklist diário sugerido para {segment.label}</summary>
        <ul>
          {playbook.dailyChecklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

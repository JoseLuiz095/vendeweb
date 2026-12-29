import {operationIcon} from './operationIcons';
import { ArrowUpRight, CheckSquare, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getBusinessSegment, type BusinessSegment } from '../../segments/businessSegments';
import { visibleAdminShortcuts, type AdminShortcutAccess } from '../../segments/adminShortcutPolicy';
import { getSegmentPlaybook } from '../../segments/segmentPlaybooks';
import { SmoothCollapse } from '../ui/MotionPrimitives';

export function SegmentDailyFocus({
  segmentId,
  access,
  pendingOrders,
  lowStockCount,
  scheduledToday,
  metricsUnavailable = false,
  showMetrics = true,
  expandChecklist = false,
}: {
  segmentId: BusinessSegment;
  access: AdminShortcutAccess;
  metricsUnavailable?: boolean;
  showMetrics?: boolean;
  expandChecklist?: boolean;
  pendingOrders?: number;
  lowStockCount?: number;
  scheduledToday?: number;
}) {
  const segment = getBusinessSegment(segmentId);
  const playbook = getSegmentPlaybook(segment.id);
  const actions = visibleAdminShortcuts(playbook.quickActions, access);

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

      {showMetrics && !access.limited && <div className="ops-pill-row" aria-label="Resumo de hoje">
        {pendingOrders == null || scheduledToday == null ? <span className="ops-pill is-neutral">{metricsUnavailable ? 'Indicadores indisponíveis · confira Pedidos' : 'Consultando indicadores de pedidos…'}</span> : <>
          <span className={`ops-pill ${pendingOrders > 0 ? 'is-info' : 'is-neutral'}`}>{pendingOrders} pedido(s) em andamento</span>
          <span className={`ops-pill ${scheduledToday > 0 ? 'is-info' : 'is-neutral'}`}>{scheduledToday} pedido(s) agendado(s) hoje</span>
        </>}
        {lowStockCount != null && <span className={`ops-pill ${lowStockCount > 0 ? 'is-warn' : 'is-ok'}`}>
          {lowStockCount > 0 ? `${lowStockCount} produto(s) com estoque baixo` : 'Nenhum alerta nos produtos com estoque controlado'}
        </span>}
      </div>}

      {actions.length > 0 && <div className="ops-quick-grid">
        {actions.map((action) => {const Icon=operationIcon(action.to);return (
          <Link key={action.to + action.label} to={action.to} className="ops-quick-card">
            <Icon className="vw-quick-icon" aria-hidden="true"/>
            <span>
              <strong>{action.label}</strong>
              <small>{action.hint}</small>
            </span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        )})}
      </div>}

      {!access.limited && <div style={{ marginTop: '12px' }}><SmoothCollapse defaultOpen={expandChecklist} className="operational-details ops-disclosure" variant="bare" title={<span className="vw-inline-icon"><CheckSquare size={15} aria-hidden="true" /> Checklist diário sugerido para {segment.label}</span>}>
        <ul>
          {playbook.dailyChecklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </SmoothCollapse></div>}
    </section>
  );
}

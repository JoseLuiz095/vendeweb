import { useStore } from '../../contexts/StoreContext';
import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LoadingState } from '../../components/ui/AsyncState';

const QuotesAndSimulatorsTab = lazy(() => import('../../components/admin/commercial/QuotesAndSimulatorsTab'));
const ServiceOrdersTab = lazy(() => import('../../components/admin/commercial/ServiceOrdersTab'));
const CreditAndCarneTab = lazy(() => import('../../components/admin/commercial/CreditAndCarneTab'));
const WorkAgendaTab = lazy(() => import('../../components/admin/commercial/WorkAgendaTab'));
const XmlLabelsAndStockTab = lazy(() => import('../../components/admin/commercial/XmlLabelsAndStockTab'));
const TeamCrmAndImportTab = lazy(() => import('../../components/admin/commercial/TeamCrmAndImportTab'));

const TABS = [
  { id: 'orcamentos', label: 'Orçamentos, Vidraçaria & Serralheria' },
  { id: 'os', label: 'Ordens de Serviço (O.S.)' },
  { id: 'crediario', label: 'Crediário & Carnê' },
  { id: 'agenda-obras', label: 'Agenda de Medição/Obras' },
  { id: 'etiquetas-xml', label: 'XML NF-e, Etiquetas & Peças' },
  { id: 'equipe-importacao', label: 'Comissões, CRM & Planilhas' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export default function CommercialSuite() {
  const { settings } = useStore();
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('aba');
  const activeTab: TabId = TABS.some((t) => t.id === rawTab) ? (rawTab as TabId) : 'orcamentos';

  const selectTab = (next: TabId) => {
    const updated = new URLSearchParams(params);
    updated.set('aba', next);
    setParams(updated, { replace: true });
  };

  return (
    <div className="admin-page-content">
      <div className="admin-page-title">
        <div>
          <span className="eyebrow">GESTÃO COMERCIAL MULTI-SEGMENTO · FLUXSON</span>
          <h1>Central Comercial, O.S. &amp; Estoque</h1>
          <p>Orçamentos em PDF com PIX, simuladores m² e plano de corte 6m, O.S., crediário, entrada XML NF-e e etiquetas.</p>
        </div>
      </div>

      <div className="ops-toolbar" role="tablist" aria-label="Módulos comerciais">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={activeTab === t.id ? 'primary-button compact-button' : 'secondary-button compact-button'}
            onClick={() => selectTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Suspense fallback={<LoadingState label="Carregando módulo comercial..." />}>
        {activeTab === 'orcamentos' && <QuotesAndSimulatorsTab key={settings.id} />}
        {activeTab === 'os' && <ServiceOrdersTab key={settings.id} />}
        {activeTab === 'crediario' && <CreditAndCarneTab key={settings.id} />}
        {activeTab === 'agenda-obras' && <WorkAgendaTab key={settings.id} />}
        {activeTab === 'etiquetas-xml' && <XmlLabelsAndStockTab key={settings.id} />}
        {activeTab === 'equipe-importacao' && <TeamCrmAndImportTab key={settings.id} />}
      </Suspense>
    </div>
  );
}

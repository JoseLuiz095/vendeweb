import QueueEstimate from './QueueEstimate';
import { dashboardErrorMessage } from '../utils/dashboardErrors';
import PrintingQueuePlanner from './PrintingQueuePlanner';
import SalesNextSteps from '../workbench/SalesNextSteps';
import WorkspaceTour from '../workbench/WorkspaceTour';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Box,
  Boxes,
  Calculator,
  ChevronRight,
  ChevronDown,
  ClipboardList,
  ExternalLink,
  FileCheck2,
  Layers3,
  LayoutDashboard,
  LayoutGrid,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../contexts/StoreContext';
import { moduleIsActive, type BusinessStatus } from '../platform/api';
import { dashboardApi, type DashboardMetrics } from '../services/dashboardApi';
import { printingApi, type PrintSource } from '../modules/printing3d';
import { modulesApi } from '../modules/api';
import type { PrintCosts } from '../modules/types';
import PrintCalculator, { type PrintCalculatorSnapshot } from '../modules/components/PrintCalculator';
import PrintingWorkspace from '../modules/components/PrintingWorkspace';
import CustomPanel, { type CalculatorQuotePrefill } from '../modules/components/CustomPanel';
import PrintingCatalog from './PrintingCatalog';
import PrintingCapacity from './PrintingCapacity';
import PrintingEventKits from './PrintingEventKits';
import PrintingOrders from './PrintingOrders';
import PrintingFinance from './PrintingFinance';
import PrintingMaterials from './PrintingMaterials';
import PrintingPartnership from './PrintingPartnership';
import CalculatorProductBuilder from './CalculatorProductBuilder';
import type { ExternalModelPrefill } from './ExternalModelDialog';
import type { StlCalculatedPayload } from './StlEstimatorPanel';
import { usePrintingOfficeData } from './usePrintingOfficeData';
import { printingSections, type PrintingSection } from './officeModel';
import { printingTourSteps } from './officeTourSteps';
import { currency } from '../utils/format';
import { publicStorefrontPath } from '../utils/storefrontRoute';
import {
  ADMIN_ACCESS_MODE_EVENT,
  ADMIN_ACCESS_MODE_KEY,
  isRouteVisibleInAccessMode,
  readAdminAccessMode,
  writeAdminAccessMode,
  type AdminAccessMode,
} from '../utils/adminAccessMode';
import '../modules/modules.css';
import './printing-office.css';

const ExternalModelDialog = lazy(() => import('./ExternalModelDialog'));

const officeNavItems: Array<{
  section: PrintingSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { section: 'overview', label: 'Mesa de trabalho', icon: LayoutDashboard },
  { section: 'costs', label: 'Calculadora', icon: Calculator },
  { section: 'catalog', label: 'Catálogo', icon: Box },
  { section: 'quotes', label: 'Orçamentos', icon: ClipboardList },
  { section: 'production', label: 'Fila 3D', icon: Printer },
  { section: 'materials', label: 'Filamentos', icon: Layers3 },
  { section: 'orders', label: 'Pedidos', icon: ShoppingBag },
  { section: 'finance', label: 'Caixa', icon: Wallet },
  { section: 'partnership', label: 'Sociedade', icon: Users },
];

export default function PrintingOffice({
  section,
  business,
}: {
  section: PrintingSection;
  business: BusinessStatus;
}) {
  const { settings, orders, products, reloadAdmin, loading: storeLoading, error: storeError } = useStore();
  const [accessMode, setAccessMode] = useState<AdminAccessMode>(() => readAdminAccessMode());
  useEffect(() => {
    const onModeEvent = (event: Event) => {
      const detail = (event as CustomEvent<AdminAccessMode>).detail;
      setAccessMode(detail === 'simplified' ? 'simplified' : 'detailed');
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === ADMIN_ACCESS_MODE_KEY) setAccessMode(readAdminAccessMode());
    };
    window.addEventListener(ADMIN_ACCESS_MODE_EVENT, onModeEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ADMIN_ACCESS_MODE_EVENT, onModeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const initialMaterialId = section === 'costs' ? searchParams.get('material') || '' : '';
  const calculatorQuotePrefill =
    section === 'quotes'
      ? (location.state as { fromCalculatorQuote?: CalculatorQuotePrefill } | null)?.fromCalculatorQuote
      : undefined;

  const enabled = moduleIsActive(business, 'custom');
  const needsProduction = !['catalog', 'orders'].includes(section);
  const office = usePrintingOfficeData(settings.id, enabled && needsProduction && Boolean(settings.id));
  const meta = printingSections[section];

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const attempt = useRef<{ fingerprint: string; key: string } | undefined>(undefined);
  const [metricRevision, setMetricRevision] = useState(0);
  const [productionRevision, setProductionRevision] = useState(0);
  const [metrics, setMetrics] = useState<DashboardMetrics>();
  const [metricError, setMetricError] = useState('');

  // Calculator -> Product builder state
  const [calcSessionKey, setCalcSessionKey] = useState(0);
  const [builderOpen,setBuilderOpen]=useState(false);
  const [calcDestination, setCalcDestination] = useState<'catalog' | 'quote'>('catalog');
  const [calcSnapshot, setCalcSnapshot] = useState<PrintCalculatorSnapshot>();
  const [appliedPriceCents, setAppliedPriceCents] = useState<number | null>(null);
  const [appliedCosts, setAppliedCosts] = useState<PrintCosts>();
  const [importedInfo, setImportedInfo] = useState<{ filename: string; plateName: string; source: PrintSource }>();
  const [projectFile, setProjectFile] = useState<File>();
  const [stlInfo, setStlInfo] = useState<StlCalculatedPayload>();
  const [makerPrefill, setMakerPrefill] = useState<ExternalModelPrefill>();

  const resetCalculatorSession = (showFeedback = true) => {
    setCalcSessionKey((k) => k + 1);
    setCalcSnapshot(undefined);
    setCalcDestination('catalog');
    setBuilderOpen(false);
    setAppliedPriceCents(null);
    setAppliedCosts(undefined);
    setImportedInfo(undefined);
    setStlInfo(undefined);
    setProjectFile(undefined);
    setError('');
    if (showFeedback) {
      setNotice('Calculadora limpa. Pronto para começar um novo projeto do zero.');
    } else {
      setNotice('');
    }
  };

  useEffect(() => {
    if (section !== 'overview' || !settings.id) return;
    let active = true;
    setMetricError('');
    setMetrics(undefined);
    void dashboardApi
      .getMetrics(settings.id)
      .then((m) => {
        if (active) setMetrics(m);
      })
      .catch((e) => {
        if (active) setMetricError(dashboardErrorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [section, settings.id, metricRevision]);

  const command = async (action: string, payload: unknown, print = false) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    const fingerprint = JSON.stringify({ action, payload });
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() };
    try {
      if (print) await printingApi.command(settings.id, action, payload, attempt.current.key);
      else await modulesApi.command(settings.id, action, payload);
      attempt.current = undefined;
      setNotice('Alteração confirmada para esta loja.');
      await office.reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const active = office.snapshot?.jobs.filter((j) => j.status === 'waiting' || j.status === 'printing');
  const waitingQuotes = office.projects?.requests.filter((r) => ['quote', 'artwork_whatsapp'].includes(r.status));
  const readyOrdersCount = orders.filter((o) => o.status === 'ready').length;
  const lowMaterialsCount = office.snapshot?.items.filter((i) => i.active && i.currentQuantity <= i.reorderPoint).length || 0;
  const requiresModule = ['quotes', 'production', 'materials', 'costs', 'partnership'].includes(section);

  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current) return;
    // Revela apenas a aba selecionada, sem deslocar o formulário na vertical.
    const reveal = () => {
      const bounds = nav.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.left < bounds.left) nav.scrollLeft += item.left - bounds.left - 8;
      else if (item.right > bounds.right) nav.scrollLeft += item.right - bounds.right + 8;
    };
    reveal();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(reveal) : null;
    observer?.observe(nav);
    observer?.observe(current);
    return () => observer?.disconnect();
  }, [section, accessMode]);

  const navBadge = (navSection: PrintingSection): number | null => {
    if (navSection === 'catalog') return products.length > 0 ? products.length : null;
    if (navSection === 'quotes') return waitingQuotes && waitingQuotes.length > 0 ? waitingQuotes.length : null;
    if (navSection === 'production') return active && active.length > 0 ? active.length : null;
    if (navSection === 'materials') return lowMaterialsCount > 0 ? lowMaterialsCount : null;
    if (navSection === 'orders') return readyOrdersCount > 0 ? readyOrdersCount : null;
    return null;
  };

  return (
    <div className={'p3-office p3-office-' + section} data-printing-office={section} data-guided-workspace="printing3d">
      <header className="p3-page-heading">
        <div>
          <div className="p3-breadcrumb">
            <Box size={16} aria-hidden="true" />
            <span>Impressão 3D</span>
            <ChevronRight size={14} aria-hidden="true" />
            <span>{meta.label}</span>
          </div>
          <h1>{meta.title}</h1>
          <p>{meta.description}</p>
        </div>
        <div className="p3-heading-actions">
          <WorkspaceTour scope={`${settings.id}:${section}`} steps={printingTourSteps[section]} />
          {section === 'costs' && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => resetCalculatorSession(true)}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Novo cálculo do zero
            </button>
          )}
          {!['orders', 'finance'].includes(section) && (
            <button
              type="button"
              className="secondary-button"
              disabled={office.loading}
              onClick={() => {
                setMetricRevision((v) => v + 1);
                void Promise.all([office.reload(), reloadAdmin({ silent: true, force: true })]).catch((e) =>
                  setError((e as Error).message),
                );
              }}
            >
              <RefreshCw size={16} aria-hidden="true" />
              Atualizar oficina
            </button>
          )}
        </div>
      </header>

      <nav ref={navRef} className="p3-section-nav" aria-label="Áreas da oficina 3D" data-tour="office-nav">
        {officeNavItems
          .filter(({ section: navSec }) =>
            isRouteVisibleInAccessMode(printingSections[navSec].path, accessMode, {
              segment: 'printing3d',
              limited: false,
              printingOffice: true,
            }) || section === navSec,
          )
          .map(({ section: navSec, label, icon: Icon }) => {
          const itemMeta = printingSections[navSec];
          const count = navBadge(navSec);
          const isAlertBadge = navSec === 'materials' || navSec === 'quotes';
          return (
            <Link
              key={navSec}
              to={itemMeta.path}
              aria-current={section === navSec ? 'page' : undefined}
              onClick={(e) => {
                if (navSec === 'costs' && section === 'costs') {
                  // Só a ação explícita de novo cálculo deve apagar o projeto.
                  e.preventDefault();
                }
              }}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
              {count !== null && <b className={'p3-nav-badge' + (isAlertBadge ? ' is-warn' : '')}>{count}</b>}
            </Link>
          );
        })}
      </nav>

      {storeError && (
        <p role="alert" className="p3-error">
          {storeError}
        </p>
      )}
      {error && (
        <p role="alert" className="p3-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="p3-success">
          {notice}
        </p>
      )}
      {office.errors.length > 0 && (
        <div className="p3-error" role="alert">
          <strong>Parte da oficina não pôde ser carregada.</strong>
          {office.errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
          <button type="button" className="secondary-button" onClick={() => void office.reload()}>
            Tentar carregar novamente
          </button>
        </div>
      )}

      {requiresModule && !enabled ? (
        <div className="p3-empty">
          <Printer />
          <h2>Habilite a operação de impressão 3D</h2>
          <p>O catálogo e os pedidos estão disponíveis. Produção, filamentos e projetos precisam do módulo Personalizados e 3D liberado para esta loja.</p>
          <Link className="primary-button" to="/admin/negocio">
            Ver recursos da loja
          </Link>
        </div>
      ) : (
        <>
          {section === 'overview' && (
            <>
              <section className="p3-start p3-today-start" data-tour="overview-flow">
                <div>
                  <h2>Qual é o próximo passo da sua oficina?</h2>
                  <div className="p3-row">
                    <Link className="primary-button" to={printingSections.costs.path}>
                      <Calculator size={18} aria-hidden="true" />
                      Calcular e criar peça
                    </Link>
                    <Link className="secondary-button" to="/admin/produtos?importar=makerworld">
                      <ShieldCheck size={18} aria-hidden="true" />
                      Trazer do MakerWorld
                    </Link>
                    <Link className="secondary-button" to={printingSections.quotes.path}>
                      <FileCheck2 size={18} aria-hidden="true" />
                      Revisar projetos
                    </Link>
                    <Link className="secondary-button" to={printingSections.production.path}>
                      <Printer size={18} aria-hidden="true" />
                      Abrir fila de impressão
                    </Link>
                  </div>
                </div>
              </section>

              <section aria-label="Pendências da oficina">
                <div className="p3-metrics" data-tour="overview-metrics">
                  {[
                    {
                      icon: ClipboardList,
                      label: 'Projetos para responder',
                      value: waitingQuotes?.length,
                      path: printingSections.quotes.path,
                      caption: 'Ideias e orçamentos em revisão',
                      tone: 'violet',
                    },
                    {
                      icon: Printer,
                      label: 'Lotes na fila',
                      value: active?.length,
                      path: printingSections.production.path,
                      caption: 'Aguardando ou em impressão',
                      tone: 'neutral',
                    },
                    {
                      icon: Wallet,
                      label: 'Recebido hoje',
                      value: metrics ? currency.format(metrics.receivedToday) : undefined,
                      path: printingSections.finance.path,
                      caption: metricError ? 'Falha na consulta do caixa' : 'Pedidos recebidos · horário da loja',
                      tone: 'green',
                    },
                    {
                      icon: Boxes,
                      label: 'Prontos para entregar',
                      value: readyOrdersCount,
                      path: printingSections.orders.path,
                      caption: 'Na lista de pedidos carregados',
                      tone: 'amber',
                    },
                  ].map(({ icon: Icon, label, value, path, caption, tone }) => (
                    <Link className={'p3-metric ' + tone} to={path} key={label}>
                      <Icon size={21} aria-hidden="true" />
                      <span>{label}</span>
                      <strong>{value ?? '—'}</strong>
                      <small>{caption}</small>
                    </Link>
                  ))}
                </div>

                {metricError && <div className="p3-error" role="alert"><p>{metricError}</p><button type="button" className="secondary-button" onClick={() => setMetricRevision(value => value + 1)}>Atualizar indicadores</button></div>}
                <div className="p3-two-columns">
                  <section className="p3-panel">
                    <div className="p3-section-heading">
                      <div>
                        <span className="p3-eyebrow">ATENDIMENTO</span>
                        <h2 className="vw-inline-icon"><FileCheck2 size={20} aria-hidden="true"/>Projetos aguardando sua atenção</h2>
                      </div>
                      <Link to={printingSections.quotes.path}>
                        Ver todos <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                    {waitingQuotes?.slice(0, 2).map((r) => (
                      <Link className="p3-task" to={printingSections.quotes.path} key={r.id}>
                        <span className="p3-task-icon">
                          <ClipboardList size={19} aria-hidden="true" />
                        </span>
                        <div>
                          <strong>{r.customer_name}</strong>
                          <p>{r.notes || r.print_plan?.description || r.quantity + ' peças · ' + (r.material || 'material a definir')}</p>
                          <small>
                            {new Date(r.due_at).toLocaleDateString('pt-BR')} ·{' '}
                            {r.final_cents == null ? 'Precisa de orçamento' : 'Valor definido, aguardando revisão'}
                          </small>
                        </div>
                        <ChevronRight size={18} aria-hidden="true" />
                      </Link>
                    ))}
                    {!waitingQuotes?.length && (
                      <div className="p3-empty">
                        <FileCheck2 aria-hidden="true" />
                        <p>
                          {office.loading
                            ? 'Carregando projetos…'
                            : office.projects
                              ? 'Nenhum projeto aguardando resposta.'
                              : 'Consulte Orçamentos para verificar a disponibilidade.'}
                        </p>
                      </div>
                    )}
                  </section>

                  <section className="p3-panel">
                    <div className="p3-section-heading">
                      <div>
                        <span className="p3-eyebrow">BANCADA</span>
                        <h2 className="vw-inline-icon"><Printer size={20} aria-hidden="true"/>Próximas impressões</h2>
                      </div>
                      <Link to={printingSections.production.path}>
                        Abrir fila <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                    {active && active.length>0 && <QueueEstimate key={settings.id} jobs={active}/>}
                    {active?.slice(0, 2).map((j) => (
                      <Link className="p3-task" to={printingSections.production.path} key={j.id}>
                        <span className="p3-task-icon">
                          <Printer size={19} aria-hidden="true" />
                        </span>
                        <div>
                          <strong>{j.description}</strong>
                          <p>
                            {j.quantity} peças · {j.status === 'printing' ? 'Em impressão' : 'Aguardando preparação'}
                          </p>
                          <small>
                            {j.classification === 'private'
                              ? 'Uso próprio'
                              : j.request_id
                                ? 'Projeto personalizado'
                                : 'Lote de catálogo / avulso'}
                          </small>
                        </div>
                        <ChevronRight size={18} aria-hidden="true" />
                      </Link>
                    ))}
                    {!active?.length && (
                      <div className="p3-empty">
                        <Printer aria-hidden="true" />
                        <p>
                          {office.loading
                            ? 'Carregando lotes…'
                            : office.snapshot
                              ? 'Nenhum lote ativo. Prepare sua próxima impressão.'
                              : 'Abra a fila para conferir os lotes.'}
                        </p>
                      </div>
                    )}
                  </section>
                </div>
              </section>

              <section className="p3-quick-grid p3-quick-grid-4" data-tour="overview-shortcuts" aria-label="Atalhos da oficina">
                {[
                  {
                    icon: Calculator,
                    title: 'Calculadora e produtos',
                    text: 'Calcule custos com presets e crie o produto na hora com preço declarado.',
                    path: printingSections.costs.path,
                  },
                  {
                    icon: Box,
                    title: 'Catálogo e MakerWorld',
                    text: `${products.length} peças cadastradas. Importe projetos com proteção de licença e foto própria.`,
                    path: printingSections.catalog.path,
                  },
                  {
                    icon: Layers3,
                    title: 'Filamentos e estoque',
                    text: lowMaterialsCount
                      ? `${lowMaterialsCount} material(is) perto do mínimo. Planeje compras e reposição.`
                      : 'Saldo e material necessário para os próximos lotes.',
                    path: printingSections.materials.path,
                  },
                  {
                    icon: Wallet,
                    title: 'Caixa e resultado',
                    text: 'Entradas confirmadas, despesas da oficina e lucro realizado do mês.',
                    path: printingSections.finance.path,
                  },
                ]
                  .filter((card) =>
                    isRouteVisibleInAccessMode(card.path, accessMode, {
                      segment: 'printing3d',
                      limited: false,
                      printingOffice: true,
                    }),
                  )
                  .map(({ icon: Icon, title, text, path }) => (
                  <Link className="p3-panel" to={path} key={title}>
                    <Icon size={24} aria-hidden="true" />
                    <h2>{title}</h2>
                    <p>{text}</p>
                    <span>
                      Abrir área <ArrowRight size={15} aria-hidden="true" />
                    </span>
                  </Link>
                ))}
              </section>

              {accessMode === 'detailed' ? (
                <>
                  <SalesNextSteps business={business} />
                  <SmoothCollapse className="p3-overview-details" variant="bare" title="Entenda cada área da oficina em 10 segundos">
                    <div className="p3-flow p3-today-guide" aria-label="Fluxo de trabalho da oficina">
                      <Link to={printingSections.costs.path}>
                        <Calculator aria-hidden="true" />
                        <span>1. Calcular e criar</span>
                      </Link>
                      <ArrowRight aria-hidden="true" />
                      <Link to={printingSections.quotes.path}>
                        <ClipboardList aria-hidden="true" />
                        <span>2. Orçar projeto</span>
                      </Link>
                      <ArrowRight aria-hidden="true" />
                      <Link to={printingSections.production.path}>
                        <Printer aria-hidden="true" />
                        <span>3. Fila 3D</span>
                      </Link>
                      <ArrowRight aria-hidden="true" />
                      <Link to={printingSections.orders.path}>
                        <Boxes aria-hidden="true" />
                        <span>4. Entregar</span>
                      </Link>
                    </div>
                    <div className="p3-panel p3-guide-grid">
                      <div>
                        <strong>1. Precificação → Catálogo</strong>
                        <p>Use a Calculadora com presets de impressora/material ou arquivo .3mf/.gcode e gere o produto já com o valor declarado.</p>
                      </div>
                      <div>
                        <strong>2. MakerWorld sem risco jurídico</strong>
                        <p>Ao trazer um modelo de terceiro, o Escudo Anti-Copyright lê a licença do .3mf, exige crédito ao autor e bloqueia publicação sem foto real tirada por você.</p>
                      </div>
                      <div>
                        <strong>3. Produção e Filamentos</strong>
                        <p>O estoque só baixa quando você registra o consumo real do lote impresso (incluindo falhas, suportes e purga).</p>
                      </div>
                      <div>
                        <strong>4. Pedidos e Caixa</strong>
                        <p>Avançar produção não confirma Pix automaticamente: confira recebimentos na coluna de pagamentos para manter o caixa confiável.</p>
                      </div>
                    </div>
                  </SmoothCollapse>
                </>
              ) : (
                <div className="admin-card dashboard-simplified-note">
                  <div>
                    <strong>Modo Simplificado ativo</strong>
                    <span>Exibindo apenas a rotina principal da oficina 3D.</span>
                  </div>
                  <button type="button" className="secondary-button compact-button" onClick={() => writeAdminAccessMode('detailed')}>
                    <LayoutGrid size={15} aria-hidden="true" />
                    <span>Ver todas as telas</span>
                  </button>
                </div>
              )}
            </>
          )}

          {section === 'catalog' && !storeError && (storeLoading ? <p role="status">Carregando catálogo…</p> : <PrintingCatalog items={office.snapshot?.items}/>)}
          {section === 'orders' && !storeError && (storeLoading ? <p role="status">Carregando pedidos…</p> : <PrintingOrders />)}
          {section === 'finance' && <PrintingFinance jobs={office.snapshot?.jobs} />}
          {enabled && office.loading && requiresModule && !office.snapshot && (
            <p role="status">Carregando os dados da sua oficina…</p>
          )}

          {section === 'costs' && office.snapshot && (
            <>
              <div className="p3-cost-layout">
                <div className="food-modules" data-tour="calc-panel">
                  <PrintCalculator
                    applyLabel="Conferir preço sugerido"
                    key={`${settings.id}:${initialMaterialId}:${calcSessionKey}`}
                    storeId={settings.id}
                    allowImport
                    simplifiedView
                    productionComparison={{}}
                    items={office.snapshot.items}
                    initialMaterialId={initialMaterialId}
                    extended
                    initialCosts={office.snapshot.costDefaults}
                    initialFavorites={office.snapshot.favorites}
                    onFavoriteSaved={() => { void office.reload(); }}
                    locationCity={settings.city}
                    locationState={settings.state}
                    urgencyBps={office.projects?.settings.urgency_bps || 0}
                    onSaveDefaults={
                      office.snapshot.workflowAvailable ? (costs) => command('cost_defaults', { costs }, true) : undefined
                    }
                    onImportedSource={(source) => { setImportedInfo(source); setStlInfo(undefined); }}
                    onStlEstimate={(estimate) => { setStlInfo(estimate); setImportedInfo(undefined); }}
                    onProjectFile={setProjectFile}
                    onSnapshotChange={(snapshot) => {
                      setCalcSnapshot(snapshot);
                      if (!snapshot.reviewed || !snapshot.valid) {
                        setAppliedPriceCents(null);
                        setAppliedCosts(undefined);
                      }
                    }}
                    onReset={() => {
                      setAppliedPriceCents(null);
                      setAppliedCosts(undefined);
                      setBuilderOpen(false);
                      setImportedInfo(undefined);
                      setStlInfo(undefined);
                    }}
                    onApply={(costs, price) => {
                      setAppliedCosts(costs);
                      setAppliedPriceCents(price);
                      setNotice(
                        `Preço sugerido confirmado: ${currency.format(price / 100)}. Agora escolha se a peça entra em estoque, sob encomenda ou orçamento.`,
                      );
                    }}
                  />
                </div>
              {appliedPriceCents !== null && (
                <div className="p3-cost-jump-bar">
                  <strong>Preço confirmado {currency.format(appliedPriceCents / 100)}</strong>
                  <div className="p3-result-actions">
                    <a className="primary-button" href="#p3-builder-panel" onClick={()=>{setCalcDestination('catalog');setBuilderOpen(true);requestAnimationFrame(()=>document.getElementById('p3-builder-panel')?.scrollIntoView({block:'start'}));}}><Box size={16} aria-hidden="true"/> Adicionar ao catálogo</a>
                    <a className="secondary-button" href="#p3-builder-panel" onClick={()=>{setCalcDestination('quote');setBuilderOpen(true);requestAnimationFrame(()=>document.getElementById('p3-builder-panel')?.scrollIntoView({block:'start'}));}}><ClipboardList size={16} aria-hidden="true"/> Gerar orçamento</a>
                  </div>
                </div>
              )}

                <div className="p3-cost-sidebar">
                  <SmoothCollapse className="p3-builder-disclosure" variant="bare" open={builderOpen} onOpenChange={setBuilderOpen} keepMounted title="Produto ou orçamento">
                  <CalculatorProductBuilder
                    key={`${settings.id}:${calcSessionKey}`}
                    snapshot={calcSnapshot}
                    destination={calcDestination}
                    onDestinationChange={setCalcDestination}
                    appliedPriceCents={appliedPriceCents}
                    appliedCosts={appliedCosts}
                    importedInfo={importedInfo}
                    stlInfo={stlInfo}
                    projectFile={projectFile}
                    inventoryItems={office.snapshot.items}
                    onOpenMakerWorld={(prefill) => setMakerPrefill(prefill)}
                    onResetAll={() => resetCalculatorSession(true)}
                  />
                  </SmoothCollapse>
                  <SmoothCollapse className="p3-panel p3-cost-tips" variant="bare" title={<strong>Guia rápido: STL, Estoque vs. Sob encomenda</strong>}>
                    <ol className="p3-instructions">
                      <li>
                        <strong>Valide o projeto em STL (3D):</strong> abra o <code>.stl</code> para girar a peça na tela
                        e preencher peso, tempo e dimensões automaticamente (ou importe o <code>.3mf</code> fatiado).
                      </li>
                      <li>
                        <strong>Escolha a regra de negócio:</strong> <em>Sob encomenda</em> exibe prazo em dias sem travar
                        por saldo; <em>Pronta entrega</em> controla unidades prontas em estoque; <em>Estoque + encomenda</em>{' '}
                        vende do saldo e continua aceitando encomenda quando zerar.
                      </li>
                      <li>
                        <strong>Atribua especificações:</strong> adicione <em>Cor</em>, <em>Material</em>, <em>Escala</em>{' '}
                        ou <em>Acabamento</em> com 1 clique antes de salvar.
                      </li>
                      <li>
                        <strong>Começar de novo:</strong> clique em <em>Novo cálculo do zero</em> (ou na aba{' '}
                        <em>Calculadora</em>) para limpar toda a simulação sem recarregar a página.
                      </li>
                    </ol>
                  </SmoothCollapse>
                </div>
              </div>
            </>
          )}

          {makerPrefill && office.snapshot && (
            <Suspense fallback={<p role="status">Abrindo Escudo Anti-Copyright MakerWorld…</p>}>
              <ExternalModelDialog
                key={`${settings.id}:from-calc:${makerPrefill.name}`}
                prefill={makerPrefill}
                defaults={office.snapshot.costDefaults}
                close={() => setMakerPrefill(undefined)}
                saved={async () => {
                  await reloadAdmin({ silent: true, force: true });
                }}
              />
            </Suspense>
          )}

          {section === 'quotes' && office.projects && office.snapshot && (
            <div className="food-modules p3-project-workspace" data-tour="quotes-workspace">
              <CustomPanel
                printingOffice
                initialQuotePrefill={calculatorQuotePrefill}
                errorMessage={error}
                requests={office.projects.requests}
                files={office.projects.files}
                command={(a, d) => command(a, d)}
                busy={busy}
                urgencyBps={office.projects.settings.urgency_bps}
                reload={office.reload}
                onError={setError}
                printTools={{
                  items: office.snapshot.items,
                  orders: office.snapshot.orders,
                  extendedCosts: office.snapshot.workflowAvailable,
                  costDefaults: office.snapshot.costDefaults,
                  favorites: office.snapshot.favorites,
                  saveDefaults: office.snapshot.workflowAvailable
                    ? (costs) => command('cost_defaults', { costs }, true)
                    : undefined,
                  save: (d) => command('quote_save', d, true),
                }}
              />
            </div>
          )}

          {section === 'production' && (
            <PrintingEventKits
              store={settings.id}
              onCreated={() => {
                setProductionRevision((v) => v + 1);
                void office.reload();
              }}
            />
          )}
          {section === 'production' && office.snapshot && (
            <div data-tour="production-capacity">
              <PrintingQueuePlanner key={settings.id} jobs={office.snapshot.jobs} />
              <PrintingCapacity store={settings.id} jobs={office.snapshot.jobs} />
            </div>
          )}
          {section === 'production' && office.projects && (
            <div className="food-modules" data-tour="production-workspace">
              <PrintingWorkspace
                key={productionRevision}
                view="production"
                store={settings.id}
                requests={office.projects.requests}
                files={office.projects.files}
                command={(a, d) => command(a, d)}
                busy={busy}
                urgencyBps={office.projects.settings.urgency_bps}
                reload={office.reload}
                onError={setError}
              />
            </div>
          )}

          {section === 'materials' && office.snapshot && (
            <PrintingMaterials store={settings.id} data={office.snapshot} reload={office.reload}>
              <div className="food-modules">
                <PrintingWorkspace
                  view="purchases"
                  store={settings.id}
                  requests={office.projects?.requests || []}
                  files={office.projects?.files || []}
                  command={(a, d) => command(a, d)}
                  busy={busy}
                  urgencyBps={0}
                  reload={office.reload}
                  onError={setError}
                />
              </div>
            </PrintingMaterials>
          )}
          {section === 'partnership' && (
            <PrintingPartnership key={settings.id} storeId={settings.id} items={office.snapshot?.items || []} />
          )}
        </>
      )}
      <footer className="p3-office-footer">
        <span>{settings.name} · Oficina de impressão 3D</span>
        <a href={publicStorefrontPath(settings.slug)} target="_blank" rel="noreferrer">
          Ver catálogo online <ExternalLink size={14} aria-hidden="true" />
        </a>
      </footer>
    </div>
  );
}

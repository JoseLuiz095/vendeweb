import { Activity, AlertTriangle, CheckCircle2, CloudCog, HeartPulse, RefreshCw, ShieldCheck, Sparkles, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { DEFAULT_PLATFORM_SETTINGS } from '../../data/platformDefaults';
import { getSupabaseClient } from '../../lib/supabase';
import type { EdgeFunctionHealth } from '../../lib/supabaseRest';
import type { PlatformEventLog } from '../../services/interactionTelemetry';
import { platformApi } from '../../services/platformApi';
import type { PlatformSettings, PlatformStoreSummary, SubscriptionPayment } from '../../types';
import { currency } from '../../utils/format';
import { buildPlatformSegmentOverview } from '../../utils/masterIndicators';
import { assessPlatformHealth, type StoreHealthLevel } from '../../utils/storeHealth';

type ReadinessItem = { code: string; label: string; ready: boolean };

export default function OperationsCenter() {
  const [stores, setStores] = useState<PlatformStoreSummary[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [events, setEvents] = useState<PlatformEventLog[]>([]);
  const [payments, setPayments] = useState<SubscriptionPayment[]>([]);
  const [createHealth, setCreateHealth] = useState<EdgeFunctionHealth | null>(null);
  const [checkoutHealth, setCheckoutHealth] = useState<EdgeFunctionHealth | null>(null);
  const [readiness, setReadiness] = useState<ReadinessItem[]>([]);
  const [healthFilter, setHealthFilter] = useState<StoreHealthLevel | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [
        storeRows,
        platformSettings,
        eventRows,
        createFn,
        checkoutFn,
        readinessRes,
        paymentRows,
      ] = await Promise.all([
        platformApi.listStores(),
        platformApi.getPlatformSettings(),
        platformApi.listPlatformEvents({ limit: 300, result: 'error' }).catch(() => []),
        platformApi.createStoreFunctionHealth().catch(() => null),
        platformApi.publicCheckoutFunctionHealth().catch(() => null),
        getSupabaseClient().rpc('food_platform_feature_readiness_v1').then(({ data }) => (Array.isArray(data?.features) ? data.features as ReadinessItem[] : []), () => []),
        platformApi.listSubscriptionPayments().catch(() => []),
      ]);
      setStores(storeRows);
      setSettings(platformSettings);
      setEvents(eventRows || []);
      setCreateHealth(createFn);
      setCheckoutHealth(checkoutFn);
      setReadiness(readinessRes);
      setPayments(paymentRows || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao carregar central de operação.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const health = useMemo(
    () => assessPlatformHealth(stores, events, settings.demoWarningDays),
    [stores, events, settings.demoWarningDays],
  );
  const overview = useMemo(() => buildPlatformSegmentOverview(stores), [stores]);
  const filteredAssessments = useMemo(
    () => healthFilter === 'all' ? health.assessments : health.assessments.filter((item) => item.level === healthFilter),
    [health.assessments, healthFilter],
  );
  const pendingPayments = useMemo(
    () => payments.filter((item) => item.status === 'pending' || item.status === 'proof_sent'),
    [payments],
  );

  if (loading) return <div role="status"><LoadingState label="Carregando saúde, suporte e integrações…" /></div>;
  if (error) return <div role="alert"><ErrorState message={error} onRetry={() => void load()} /></div>;

  const checkoutOk = Boolean(checkoutHealth?.ok && checkoutHealth.turnstileConfigured && checkoutHealth.turnstileRequired && checkoutHealth.originAllowed !== false);

  return <div className="master-indicators">
    <div className="admin-page-title">
      <div>
        <span className="eyebrow">ADMIN MASTER 2.0</span>
        <h1>Saúde, suporte e integrações</h1>
        <p>Central operacional para detectar lojas com atrito, monitorar conexões e liberar recursos piloto por ramo.</p>
      </div>
      <button type="button" className="secondary-button" onClick={() => void load()}><RefreshCw size={16} />Atualizar</button>
    </div>

    <section className="admin-card" aria-labelledby="master-health-title">
      <div className="admin-card__header">
        <div><span className="eyebrow">SAÚDE DAS LOJAS</span><h2 id="master-health-title">Monitoramento preventivo</h2></div>
        <HeartPulse size={22} />
      </div>
      <div className="master-indicator-cards">
        <article><span>Score médio</span><strong>{health.averageScore}/100</strong></article>
        <article><span>Saudáveis</span><strong>{health.healthyCount}</strong></article>
        <article><span>Em atenção</span><strong>{health.attentionCount}</strong></article>
        <article><span>Críticas</span><strong>{health.criticalCount}</strong></article>
      </div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px', marginBottom: '12px' }}>
        {([['all', 'Todas'], ['critical', 'Críticas'], ['attention', 'Atenção'], ['healthy', 'Saudáveis']] as const).map(([key, label]) => (
          <button key={key} type="button" className={healthFilter === key ? 'primary-button compact-button' : 'secondary-button compact-button'} onClick={() => setHealthFilter(key)}>
            {label}
          </button>
        ))}
      </div>
      {filteredAssessments.length ? (
        <div className="master-indicators-table-wrap">
          <table className="master-indicators-table">
            <thead>
              <tr>
                <th scope="col">Loja</th>
                <th scope="col">Ramo</th>
                <th scope="col">Score</th>
                <th scope="col">Situação</th>
                <th scope="col">Motivos detectados</th>
                <th scope="col">Ação</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssessments.slice(0, 20).map((item) => (
                <tr key={item.storeId}>
                  <th scope="row">{item.storeName}</th>
                  <td>{item.segmentLabel}</td>
                  <td>{item.score}/100</td>
                  <td>{item.level === 'healthy' ? 'Saudável' : item.level === 'attention' ? 'Atenção' : 'Crítica'}</td>
                  <td>{item.issues.length ? item.issues.join(' · ') : 'Sem pendências'}</td>
                  <td><Link className="secondary-button compact-button" to={`/admin-master/lojas?q=${encodeURIComponent(item.storeName)}`}>Abrir ficha</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="analytics-empty">Nenhuma loja neste filtro.</p>}
    </section>

    <section className="admin-card" aria-labelledby="master-integrations-title">
      <div className="admin-card__header">
        <div><span className="eyebrow">MONITOR DE INTEGRAÇÕES</span><h2 id="master-integrations-title">Serviços críticos e dependências</h2></div>
        <CloudCog size={22} />
      </div>
      <div className="master-indicator-cards">
        <article>
          <span>Provisionamento de lojas</span>
          <strong>{createHealth?.ok ? 'Online' : 'Verificar'}</strong>
          <small>{createHealth?.version || 'food-platform-create-store'}</small>
        </article>
        <article>
          <span>Checkout público + Turnstile</span>
          <strong>{checkoutOk ? 'Protegido' : 'Atenção'}</strong>
          <small>{checkoutHealth?.version || 'food-public-checkout'}</small>
        </article>
        <article>
          <span>Pagamentos a conferir</span>
          <strong>{pendingPayments.length}</strong>
          <small>{currency.format(pendingPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0))}</small>
        </article>
        <article>
          <span>Falhas recentes (300 ev.)</span>
          <strong>{events.length}</strong>
          <small><Link to="/admin-master/diagnostico">Abrir diagnóstico</Link></small>
        </article>
      </div>
      {readiness.length > 0 && (
        <ul>
          {readiness.map((item) => (
            <li key={item.code}>
              {item.ready ? <CheckCircle2 size={15} aria-hidden="true" /> : <AlertTriangle size={15} aria-hidden="true" />}{' '}
              <strong>{item.label}</strong> · {item.ready ? 'Disponível no banco' : 'Implantação pendente'}
            </li>
          ))}
        </ul>
      )}
    </section>

    <section className="admin-card" aria-labelledby="master-pilot-title">
      <div className="admin-card__header">
        <div><span className="eyebrow">CONTROLE DE FUNCIONALIDADES E PILOTOS</span><h2 id="master-pilot-title">Adoção por segmento</h2></div>
        <Wrench size={22} />
      </div>
      <p>Distribuição atual dos 11 segmentos para liberar módulos piloto com segurança antes da abertura geral.</p>
      <div className="master-indicators-table-wrap">
        <table className="master-indicators-table">
          <thead>
            <tr>
              <th scope="col">Ramo</th>
              <th scope="col">Total</th>
              <th scope="col">Online</th>
              <th scope="col">Pagantes</th>
              <th scope="col">Demos</th>
              <th scope="col">MRR</th>
            </tr>
          </thead>
          <tbody>
            {overview.bySegment.map((row) => (
              <tr key={row.segment}>
                <th scope="row">{row.label}</th>
                <td>{row.totalStores}</td>
                <td>{row.onlineStores}</td>
                <td>{row.payingStores}</td>
                <td>{row.trialStores}</td>
                <td>{currency.format(row.mrr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '12px' }}>
        <Link className="primary-button compact-button" to="/admin-master/segmentos"><ShieldCheck size={16} />Gerenciar permissões e exceções</Link>
        <Link className="secondary-button compact-button" to="/admin-master/modulos"><Activity size={16} />Módulos opcionais</Link>
        <Link className="secondary-button compact-button" to="/admin-master/ia"><Sparkles size={16} />Governança de IA</Link>
      </div>
    </section>
  </div>;
}

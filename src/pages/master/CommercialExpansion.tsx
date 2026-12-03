import { Copy, Layers, Megaphone, RefreshCw, Rocket } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { useToast } from '../../contexts/ToastContext';
import { DEFAULT_PLATFORM_SETTINGS } from '../../data/platformDefaults';
import { platformOrigin } from '../../lib/brand';
import { BUSINESS_SEGMENTS, type BusinessSegment } from '../../segments/businessSegments';
import { catalogExamples, categoriesFromOffering } from '../../segments/CatalogSetupFields';
import { getSegmentPlaybook } from '../../segments/segmentPlaybooks';
import { platformApi } from '../../services/platformApi';
import type { Plan, PlatformSettings, PlatformStoreSummary } from '../../types';
import { copyText } from '../../utils/clipboard';
import { currency } from '../../utils/format';
import { buildPlatformSegmentOverview } from '../../utils/masterIndicators';

export default function CommercialExpansion() {
  const { showToast } = useToast();
  const [stores, setStores] = useState<PlatformStoreSummary[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [utmSource, setUtmSource] = useState('instagram');
  const [utmCampaign, setUtmCampaign] = useState('lancamento-ramo');
  const [utmSegment, setUtmSegment] = useState<BusinessSegment>('food');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [storeRows, planRows, platformSettings] = await Promise.all([
        platformApi.listStores(),
        platformApi.listPlans(),
        platformApi.getPlatformSettings(),
      ]);
      setStores(storeRows);
      setPlans(planRows);
      setSettings(platformSettings);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao carregar dados de expansão.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const overview = useMemo(() => buildPlatformSegmentOverview(stores), [stores]);
  const overviewBySegment = useMemo(
    () => new Map(overview.bySegment.map((row) => [row.segment, row])),
    [overview.bySegment],
  );
  const storesByPlan = useMemo(() => {
    const counts = new Map<string, number>();
    for (const store of stores) {
      const key = store.planCode || 'SEM_PLANO';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [stores]);

  const origin = platformOrigin();
  const campaignUrl = useMemo(() => {
    const params = new URLSearchParams({
      plan: settings.demoEnabled ? 'DEMO' : 'ESSENTIAL',
      segment: utmSegment,
    });
    if (utmSource.trim()) params.set('utm_source', utmSource.trim());
    if (utmCampaign.trim()) params.set('utm_campaign', utmCampaign.trim());
    return `${origin}/cadastro?${params.toString()}`;
  }, [origin, settings.demoEnabled, utmCampaign, utmSegment, utmSource]);

  const copyLink = (url: string, label: string) => {
    void copyText(url)
      .then(() => showToast(`${label} copiado.`, 'success'))
      .catch(() => showToast('Não foi possível copiar o link.', 'error'));
  };

  if (loading) return <div role="status"><LoadingState label="Carregando modelos e expansão comercial…" /></div>;
  if (error) return <div role="alert"><ErrorState message={error} onRetry={() => void load()} /></div>;

  return <div className="master-indicators">
    <div className="admin-page-title">
      <div>
        <span className="eyebrow">EXPANSÃO COMERCIAL</span>
        <h1>Modelos por ramo, demos e campanhas</h1>
        <p>Gerencie modelos de entrada dos 11 segmentos, acompanhe conversão de demonstrações e gere links rastreados.</p>
      </div>
      <button type="button" className="secondary-button" onClick={() => void load()}><RefreshCw size={16} />Atualizar</button>
    </div>

    <section className="admin-card" aria-labelledby="expansion-funnel-title">
      <div className="admin-card__header">
        <div>
          <span className="eyebrow">FUNIL COMERCIAL E DEMONSTRAÇÕES</span>
          <h2 id="expansion-funnel-title">Conversão por segmento ({settings.demoDurationDays} dias de demo)</h2>
        </div>
        <Rocket size={22} />
      </div>
      <div className="master-indicator-cards">
        <article><span>Total de lojas</span><strong>{overview.totalStores}</strong></article>
        <article><span>Em demonstração</span><strong>{overview.trialStores}</strong></article>
        <article><span>Clientes pagantes</span><strong>{overview.payingStores}</strong></article>
        <article><span>MRR atual</span><strong>{currency.format(overview.mrr)}</strong></article>
      </div>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '12px' }}>
        <Link className="primary-button compact-button" to="/admin-master/demonstracao">Provisionar / gerir demos</Link>
        <Link className="secondary-button compact-button" to="/admin-master/solicitacoes">Solicitações de cadastro</Link>
        <Link className="secondary-button compact-button" to="/admin-master/planos">Planos e preços</Link>
      </div>
    </section>

    <section className="admin-card" aria-labelledby="expansion-models-title">
      <div className="admin-card__header">
        <div>
          <span className="eyebrow">MODELOS DE NEGÓCIO PRONTOS</span>
          <h2 id="expansion-models-title">Catálogo e rotina inicial dos 11 ramos</h2>
        </div>
        <Layers size={22} />
      </div>
      <div className="master-indicators-table-wrap">
        <table className="master-indicators-table">
          <thead>
            <tr>
              <th scope="col">Ramo</th>
              <th scope="col">Categorias iniciais</th>
              <th scope="col">Rotina principal</th>
              <th scope="col">Demo / Pagantes</th>
              <th scope="col">Link de cadastro</th>
            </tr>
          </thead>
          <tbody>
            {BUSINESS_SEGMENTS.map((segment) => {
              const row = overviewBySegment.get(segment.id);
              const trial = row?.trialStores || 0;
              const paying = row?.payingStores || 0;
              const totalBase = trial + paying;
              const conv = totalBase > 0 ? Math.round((paying / totalBase) * 100) : 0;
              const categories = categoriesFromOffering(catalogExamples[segment.id]);
              const signupUrl = `${origin}/cadastro?plan=DEMO&segment=${segment.id}`;
              return (
                <tr key={segment.id}>
                  <th scope="row">{segment.label}</th>
                  <td>{categories.join(', ')}</td>
                  <td>{getSegmentPlaybook(segment.id).dailyFocusTitle}</td>
                  <td>{trial} demo · {paying} pagantes ({conv}%)</td>
                  <td>
                    <button type="button" className="secondary-button compact-button" onClick={() => copyLink(signupUrl, `Link ${segment.label}`)}>
                      <Copy size={14} />Copiar link
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>

    <section className="admin-card" aria-labelledby="expansion-campaigns-title">
      <div className="admin-card__header">
        <div>
          <span className="eyebrow">PLANOS E CAMPANHAS</span>
          <h2 id="expansion-campaigns-title">Distribuição comercial e gerador de link com UTM</h2>
        </div>
        <Megaphone size={22} />
      </div>
      <div className="master-indicator-cards">
        {plans.filter((plan) => plan.active).map((plan) => (
          <article key={plan.id}>
            <span>{plan.name} ({plan.code})</span>
            <strong>{storesByPlan.get(plan.code) || 0} loja(s)</strong>
            <small>{plan.code === 'DEMO' ? `${settings.demoDurationDays} dias grátis` : `${currency.format(plan.monthlyPrice || 0)}/mês`}</small>
          </article>
        ))}
      </div>

      <div className="form-grid" style={{ marginTop: '14px' }}>
        <label>
          Segmento de destino
          <select value={utmSegment} onChange={(event) => setUtmSegment(event.target.value as BusinessSegment)}>
            {BUSINESS_SEGMENTS.map((segment) => (
              <option key={segment.id} value={segment.id}>{segment.label}</option>
            ))}
          </select>
        </label>
        <label>
          Origem (utm_source)
          <input value={utmSource} maxLength={60} onChange={(event) => setUtmSource(event.target.value)} placeholder="instagram, whatsapp, google" />
        </label>
        <label>
          Campanha (utm_campaign)
          <input value={utmCampaign} maxLength={80} onChange={(event) => setUtmCampaign(event.target.value)} placeholder="indicacao-dezembro" />
        </label>
        <label className="full">
          URL gerada para divulgação
          <input readOnly value={campaignUrl} />
        </label>
      </div>
      <button type="button" className="primary-button" onClick={() => copyLink(campaignUrl, 'Link da campanha')}>
        <Copy size={16} />Copiar link de campanha
      </button>
    </section>
  </div>;
}

import './master-insights.css';
import { AnimatedReveal, SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { useEffect, useMemo, useState } from 'react';
import { platformApi } from '../../services/platformApi';
import { loadAnalyticsReport } from '../../services/analyticsApi';
import { restFetch } from '../../lib/supabaseRest';
import { BUSINESS_SEGMENTS, getBusinessSegment, type BusinessSegment } from '../../segments/businessSegments';
import { buildPlatformSegmentOverview, mergeAnalyticsReports } from '../../utils/masterIndicators';
import type { AnalyticsReport, PlatformStoreSummary } from '../../types';
import { currency } from '../../utils/format';
import './store-indicators.css';

type Paid = { paidOrders: number; paidValue: number; cancelledOrders: number };
const ALL_SEGMENT_STORES = '__segment_all__';
const MAX_CONSOLIDATED_STORES = 15;

export default function StoreIndicators() {
  const [stores, setStores] = useState<PlatformStoreSummary[]>([]);
  const [segmentFilter, setSegmentFilter] = useState<BusinessSegment | 'all'>('all');
  const [store, setStore] = useState('');
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [paid, setPaid] = useState<Paid | null>(null);
  const [consultedCount, setConsultedCount] = useState<number>(0);
  const [consultedLabel, setConsultedLabel] = useState<string>('');
  const [error, setError] = useState('');
  const [paidError, setPaidError] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    platformApi.listStores()
      .then(items => { if (active) setStores(items); })
      .catch(() => { if (active) setError('Não foi possível carregar as lojas.'); });
    return () => { active = false; };
  }, []);

  const overview = useMemo(() => buildPlatformSegmentOverview(stores), [stores]);
  const filteredStores = useMemo(
    () => segmentFilter === 'all' ? stores : stores.filter(item => getBusinessSegment(item.businessSegment).id === segmentFilter),
    [stores, segmentFilter],
  );

  const resetReport = () => {
    setReport(null);
    setPaid(null);
    setPaidError(false);
    setConsultedCount(0);
    setConsultedLabel('');
  };

  const load = async () => {
    if (!store || loading) return;
    setLoading(true);
    setError('');
    resetReport();
    const to = new Date().toISOString();
    const from = new Date(Date.now() - days * 86400000).toISOString();

    try {
      if (store === ALL_SEGMENT_STORES) {
        const targets = filteredStores.slice(0, MAX_CONSOLIDATED_STORES);
        if (!targets.length) {
          setError('Nenhuma loja disponível neste recorte para consolidar.');
          return;
        }
        const results = await Promise.all(
          targets.map(async (item) => {
            const [analytics, summary] = await Promise.all([
              loadAnalyticsReport(item.id, from, to),
              restFetch<Paid>('rpc/food_master_store_order_summary_v1', { method: 'POST', body: { p_store: item.id, p_from: from, p_to: to } }).catch(() => null),
            ]);
            return { analytics, summary };
          }),
        );
        setReport(mergeAnalyticsReports(results.map(item => item.analytics), from, to));
        const validSummaries = results.map(item => item.summary).filter((item): item is Paid => Boolean(item));
        if (validSummaries.length === results.length) {
          setPaid(validSummaries.reduce(
            (acc, item) => ({
              paidOrders: acc.paidOrders + item.paidOrders,
              paidValue: acc.paidValue + item.paidValue,
              cancelledOrders: acc.cancelledOrders + item.cancelledOrders,
            }),
            { paidOrders: 0, paidValue: 0, cancelledOrders: 0 },
          ));
        } else {
          setPaidError(true);
        }
        setConsultedCount(targets.length);
        setConsultedLabel(segmentFilter === 'all' ? 'Consolidado geral' : `Consolidado · ${getBusinessSegment(segmentFilter).label}`);
        return;
      }

      const selectedStore = stores.find(item => item.id === store);
      const [analytics, summary] = await Promise.all([
        loadAnalyticsReport(store, from, to),
        restFetch<Paid>('rpc/food_master_store_order_summary_v1', { method: 'POST', body: { p_store: store, p_from: from, p_to: to } }).catch(() => null),
      ]);
      setReport(analytics);
      setPaid(summary);
      setPaidError(!summary);
      setConsultedCount(1);
      setConsultedLabel(selectedStore?.name || 'Loja selecionada');
    } catch {
      setError('Não foi possível carregar os indicadores deste recorte.');
    } finally {
      setLoading(false);
    }
  };

  const funnel = report
    ? [['Visitas', report.storefrontSessions], ['Carrinho', report.addToCartSessions], ['Checkout', report.checkoutSessions], ['Pedidos do funil', report.orderSessions]] as const
    : [];
  const max = Math.max(1, ...funnel.map(([, value]) => value));

  return <div className="master-indicators">
    <header>
      <h1>Indicadores das lojas</h1>
      <p>Resumo consolidado por ramo no topo e funil detalhado por loja ou segmento logo abaixo.</p>
    </header>

    <section className="admin-card" aria-labelledby="master-consolidated-title">
      <h2 id="master-consolidated-title">Visão consolidada da plataforma</h2>
      <div className="ops-kpi-strip">
        <article className="ops-kpi-card is-neutral"><span>Lojas cadastradas</span><strong>{overview.totalStores}</strong></article>
        <article className="ops-kpi-card is-ok"><span>Lojas online</span><strong>{overview.onlineStores}</strong></article>
        <article className="ops-kpi-card is-ok"><span>Pagantes ativas</span><strong>{overview.payingStores}</strong></article>
        <article className="ops-kpi-card is-info"><span>Em demonstração</span><strong>{overview.trialStores}</strong></article>
        <article className="ops-kpi-card is-ok"><span>MRR estimado</span><strong>{currency.format(overview.mrr)}</strong></article>
        <article className={`ops-kpi-card ${overview.onboardingPending > 0 ? 'is-warn' : 'is-ok'}`}><span>Configuração pendente</span><strong>{overview.onboardingPending}</strong></article>
      </div>

      <section aria-labelledby="segment-chart-title" className="vw-business-bars"><h3 id="segment-chart-title">Onde acompanhar cada ramo</h3><p className="vw-insights-note">Comparação de contagens atuais, não um histórico de conversão. Ramos sem lojas aparecem com zero.</p>{BUSINESS_SEGMENTS.map(segment=>{const row=overview.bySegment.find(item=>item.segment===segment.id);const max=Math.max(1,...overview.bySegment.map(item=>item.totalStores));return <article key={segment.id}><div><strong>{segment.label}</strong><small>{row?.totalStores||0} {row?.totalStores===1?'loja':'lojas'} · {currency.format(row?.mrr||0)} MRR estimado</small></div><div className="vw-insights-bars">{[{label:'Pagantes',value:row?.payingStores||0,tone:''},{label:'Em demo',value:row?.trialStores||0,tone:'is-trial'},{label:'Pendências',value:row?.onboardingPending||0,tone:'is-pending'}].map(item=><div key={item.label} className={item.tone}><span>{item.label}</span><i aria-hidden="true"><b style={{width:`${item.value/max*100}%`}}/></i><strong>{item.value}</strong></div>)}</div></article>})}</section>
      <SmoothCollapse className="ops-disclosure" variant="bare" defaultOpen title={`Comparativo por ramo (${overview.bySegment.length} segmentos)`}>
        {overview.bySegment.length ? <div className="ops-table-responsive">
          <table className="master-indicators-table">
            <thead>
              <tr>
                <th scope="col">Ramo</th>
                <th scope="col">Lojas</th>
                <th scope="col">Online</th>
                <th scope="col">Pagantes</th>
                <th scope="col">Demo</th>
                <th scope="col">MRR</th>
                <th scope="col">Pendências</th>
                <th scope="col">Ação</th>
              </tr>
            </thead>
            <tbody>
              {overview.bySegment.map(row => <tr key={row.segment}>
                <th scope="row">{row.label}</th>
                <td>{row.totalStores}</td>
                <td>{row.onlineStores}</td>
                <td>{row.payingStores}</td>
                <td>{row.trialStores}</td>
                <td>{currency.format(row.mrr)}</td>
                <td><span className={`ops-pill ${row.onboardingPending > 0 ? 'is-warn' : 'is-ok'}`}>{row.onboardingPending}</span></td>
                <td>
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    disabled={loading}
                    onClick={() => {
                      setSegmentFilter(row.segment);
                      setStore(ALL_SEGMENT_STORES);
                      resetReport();
                    }}
                  >
                    Filtrar ramo
                  </button>
                </td>
              </tr>)}
            </tbody>
          </table>
        </div> : <p>Nenhuma loja cadastrada para consolidar por ramo.</p>}
      </SmoothCollapse>
    </section>

    <section className="admin-card master-indicators-filter">
      <label>Ramo
        <select
          value={segmentFilter}
          disabled={loading}
          onChange={event => {
            setSegmentFilter(event.target.value as BusinessSegment | 'all');
            setStore('');
            resetReport();
          }}
        >
          <option value="all">Todos os ramos</option>
          {BUSINESS_SEGMENTS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label>Loja ou consolidação
        <select value={store} disabled={loading} onChange={event => { setStore(event.target.value); resetReport(); }}>
          <option value="">Selecione uma loja ou consolidação</option>
          {filteredStores.length > 1 && (
            <option value={ALL_SEGMENT_STORES}>
              Consolidar {segmentFilter === 'all' ? 'todas as lojas' : getBusinessSegment(segmentFilter).label} (até {Math.min(filteredStores.length, MAX_CONSOLIDATED_STORES)} de {filteredStores.length})
            </option>
          )}
          {filteredStores.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>Período
        <select value={days} disabled={loading} onChange={event => { setDays(Number(event.target.value)); resetReport(); }}>
          <option value={7}>Últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
        </select>
      </label>
      <button type="button" className="primary-button" disabled={!store || loading} onClick={() => void load()}>
        {loading ? 'Consultando…' : 'Consultar indicadores'}
      </button>
    </section>

    {error && <p role="alert">{error}</p>}
    {paidError && <p role="alert">Resumo de pagamentos indisponível para parte ou totalidade desta consulta.</p>}

    {report && <AnimatedReveal><div aria-live="polite">
      <p><strong>{consultedLabel}</strong> · {consultedCount} {consultedCount === 1 ? 'loja consultada' : 'lojas consolidadas'} nos últimos {days} dias.</p>
      <div className="ops-kpi-strip">
        <article className="ops-kpi-card is-info"><span>Pedidos não cancelados</span><strong>{report.orders}</strong></article>
        <article className="ops-kpi-card is-ok"><span>Valor dos pedidos</span><strong>{currency.format(report.revenue)}</strong></article>
        <article className="ops-kpi-card is-neutral"><span>Ticket médio</span><strong>{currency.format(report.averageTicket)}</strong></article>
        <article className="ops-kpi-card is-ok"><span>Conversão de visitas</span><strong>{report.conversionRate}%</strong></article>
      </div>
      <p>Os valores dos pedidos registrados não confirmam recebimento.</p>
      <section className="admin-card">
        <h2>Jornada dos clientes</h2>
        <p>Quantidade de sessões em cada etapa.</p>
        <div className="master-funnel">
          {funnel.map(([label, value]) => <div key={label}><span>{label}</span><div className="master-funnel-track"><div style={{ width: `${value / max * 100}%` }} /></div><strong>{value}</strong></div>)}
        </div>
        <div className="vw-insights-kpis"><article><small>Abandono do carrinho</small><strong>{report.addToCartSessions?`${report.cartAbandonmentRate}%`:'—'}</strong></article><article><small>Abandono do checkout</small><strong>{report.checkoutSessions?`${report.checkoutAbandonmentRate}%`:'—'}</strong></article><article><small>Visitas com pedido</small><strong>{report.storefrontSessions?`${report.conversionRate}%`:'—'}</strong></article><article><small>Cliques WhatsApp</small><strong>{report.whatsappClicks}</strong></article></div><p className="vw-insights-note">Use os recortes com sessões suficientes para investigar atritos. Estes indicadores são de clientes das lojas, não do funil de assinaturas do VendeWeb.</p>
      </section>
      <section className="admin-card">
        <h2>Produtos com mais interesse</h2>
        <p>Visualizações por produto no período.</p>
        {report.topProducts.length
          ? <div className="master-funnel">{report.topProducts.slice(0, 5).map((item, idx) => <div key={`${item.productId}-${idx}`}><span>{item.name}</span><div className="master-funnel-track"><div style={{ width: `${item.views / Math.max(1, ...report.topProducts.map(product => product.views)) * 100}%` }} /></div><strong>{item.views}</strong></div>)}</div>
          : <p>Sem dados de produtos no período.</p>}
      </section>
      {paid && <section className="admin-card"><h2>Pedidos marcados como pagos</h2><p><strong>{paid.paidOrders}</strong> pedidos · {currency.format(paid.paidValue)} · {paid.cancelledOrders} cancelados</p><p>A marcação pode incluir declarações do cliente; confira comprovantes e recebimento bancário.</p></section>}
      <SmoothCollapse className="admin-card" variant="card" title="Produtos com mais interesse">{report.topProducts.length ? <ul>{report.topProducts.map((item, idx) => <li key={`${item.productId}-${idx}`}>{item.name}: {item.views} visualizações · {item.soldUnits} unidades vendidas</li>)}</ul> : <p>Sem dados no período.</p>}</SmoothCollapse>
      <SmoothCollapse className="admin-card" variant="card" title="Produtos vistos sem venda">{report.viewedNotSold.length ? <ul>{report.viewedNotSold.map((item, idx) => <li key={`${item.productId}-${idx}`}>{item.name}: {item.views} visualizações</li>)}</ul> : <p>Sem produtos nessa situação no período.</p>}</SmoothCollapse>
    </div></AnimatedReveal>}
  </div>;
}

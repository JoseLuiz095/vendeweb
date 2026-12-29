import { InfoHint } from '../../components/ui/InfoHint';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { AlertCircle, AlertTriangle, Building2, CalendarClock, CircleDollarSign, Clock3, CreditCard, Gift, PackageX, Power, RefreshCw, Store, TrendingUp, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { PLATFORM_BRAND } from '../../lib/brand';
import { DEFAULT_PLATFORM_SETTINGS } from '../../data/platformDefaults';
import { platformApi } from '../../services/platformApi';
import type { PlatformEventLog } from '../../services/interactionTelemetry';
import type { PlatformDashboardStats, PlatformSettings, PlatformStoreSummary, SubscriptionPayment } from '../../types';
import { currency } from '../../utils/format';
import { daysUntilBillingDate } from '../../utils/billingStatus';
import { BUSINESS_SEGMENTS, getBusinessSegment, getStoreOnboardingStatus } from '../../segments/businessSegments';

const daysUntil=(value?:string)=>value?Math.ceil((new Date(value).getTime()-Date.now())/86_400_000):Number.POSITIVE_INFINITY;
const masterTools = [
  { label: 'Encontrar uma loja', description: 'Consulte dados, acesso e assinatura.', to: '/admin-master/lojas', keywords: 'buscar loja cliente suporte cadastro' },
  { label: 'Analisar solicitações', description: 'Revise os pedidos de cadastro.', to: '/admin-master/solicitacoes', keywords: 'cadastro aprovação novos clientes' },
  { label: 'Conferir pagamentos', description: 'Revise comprovantes e alterações de plano.', to: '/admin-master/pagamentos', keywords: 'financeiro pix cobrança assinatura mensalidade' },
  { label: 'Incidentes e prompt de correção', description: 'Agrupe falhas, consulte gráficos e copie um prompt técnico.', to: '/admin-master/diagnostico', keywords: 'erro falha suporte evento' },
  { label: 'Divulgação por ramo', description: 'Monte textos, roteiros e links para atrair lojistas.', to: '/admin-master/expansao', keywords: 'marketing campanha divulgação instagram whatsapp vendas' },
  { label: 'Indicadores das lojas', description: 'Acompanhe a atividade dos negócios.', to: '/admin-master/indicadores', keywords: 'estatística relatório métricas' },
  { label: 'Gerenciar planos', description: 'Consulte e configure os planos.', to: '/admin-master/planos', keywords: 'preço assinatura comercial' },
  { label: 'Segmentos e permissões', description: 'Revise recursos autorizados por loja.', to: '/admin-master/segmentos', keywords: 'módulos liberar recurso acesso segmento' },
  { label: 'Módulos opcionais', description: 'Acesse os módulos da plataforma.', to: '/admin-master/modulos', keywords: 'ferramentas recursos adicionais' },
  { label: 'Central de IA', description: 'Consulte as configurações de IA.', to: '/admin-master/ia', keywords: 'inteligência artificial histórico' },
  { label: 'Ambiente de demonstração', description: 'Acesse as ferramentas de demonstração.', to: '/admin-master/demonstracao', keywords: 'demo teste homologação' },
];
const normalizeSearch=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const trialExpired=(value?:string)=>Boolean(value)&&new Date(value as string).getTime()<=Date.now();

export default function MasterDashboard(){
  const[toolSearch,setToolSearch]=useState('');
  const[segmentSearch,setSegmentSearch]=useState('');
  const[followupOpen,setFollowupOpen]=useState(false);
  const[stats,setStats]=useState<PlatformDashboardStats|null>(null);
  const[stores,setStores]=useState<PlatformStoreSummary[]>([]);
  const[settings,setSettings]=useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const[error,setError]=useState('');
  const[payments,setPayments]=useState<SubscriptionPayment[]>([]);
  const[events,setEvents]=useState<PlatformEventLog[]>([]);
  const[paymentsUnavailable,setPaymentsUnavailable]=useState(false);
  const[eventsUnavailable,setEventsUnavailable]=useState(false);
  const seenProofs=useRef<Set<string>|null>(null);
  const load=async()=>{
    setError('');
    try { const [storesResult,platformSettings,paymentRows,eventRows]=await Promise.all([
    platformApi.listStores(),platformApi.getPlatformSettings(),
    platformApi.listSubscriptionPayments().catch(()=>null),platformApi.listPlatformEvents({limit:120,result:'error'}).catch(()=>null),
    ]);setStats(await platformApi.dashboard({stores:storesResult,settings:platformSettings}));setStores(storesResult);setSettings(platformSettings);setPayments(paymentRows||[]);setEvents(eventRows||[]);setPaymentsUnavailable(paymentRows===null);setEventsUnavailable(eventRows===null);
      if(paymentRows){
        const proofs=new Set(paymentRows.filter(payment=>payment.status==='proof_sent').map(payment=>payment.id));
        if(seenProofs.current && [...proofs].some(id=>!seenProofs.current?.has(id)) && typeof Notification!=='undefined' && Notification.permission==='granted')
          try{new Notification('VendeWeb · pagamento para analisar',{body:'Há um novo comprovante aguardando conferência no Admin Master.',icon:'/assets/vendeweb-icon-192.png'})}catch{/* Alguns navegadores exigem notificação via service worker. */}
        seenProofs.current=proofs;
      }}
    catch(e){setError(e instanceof Error?e.message:'Falha ao carregar indicadores.')}
  };
  useEffect(()=>{void load();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load()},120_000);return()=>window.clearInterval(timer)},[]);

  const trialWarnings=useMemo(()=>stores.filter((store)=>store.planCode==='DEMO'&&store.subscriptionStatus==='trial'&&!trialExpired(store.expiresAt)&&daysUntil(store.expiresAt)<=settings.demoWarningDays).sort((a,b)=>daysUntil(a.expiresAt)-daysUntil(b.expiresAt)),[stores,settings.demoWarningDays]);
  const payingStores=useMemo(()=>stores.filter((store)=>store.planCode!=='DEMO'&&store.subscriptionStatus==='active'&&store.accessStatus==='online'&&store.billingMode!=='complimentary'&&!(store.billingMode==='introductory'&&store.introFirstChargeOn&&store.introFirstChargeOn>new Date().toISOString().slice(0,10))),[stores]);
  const introductoryStores=useMemo(()=>stores.filter(store=>store.billingMode==='introductory'&&store.introFirstChargeOn&&store.introFirstChargeOn>new Date().toISOString().slice(0,10)).sort((a,b)=>(a.introFirstChargeOn||'').localeCompare(b.introFirstChargeOn||'')),[stores]);
  const averageRevenue=payingStores.length?(stats?.monthlyRecurringRevenue||0)/payingStores.length:0;
  const annualRecurringRevenue=(stats?.monthlyRecurringRevenue||0)*12;
  const onboardingPending=useMemo(()=>stores.map((store)=>({store,onboarding:getStoreOnboardingStatus(store)})).filter((item)=>item.onboarding.pending),[stores]);
  const upcomingBilling=useMemo(()=>stores.filter((store)=>store.planCode!=='DEMO'&&store.subscriptionStatus==='active'&&store.nextDueDate&&(daysUntilBillingDate(store.nextDueDate)??Number.POSITIVE_INFINITY)>=0&&(daysUntilBillingDate(store.nextDueDate)??Number.POSITIVE_INFINITY)<=7).sort((a,b)=>(daysUntilBillingDate(a.nextDueDate)??Number.POSITIVE_INFINITY)-(daysUntilBillingDate(b.nextDueDate)??Number.POSITIVE_INFINITY)),[stores]);
  const planDistribution=useMemo(()=>{
    const counts=new Map<string,number>();
    for(const store of payingStores){const label=store.planName||store.planCode||'Sem plano';counts.set(label,(counts.get(label)||0)+1)}
    return [...counts.entries()].sort((a,b)=>b[1]-a[1]);
  },[payingStores]);
  const pendingPayments=useMemo(()=>payments.filter((payment)=>payment.status==='pending'||payment.status==='proof_sent'),[payments]);
  const pendingPlanChanges=useMemo(()=>pendingPayments.filter((payment)=>payment.paymentIntent==='plan_change'),[pendingPayments]);
  const overdueStores=useMemo(()=>stores.filter((store)=>store.planCode!=='DEMO'&&store.billingMode!=='complimentary'&&store.subscriptionStatus!=='cancelled'&&store.nextDueDate&&(daysUntilBillingDate(store.nextDueDate)??0)<0),[stores]);
  const recentErrors=useMemo(()=>{const since=Date.now()-86_400_000;return events.filter((event)=>event.result==='error'&&new Date(event.createdAt).getTime()>=since)},[events]);
  useEffect(()=>{if(introductoryStores.length>0||upcomingBilling.length>0)setFollowupOpen(true);},[introductoryStores.length,upcomingBilling.length]);

  if(error)return <div role="alert"><ErrorState message={error} onRetry={()=>void load()}/></div>;
  if(!stats)return <div role="status"><LoadingState label="Carregando gestão da plataforma..."/></div>;
  const cards=[
    {label:'Lojas cadastradas',value:stats.storesTotal,icon:Building2},
    {label:'Online',value:stats.storesOnline,icon:Power},
    {label:'Clientes pagantes',value:payingStores.length,icon:UsersRound},
    {label:'Em demonstração',value:stats.storesTrial,icon:Clock3},
    {label:'MRR estimado',value:currency.format(stats.monthlyRecurringRevenue),icon:CircleDollarSign},
    {label:'Ticket mensal médio',value:currency.format(averageRevenue),icon:TrendingUp},
  ];
  return <>
    <div className="admin-page-title"><div><h1>Gestão comercial da {PLATFORM_BRAND}</h1><InfoHint>Acompanhe aquisição, demonstrações, clientes ativos e receita recorrente em uma única visão.</InfoHint></div><div className="master-dashboard-actions"><button type="button" className="secondary-button" onClick={()=>void load()}><RefreshCw size={16}/>Atualizar</button><Link className="primary-button" to="/admin-master/lojas">Gerenciar lojas</Link></div></div>

    <section className="admin-card master-acquisition-overview" aria-labelledby="master-acquisition-title">
      <div className="admin-card__header"><div><h2 id="master-acquisition-title">Oferta e aquisição de lojas</h2><p>Conferência da oferta pública e acompanhamento das lojas cadastradas.</p></div><Link to="/admin-master/planos" className="secondary-button">Configurar oferta</Link></div>
      <div className="master-pending-grid-r69">
        <Link to="/admin-master/planos"><span><Gift size={18}/></span><div><strong>{settings.demoEnabled?`${settings.demoDurationDays} dias grátis`:'Teste desativado'}</strong><small>Oferta configurada {settings.demoEnabled&&settings.demoDurationDays!==30?'· diferente da campanha de 30 dias':''}</small></div></Link>
        <Link to="/admin-master/lojas"><span><Clock3 size={18}/></span><div><strong>{stores.filter(store=>store.subscriptionStatus==='trial'&&store.accessStatus==='online'&&!trialExpired(store.expiresAt)).length}</strong><small>Testes com acesso online</small></div></Link>
        <Link to="/admin-master/lojas"><span><UsersRound size={18}/></span><div><strong>{payingStores.length}</strong><small>Clientes pagantes ativos</small></div></Link>
        <Link to="/admin-master/solicitacoes"><span><Building2 size={18}/></span><div><strong>Cadastros</strong><small>Analisar solicitações de novas lojas</small></div></Link>
      </div>
      <p><a href="/" target="_blank" rel="noopener noreferrer">Abrir página comercial</a> · Os números representam o estado atual das lojas; não são uma taxa de conversão de visitantes.</p>
    </section>
    <section className="admin-card master-segment-monitor" aria-labelledby="master-segment-monitor-title">
      <div className="admin-card__header"><div><h2 id="master-segment-monitor-title">Monitoramento por ramo</h2><p>Lojas, assinaturas e implantação por segmento. Selecione uma linha para investigar.</p></div><Link to="/admin-master/indicadores" className="secondary-button">Indicadores</Link></div>
      <label>Buscar ramo <input type="search" value={segmentSearch} onChange={event=>setSegmentSearch(event.target.value)} placeholder="Ex.: impressão 3D"/></label>
      <div className="master-segment-monitor__rows">
        {BUSINESS_SEGMENTS.filter(segment=>normalizeSearch(segment.label).includes(normalizeSearch(segmentSearch)))
          .map(segment=>({segment,group:stores.filter(store=>getBusinessSegment(store.businessSegment).id===segment.id)}))
          .sort((a,b)=>b.group.length-a.group.length)
          .map(({segment,group})=>{
          const online=group.filter(store=>store.accessStatus==='online');
          const trial=online.filter(store=>store.subscriptionStatus==='trial'&&!trialExpired(store.expiresAt));
          const paid=payingStores.filter(store=>getBusinessSegment(store.businessSegment).id===segment.id);
          const pending=onboardingPending.filter(({store})=>getBusinessSegment(store.businessSegment).id===segment.id);
          const suspended=group.filter(store=>store.accessStatus==='suspended');
          const total=Math.max(group.length,1);
          return <article key={segment.id} className="master-segment-monitor__row"><div><Link to={`/admin-master/lojas?segment=${segment.id}`}><strong>{segment.label}</strong></Link><small>{group.length} cadastradas · {online.length} online</small>{group.length>0&&<div className="master-segment-bar" aria-hidden="true"><span className="is-paid" style={{width:`${(paid.length/total)*100}%`}}/><span className="is-trial" style={{width:`${(trial.length/total)*100}%`}}/><span className="is-pending" style={{width:`${(pending.length/total)*100}%`}}/></div>}</div><div><b>{trial.length}</b><span>Em teste</span></div><div><b>{paid.length}</b><span>Pagantes</span></div><div><b>{pending.length}</b><span>Implantação</span></div><Link to={`/admin-master/lojas?segment=${segment.id}&status=suspended`}><b>{suspended.length}</b><span>Suspensas</span></Link></article>;
        })}
        {!BUSINESS_SEGMENTS.some(segment=>normalizeSearch(segment.label).includes(normalizeSearch(segmentSearch)))&&<p role="status">Nenhum ramo encontrado.</p>}
      </div>
    </section>
    <section className="admin-card master-pending-center-r69">
      <div className="admin-card__header"><div><span className="eyebrow">CENTRO DE PENDÊNCIAS</span><h2>O que precisa de atenção agora</h2><InfoHint label="Sobre O que precisa de atenção agora">Ações financeiras, vencimentos e falhas recentes reunidos em um só lugar.</InfoHint></div><AlertCircle size={23}/></div>
      {(paymentsUnavailable||eventsUnavailable)&&<div role="alert" className="master-source-warning"><AlertTriangle size={18}/><p>{paymentsUnavailable?'Não foi possível carregar pagamentos. ':''}{eventsUnavailable?'Não foi possível carregar o histórico de falhas. ':''}Os totais dessas fontes estão indisponíveis. <button type="button" className="secondary-button compact-button" onClick={()=>void load()}>Tentar novamente</button></p></div>}
      <div className="master-pending-grid-r69">
        <Link to="/admin-master/pagamentos"><span className="is-payment"><CreditCard size={18}/></span><div><strong className={paymentsUnavailable?'is-unavailable':undefined}>{paymentsUnavailable?'Indisponível':pendingPayments.length}</strong><small>pagamento(s) aguardando decisão</small></div></Link>
        <Link to="/admin-master/lojas"><span className="is-overdue"><CalendarClock size={18}/></span><div><strong>{overdueStores.length}</strong><small>mensalidade(s) vencida(s)</small></div></Link>
        <Link to="/admin-master/pagamentos"><span className="is-plan"><TrendingUp size={18}/></span><div><strong className={paymentsUnavailable?'is-unavailable':undefined}>{paymentsUnavailable?'Indisponível':pendingPlanChanges.length}</strong><small>alteração(ões) de plano pendente(s)</small></div></Link>
        <Link to="/admin-master/diagnostico"><span className="is-error"><AlertTriangle size={18}/></span><div><strong className={eventsUnavailable?'is-unavailable':undefined}>{eventsUnavailable?'Indisponível':`${recentErrors.length===120?'≥ ':''}${recentErrors.length}`}</strong><small>falha(s) registrada(s) nas últimas 24h</small></div></Link>
      </div>
    </section>

    <section className="admin-card master-tool-finder" aria-labelledby="master-tools-title">
      <div><h2 id="master-tools-title">Encontre uma ferramenta</h2><p>Busque pelo que precisa fazer ou use um atalho.</p></div>
      <label htmlFor="master-tool-search">Buscar ferramenta</label>
      <input id="master-tool-search" type="search" value={toolSearch} onChange={event=>setToolSearch(event.target.value)} placeholder="Ex.: loja, pagamento ou suporte" />
      <div className="master-tool-links">{masterTools.filter(tool=>!toolSearch.trim() ? ['/admin-master/lojas','/admin-master/solicitacoes','/admin-master/pagamentos','/admin-master/diagnostico','/admin-master/indicadores','/admin-master/expansao'].includes(tool.to) : normalizeSearch(`${tool.label} ${tool.description} ${tool.keywords}`).includes(normalizeSearch(toolSearch))).map(tool=><Link key={tool.to} to={tool.to}><strong>{tool.label}</strong><span>{tool.description}</span></Link>)}</div>
      {toolSearch.trim() && !masterTools.some(tool=>normalizeSearch(`${tool.label} ${tool.description} ${tool.keywords}`).includes(normalizeSearch(toolSearch))) && <p role="status">Nenhuma ferramenta encontrada. Tente outro termo.</p>}
      {!toolSearch.trim() && <SmoothCollapse className="master-tool-more" variant="bare" title="Ver todas as ferramentas"><div className="master-tool-links">{masterTools.filter(tool=>!['/admin-master/lojas','/admin-master/solicitacoes','/admin-master/pagamentos','/admin-master/diagnostico','/admin-master/indicadores','/admin-master/expansao'].includes(tool.to)).map(tool=><Link key={tool.to} to={tool.to}><strong>{tool.label}</strong><span>{tool.description}</span></Link>)}</div></SmoothCollapse>}
    </section>

    <SmoothCollapse className="operational-details master-report-details" variant="bare" defaultOpen title="Indicadores e relatórios comerciais">
    <div className="stat-grid master-stat-grid">{cards.map(({label,value,icon:Icon})=><article className="stat-card" key={label}><div className="stat-icon"><Icon size={20}/></div><span>{label}</span><strong>{value}</strong></article>)}</div>
    <div className="master-commercial-grid">
      <section className="admin-card master-commercial-summary"><span className="eyebrow">RECEITA RECORRENTE</span><h2>{currency.format(annualRecurringRevenue)} / ano</h2><InfoHint>ARR projetado a partir do MRR atual. Valores de setup não entram nesta projeção.</InfoHint><div><span>MRR atual</span><strong>{currency.format(stats.monthlyRecurringRevenue)}</strong></div><div><span>Clientes pagantes</span><strong>{payingStores.length}</strong></div><div><span>Ticket mensal médio</span><strong>{currency.format(averageRevenue)}</strong></div></section>
      <section className="admin-card"><div className="admin-card__header"><div><span className="eyebrow">MIX COMERCIAL</span><h2>Clientes por plano</h2></div><Store size={21}/></div>{planDistribution.length?<div className="master-plan-distribution">{planDistribution.map(([plan,count])=><div key={plan}><span>{plan}</span><strong>{count}</strong></div>)}</div>:<p className="analytics-empty">Ainda não há clientes pagantes ativos.</p>}</section>
    </div>

    </SmoothCollapse>

    {trialWarnings.length>0&&<section className="admin-card master-trial-alerts"><div className="admin-card__header"><div><span className="eyebrow">OPORTUNIDADE DE CONVERSÃO</span><h2>Demonstrações próximas do vencimento</h2></div><AlertTriangle size={23}/></div><p>Priorize contato comercial antes do encerramento automático. O aviso considera os {settings.demoWarningDays} dias definidos na plataforma.</p><div className="trial-alert-list">{trialWarnings.map((store)=>{const days=daysUntil(store.expiresAt);return <Link key={store.id} to={`/admin-master/lojas?q=${encodeURIComponent(store.name)}`}><div><strong>{store.name}</strong><span>{store.ownerEmail||'Responsável sem e-mail'} · {store.activeProductCount} produtos ativos</span></div><b>{days===0?'Vence hoje':days===1?'Vence amanhã':`${days} dias`}</b></Link>})}</div></section>}

    <SmoothCollapse className="operational-details master-followup-details" variant="bare" open={followupOpen} onOpenChange={setFollowupOpen} title="Acompanhamento de lojas e vencimentos">
    {introductoryStores.length>0&&<section className="admin-card master-intro-summary"><div className="admin-card__header"><div><span className="eyebrow">ACORDOS DE ENTRADA</span><h2>Cortesias em andamento</h2><p>{introductoryStores.length} {introductoryStores.length===1?'loja usa':'lojas usam'} o plano sem mensalidade até a data combinada. A receita começa no primeiro vencimento.</p></div><Gift size={23}/></div><div className="master-action-list">{introductoryStores.slice(0,8).map(store=><Link key={store.id} to={`/admin-master/lojas?q=${encodeURIComponent(store.name)}`}><div><strong>{store.name}</strong><span>{currency.format(store.billingAmount||0)}/mês após a cortesia</span></div><b>{new Date(`${store.introFirstChargeOn}T12:00:00`).toLocaleDateString('pt-BR')}</b></Link>)}</div></section>}

    <div className="master-commercial-grid">
      <section className="admin-card"><div className="admin-card__header"><div><span className="eyebrow">ONBOARDING</span><h2>Lojas com configuração pendente</h2></div><PackageX size={22}/></div>{onboardingPending.length?<div className="master-action-list">{onboardingPending.slice(0,8).map(({store,onboarding})=><Link key={store.id} to={`/admin-master/lojas?q=${encodeURIComponent(store.name)}`}><div><strong>{store.name}</strong><span>{getBusinessSegment(store.businessSegment).label} · {onboarding.reason}</span></div><b>{onboarding.badge}</b></Link>)}</div>:<p className="analytics-empty">Todas as lojas online atendem aos critérios iniciais de configuração do seu ramo.</p>}</section>
      <section className="admin-card"><div className="admin-card__header"><div><span className="eyebrow">COBRANÇA</span><h2>Vencimentos nos próximos 7 dias</h2></div><CalendarClock size={22}/></div>{upcomingBilling.length?<div className="master-action-list">{upcomingBilling.slice(0,8).map((store)=><Link key={store.id} to={`/admin-master/lojas?q=${encodeURIComponent(store.name)}`}><div><strong>{store.name}</strong><span>{store.planName||'Plano'} · {currency.format(store.billingAmount||0)}</span></div><b>{(daysUntilBillingDate(store.nextDueDate)??0)===0?'Hoje':`${daysUntilBillingDate(store.nextDueDate)??0}d`}</b></Link>)}</div>:<p className="analytics-empty">Nenhum vencimento cadastrado para os próximos 7 dias.</p>}</section>
    </div>

    </SmoothCollapse>

    {stats.storesSuspended>0&&<section className="admin-card master-status-note"><AlertTriangle size={20}/><div><strong>{stats.storesSuspended} {stats.storesSuspended===1?'loja suspensa':'lojas suspensas'}</strong><span>Os dados continuam preservados, mas vitrine e painel do cliente permanecem bloqueados até a reativação.</span></div></section>}
  </>;
}

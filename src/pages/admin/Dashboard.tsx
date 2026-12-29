import CommercialPendingActions from '../../components/admin/CommercialPendingActions';
import FoodProductionPlanner from '../../workbench/FoodProductionPlanner';
import AdminRoutineActions from '../../components/admin/AdminRoutineActions';
import FitnessDashboard from '../../components/admin/FitnessDashboard';
import { SegmentDailyFocus } from '../../components/admin/SegmentDailyFocus';
import { useAuth } from '../../contexts/AuthContext';
import {useBusinessStatus} from '../../platform/useBusinessStatus';
import { ArrowUpRight, Boxes, CalendarDays, CheckCircle2, ChefHat, ChevronDown, Circle, CircleDollarSign, Copy, Eye, LayoutGrid, MessageCircle, PackageCheck, PackageOpen, PackageX, Rocket, Settings, ShoppingBag, Tags } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import { isAdminShortcutAvailable, type AdminShortcutAccess } from '../../segments/adminShortcutPolicy';
import {planHasFeature} from '../../utils/plan';
import { useEffect, useMemo, useState } from 'react';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { ImageWithFallback } from '../../components/ui/ImageWithFallback';
import { useStore } from '../../contexts/StoreContext';
import { getStoreReadiness } from '../../utils/storeReadiness';
import { publicStorefrontPath } from '../../utils/storefrontRoute';
import { currency } from '../../utils/format';
import { getBusinessSegment, isDefaultStoreImage } from '../../segments/businessSegments';
import { storeDateLabel } from '../../utils/storeHours';
import { dashboardApi, type DashboardMetrics } from '../../services/dashboardApi';
import {
  ADMIN_ACCESS_MODE_EVENT,
  ADMIN_ACCESS_MODE_KEY,
  isRouteVisibleInAccessMode,
  readAdminAccessMode,
  writeAdminAccessMode,
  type AdminAccessMode,
} from '../../utils/adminAccessMode';
import './dashboard-metrics.css';
import { dashboardErrorMessage } from '../../utils/dashboardErrors';
import './dashboard-simple.css';

export default function Dashboard(){
  const {products,categories,deliveryZones,orders,settings,planUsage,loading,error,reloadAdmin}=useStore();
  const {showToast}=useToast();
  const {membership}=useAuth();
  const outletAccess=useOutletContext<AdminShortcutAccess | undefined>();
  const targetStoreId=settings.id||membership?.storeId||'';
  const {state:business}=useBusinessStatus(targetStoreId);
  const [accessMode,setAccessMode]=useState<AdminAccessMode>(()=>readAdminAccessMode());
  useEffect(()=>{
    const onMode=(event:Event)=>{
      const detail=(event as CustomEvent<AdminAccessMode>).detail;
      setAccessMode(detail==='simplified'?'simplified':'detailed');
    };
    const onStorage=(event:StorageEvent)=>{
      if(event.key===ADMIN_ACCESS_MODE_KEY)setAccessMode(readAdminAccessMode());
    };
    window.addEventListener(ADMIN_ACCESS_MODE_EVENT,onMode);
    window.addEventListener('storage',onStorage);
    return()=>{
      window.removeEventListener(ADMIN_ACCESS_MODE_EVENT,onMode);
      window.removeEventListener('storage',onStorage);
    };
  },[]);
  const metricsStoreId=membership?.limitedAccess?'':(membership?.storeId||settings.id||'');
  const [metricState,setMetricState]=useState<{storeId:string;data:DashboardMetrics|null;error:string;loading:boolean}|null>(null);
  const [metricRetry,setMetricRetry]=useState(0);
  useEffect(()=>{
    const refresh=()=>{if(!document.hidden)setMetricRetry(value=>value+1);};
    const onStorage=(event:StorageEvent)=>{if(event.key==='foodservice_store_sync_v1')refresh();};
    window.addEventListener('focus',refresh);
    window.addEventListener('storage',onStorage);
    return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('storage',onStorage);};
  },[]);
  useEffect(()=>{
    let current=true;
    if (!metricsStoreId) return ()=>{current=false;};
    setMetricState({storeId:metricsStoreId,data:null,error:'',loading:true});
    void dashboardApi.getMetrics(metricsStoreId).then((data)=>{
      if(current)setMetricState({storeId:metricsStoreId,data,error:'',loading:false});
    }).catch((cause)=>{
      if(current)setMetricState({storeId:metricsStoreId,data:null,error:dashboardErrorMessage(cause),loading:false});
    });
    return ()=>{current=false;};
  },[metricsStoreId,metricRetry]);
  const metrics=metricState?.storeId===metricsStoreId?metricState.data:null;
  const metricsLoading=Boolean(metricsStoreId)&&(metricState?.storeId!==metricsStoreId||metricState.loading);
  const metricsError=metricState?.storeId===metricsStoreId?metricState.error:'';
  const count=(value:number|undefined)=>value==null?'—':value;
  const amount=(value:number|undefined)=>value==null?'—':currency.format(value);
  const metricCaption=(text:string)=>metrics?text:metricsLoading?'Consultando servidor…':metricsError?'Falha na consulta; tente atualizar.':'Aguardando dados do servidor';
  const segment=getBusinessSegment(business?.profile?.primary_segment || settings.visualTheme);
  const segmentPresentation=segment.id!=='food';
  const access: AdminShortcutAccess = outletAccess || {segment:segment.id,role:membership?.role,limited:Boolean(membership?.limitedAccess),finance:planHasFeature(planUsage.plan,'finance'),analytics:planHasFeature(planUsage.plan,'analytics'),counterSales:false,support:false,tracksStock:products.some(p=>p.trackStock),printingOffice:false,modules:business?.modules.filter(m=>m.effective).map(m=>m.code)||[]};
  const serviceFirst=['personal','nutrition','creator'].includes(segment.id);
  const hasCommerceActivity=products.length>0||categories.length>0||orders.length>0||(metrics?.ordersTotal??0)>0;
  const showCommerce= !serviceFirst||hasCommerceActivity;
  const logoUrl=segmentPresentation&&isDefaultStoreImage(settings.logoUrl)?'/assets/placeholder-catalog.svg':settings.logoUrl;
  const lowStockProducts=useMemo(()=>products.filter((product)=>{
    if(!product.trackStock)return false;
    const available=Math.max(0,Number(product.stockQuantity||0)-Number(product.stockReservedQuantity||0));
    return product.stockStatus==='low_stock'||available<=3;
  }),[products]);
  const hasPhysicalStock=useMemo(()=>products.some(product=>product.trackStock),[products]);
  const active=useMemo(()=>products.filter(p=>p.active).length,[products]);
  const inactive=products.length-active;
  const limit=planUsage.plan.productLimit;
  const usage=limit?Math.min(100,(active/limit)*100):0;
  const timezone=metrics?.timezone||settings.openingSchedule.timezone;
  const replenishment=useMemo(()=>{
    if(accessMode!=='detailed')return [];
    const suggestStock=!access.limited && access.analytics && ['food','confectionery','retail','florist'].includes(segment.id);
    if(!suggestStock||!lowStockProducts.length)return [];
    const recentUnits=new Map<string,number>();
    const now=Date.now();
    for(const order of orders){
      const age=now-Date.parse(order.createdAt);
      if(order.storeId!==settings.id || order.paymentStatus!=='paid'||order.status==='cancelled'||!(age>=0&&age<7*86400000))continue;
      for(const row of order.items||[])if(row.productId)recentUnits.set(row.productId,(recentUnits.get(row.productId)||0)+row.quantity);
    }
    return lowStockProducts.filter(p=>p.active&&p.storeId===settings.id&&!p.madeToOrder).map(p=>{
      const sold=recentUnits.get(p.id)||0;
      const balance=Math.max(0,Number(p.stockQuantity||0)-Number(p.stockReservedQuantity||0));
      return {id:p.id,name:p.name,sold,balance,gap:sold-balance};
    }).filter(row=>row.gap>0).sort((a,b)=>b.gap-a.gap).slice(0,4);
  },[accessMode,access.limited,access.analytics,segment.id,lowStockProducts,orders,settings.id]);
  const cards=useMemo(()=>{
    if(accessMode!=='detailed')return [];
    const physicalUnits=products.reduce((total,product)=>total+(product.trackStock?Number(product.stockQuantity||0):0),0);
    const reservedUnits=products.reduce((total,product)=>total+(product.trackStock?Number(product.stockReservedQuantity||0):0),0);
    return [
      {label:'Produtos cadastrados',value:products.length,icon:Boxes},
      {label:'Produtos ativos',value:active,icon:PackageCheck},
      {label:'Produtos ocultos',value:inactive,icon:PackageX},
      {label:'Categorias',value:categories.length,icon:Tags},
      {label:'Pedidos registrados',value:count(metrics?.ordersTotal),icon:ShoppingBag},
      {label:'Estoque físico',value:physicalUnits,icon:Boxes},
      {label:'Reservado',value:-reservedUnits,icon:PackageOpen},
      {label:'Disponível',value:physicalUnits-reservedUnits,icon:PackageCheck},
    ].filter(card=>hasPhysicalStock || !['Estoque físico','Reservado','Disponível'].includes(card.label));
  },[accessMode,products,active,inactive,categories.length,metrics?.ordersTotal,hasPhysicalStock]);
  const readinessState=useMemo(()=>accessMode==='detailed'?getStoreReadiness(settings,categories,products,deliveryZones):null,[accessMode,settings,categories,products,deliveryZones]);

  if(loading)return <LoadingState label="Carregando painel..."/>;
  if(error)return <ErrorState message={error} onRetry={()=>void reloadAdmin()}/>;

  const readiness=readinessState?.steps||[];
  const readyCount=readinessState?.readyCount||0;
  const total=readinessState?.total||0;
  const readinessPercent=readinessState?.percent||0;
  const launchReady=Boolean(readinessState?.launchReady);

  const isFitness=business?.profile?.primary_segment==='fitness';
  const showCommercialPending=isAdminShortcutAvailable('/admin/gestao-comercial', access)
    && isRouteVisibleInAccessMode('/admin/gestao-comercial', accessMode, access);
  const existingDashboard=<div className="dashboard-home">
    <header className="admin-page-title dashboard-home__heading">
      <div>
        <span className="eyebrow">{segment.label}</span>
        <h1>{segmentPresentation ? segment.adminTitle : 'Painel do estabelecimento'}</h1>
      </div>
      <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
        <button type="button" className="secondary-button" onClick={() => {
          const path = publicStorefrontPath(settings.slug);
          const url = typeof window !== 'undefined' ? new URL(path, window.location.origin).toString() : path;
          void navigator.clipboard?.writeText(url).then(
            () => showToast('Link da vitrine copiado! Compartilhe no WhatsApp ou Instagram.', 'success'),
            () => showToast('Não foi possível copiar o link.', 'error'),
          );
        }}>
          <Copy size={17} aria-hidden="true"/>Copiar link
        </button>
        <a className="secondary-button" href={publicStorefrontPath(settings.slug)} target="_blank" rel="noreferrer">
          <Eye size={17} aria-hidden="true"/>Abrir loja
        </a>
      </div>
    </header>

    <div className={showCommerce && !access.limited ? 'dashboard-home__today has-metrics' : 'dashboard-home__today'}>
      <div className="dashboard-home__routine">
        <AdminRoutineActions key={settings.id + ':' + segment.id} business={business} access={access}/>
      </div>
    {showCommerce&&!access.limited&&<section className="admin-card dashboard-today-card" aria-labelledby="dashboard-today-title">
      <div className="dashboard-today-card__header">
        <div>
          <h2 id="dashboard-today-title">O que importa hoje</h2>
          <span className="dashboard-today-card__date"><CalendarDays size={15} aria-hidden="true"/>{storeDateLabel(new Date(),timezone)}</span>
        </div>
        <button type="button" className="secondary-button compact-button" disabled={metricsLoading} onClick={()=>{setMetricRetry(value=>value+1);void reloadAdmin();}}>Atualizar indicadores</button>
      </div>
      {metricsError&&<div role="alert" className="dashboard-metrics-error"><strong>Indicadores de pedidos e recebimentos indisponíveis</strong><p>{metricsError}</p><button type="button" className="secondary-button" onClick={()=>setMetricRetry((value)=>value+1)}>Tentar novamente</button></div>}
      {metricsLoading&&<p role="status">Consultando indicadores do servidor…</p>}
      <div className="dashboard-today-grid" aria-busy={metricsLoading}>
        <Link to={access.finance?"/admin/financeiro":"/admin/pedidos"} className="dashboard-today-metric"><span className="dashboard-today-metric__icon is-green"><CircleDollarSign size={17}/></span><span><small>Recebido hoje</small><strong>{amount(metrics?.receivedToday)}</strong><em>{metricCaption(`${metrics?.receivedTodayCount ?? 0} pedido(s) recebido(s)`)}</em></span><ArrowUpRight size={15}/></Link>
        <Link to="/admin/pedidos?queue=payment" className={`dashboard-today-metric ${metrics?.pendingPayments?'is-attention':''}`}><span className="dashboard-today-metric__icon is-yellow"><CircleDollarSign size={17}/></span><span><small>A receber</small><strong>{amount(metrics?.pendingAmount)}</strong><em>{metricCaption(`${metrics?.pendingPayments ?? 0} aguardando conferência`)}</em></span><ArrowUpRight size={15}/></Link>
        <Link to="/admin/pedidos?queue=payment" className={`dashboard-today-metric ${metrics?.receiptsToReview?'is-attention':''}`}><span className="dashboard-today-metric__icon is-purple"><MessageCircle size={17}/></span><span><small>Comprovantes a conferir</small><strong>{amount(metrics?.receiptsToReviewAmount)}</strong><em>{metricCaption(`${metrics?.receiptsToReview ?? 0} informado(s) pelo cliente`)}</em></span><ArrowUpRight size={15}/></Link>
        <Link to="/admin/pedidos?queue=fulfillment" className="dashboard-today-metric"><span className="dashboard-today-metric__icon is-orange"><ShoppingBag size={17}/></span><span><small>Pedidos novos</small><strong>{count(metrics?.ordersToday)}</strong><em>{metricCaption(`${metrics?.processingOrders ?? 0} em processamento`)}</em></span><ArrowUpRight size={15}/></Link>
        <Link to="/admin/pedidos?queue=scheduled" className="dashboard-today-metric"><span className="dashboard-today-metric__icon is-purple"><CalendarDays size={17}/></span><span><small>Agendados hoje</small><strong>{count(metrics?.scheduledToday)}</strong><em>{metricCaption('encomendas programadas')}</em></span><ArrowUpRight size={15}/></Link>
        {hasPhysicalStock&&<Link to="/admin/estoque" className={`dashboard-today-metric ${lowStockProducts.length?'is-attention':''}`}><span className="dashboard-today-metric__icon is-red"><PackageOpen size={17}/></span><span><small>Estoque baixo</small><strong>{lowStockProducts.length}</strong><em>{lowStockProducts.length?'itens para revisar':'tudo sob controle'}</em></span><ArrowUpRight size={15}/></Link>}
      </div>
    </section>}

    </div>
    {showCommercialPending && <CommercialPendingActions key={settings.id} storeId={settings.id} timezone={timezone || "America/Sao_Paulo"} />}
    {accessMode === 'detailed' ? <div className="dashboard-home__details" aria-label="Recursos avançados e gestão da loja">
      <div className="dashboard-home__details-heading">
        <span className="eyebrow">GESTÃO E RECURSOS AVANÇADOS</span>
      </div>
      {['food','confectionery'].includes(segment.id) && !access.limited && (
        <details className="admin-card dashboard-home__disclosure">
          <summary><ChefHat size={19} aria-hidden="true"/><span>Produção e entregas (ficha técnica e lotes)</span><ChevronDown size={17} aria-hidden="true"/></summary>
          <FoodProductionPlanner key={settings.id} store={settings.id} orders={orders} timezone={timezone}/>
        </details>
      )}
      {replenishment.length>0 && <details className="admin-card dashboard-home__disclosure">
        <summary>Reposição sugerida · {replenishment[0].name}</summary>
        <p>Para repetir o volume dos pedidos pagos e carregados dos últimos 7 dias, confira o saldo no ponto de venda antes de repor.</p>
        {replenishment.map(row=><p key={row.id}><strong>{row.name}</strong> · {row.sold} vendidas · {row.balance} disponíveis no cadastro · faltam {row.gap}</p>)}
        <Link to="/admin/estoque">Conferir estoque por local</Link>
      </details>}
      <details className="admin-card dashboard-home__disclosure">
        <summary><span>Rotina de {segment.label}</span><ChevronDown size={17} aria-hidden="true"/></summary>
        <SegmentDailyFocus
          segmentId={segment.id}
          access={access}
          pendingOrders={metrics?.processingOrders}
          lowStockCount={hasPhysicalStock ? lowStockProducts.length : undefined}
          scheduledToday={metrics?.scheduledToday}
          metricsUnavailable={Boolean(metricsError)}
          showMetrics={!showCommerce}
          expandChecklist
        />
      </details>
    {showCommerce?<details className="admin-card dashboard-readiness-details dashboard-home__disclosure"><summary><Settings size={18} aria-hidden="true"/><span>Configuração da loja</span><small>{launchReady ? 'Vitrine operacional' : `${readyCount} de ${total} prontos`}</small><ChevronDown size={17} aria-hidden="true"/></summary><section className={`store-readiness ${launchReady?'is-ready':''}`}><div className="store-readiness__heading"><div><span className="eyebrow">PRONTO PARA VENDER</span><h2>{launchReady?'Sua vitrine está operacional':'Finalize a configuração comercial'}</h2><p>{launchReady?'Os itens essenciais estão configurados. Faça um pedido de teste antes de divulgar o link.':'Conclua os pontos abaixo para evitar que um cliente chegue a uma vitrine incompleta.'}</p><Link to="/admin/primeiros-passos" className="text-link">Abrir roteiro de implantação →</Link></div><div className="store-readiness__score"><Rocket size={22}/><strong>{readinessPercent}%</strong><span>{readyCount}/{total} itens</span></div></div><div className="progress-track store-readiness__progress"><div style={{width:`${readinessPercent}%`}}/></div><div className="store-readiness-list">{readiness.map((item)=><Link to={item.to} key={item.key} className={item.ready?'is-done':''}>{item.ready?<CheckCircle2 size={19}/>:<Circle size={19}/>}<div><strong>{item.label}</strong><span>{item.ready?'Configurado':item.help}</span></div><ArrowUpRight size={16}/></Link>)}</div></section></details>:null}

    {showCommerce&&<details className="admin-card dashboard-indicators dashboard-home__disclosure"><summary><span>Indicadores do catálogo e estoque</span><ChevronDown size={17} aria-hidden="true"/></summary><div className="stat-grid">{cards.map(({label,value,icon:Icon})=><article className="stat-card" key={label}><div className="stat-icon"><Icon size={20}/></div><span>{label}</span><strong>{value}</strong></article>)}</div></details>}

    <details className="admin-card vw-dashboard-secondary dashboard-home__disclosure"><summary><span>Plano e informações da loja</span><ChevronDown size={17} aria-hidden="true"/></summary><div className={`dashboard-grid ${showCommerce?'':'dashboard-grid--single'}`}>{showCommerce&&<section className="admin-card"><div className="admin-card__header"><div><span className="eyebrow">PLANO {planUsage.plan.name.toUpperCase()}</span><h2>Uso do catálogo</h2></div><span>{active}/{limit??'∞'} ativos</span></div>{limit!=null&&<div className="progress-track"><div style={{width:`${usage}%`}}/></div>}<p>{limit==null?'Seu plano não possui limite de produtos ativos.':planUsage.canActivateProduct?`Você ainda pode publicar ${Math.max(0,limit-active)} produto(s). Cadastros ocultos não entram no limite.`:'O limite de produtos ativos deste plano foi atingido. Você pode continuar cadastrando itens ocultos ou desativar um produto para publicar outro.'}</p><div className="dashboard-plan-links"><Link to="/admin/produtos" className="text-link">Gerenciar produtos →</Link>{!access.limited&&<Link to="/admin/plano" className="text-link">Ver plano e vantagens →</Link>}</div></section>}<section className="admin-card"><div className="admin-card__header"><div><span className="eyebrow">IDENTIDADE</span><h2>Sua loja</h2></div><ImageWithFallback className="dashboard-store-logo" src={logoUrl} fallbackSrc={segmentPresentation?'/assets/placeholder-catalog.svg':undefined} alt="Logo da loja"/></div><div className="store-data-list"><div><span>Nome</span><strong>{settings.name}</strong></div><div><span>WhatsApp</span><strong>{settings.whatsapp||'Não informado'}</strong></div><div><span>Localização</span><strong>{settings.city} · {settings.state}</strong></div></div><Link to="/admin/configuracoes" className="text-link">Editar configurações →</Link></section></div></details>


    </div> : (
      <div className="admin-card dashboard-simplified-note">
        <div>
          <strong>Modo Simplificado ativo</strong>
          <span>Exibindo apenas as rotinas e os indicadores principais de {segment.label}.</span>
        </div>
        <button type="button" className="secondary-button compact-button" onClick={() => writeAdminAccessMode('detailed')}>
          <LayoutGrid size={15} aria-hidden="true" />
          <span>Ver todas as telas</span>
        </button>
      </div>
    )}
  </div>;
  return isFitness&&business ? <>
    <FitnessDashboard storeId={settings.id} storeName={settings.name} timezone={timezone} business={business} limited={Boolean(membership?.limitedAccess)} metrics={metrics} metricsLoading={metricsLoading} metricsError={metricsError}/>
    {accessMode === 'detailed' ? (
      <details className="fitness-home-more"><summary>Mais ferramentas e informações da loja</summary>{existingDashboard}</details>
    ) : (
      <div className="admin-card dashboard-simplified-note">
        <div>
          <strong>Modo Simplificado ativo</strong>
          <span>Atalhos e ferramentas extras estão ocultos para agilizar sua rotina.</span>
        </div>
        <button type="button" className="secondary-button compact-button" onClick={() => writeAdminAccessMode('detailed')}>
          <LayoutGrid size={15} aria-hidden="true" />
          <span>Ver todas as telas</span>
        </button>
      </div>
    )}
  </> : existingDashboard;
}

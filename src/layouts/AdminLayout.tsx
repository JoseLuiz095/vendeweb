import './mobile-workspace.css';
import '../styles/material-density-workspaces.css';
import '../styles/workspace-finish.css';
import '../styles/admin-mobile-rapid.css';
import '../styles/admin-routine-motion.css';
import {NavFolder} from '../components/admin/NavFolder';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
import { MessageCircle } from 'lucide-react';
import { customerSupportEnabled } from '../services/customerSupportApi';
import FitnessOfficeGate from '../fitness/FitnessOfficeGate';
import {isFitnessOffice,officePaths} from '../fitness/officeModel';
import {HeartPulse} from 'lucide-react';
import '../fitness/fitness-office.css';
import {Printer,ClipboardList,Layers3,Calculator} from 'lucide-react';
import '../printing/printing-office.css';
import {
  AlertTriangle,
  BadgeDollarSign,
  BarChart3,
  BellRing,
  Boxes,
  CircleCheckBig,
  Clock3,
  Dumbbell,
  ExternalLink,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Smartphone,
  Sparkles,
  Tags,
  Truck,
  UtensilsCrossed,
  Users,
  WalletCards,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { PlatformHelpButton } from '../components/PlatformHelpButton';
import { AdminNotifications } from '../components/admin/AdminNotifications';
import { AdminStoreShare } from '../components/admin/AdminStoreShare';
import { ImageWithFallback } from '../components/ui/ImageWithFallback';
import { useAuth } from '../contexts/AuthContext';
import { useStore } from '../contexts/StoreContext';
import { billingApi, type StoreBillingOverview } from '../services/billingApi';
import { getBillingVisualStatus } from '../utils/billingStatus';
import { planHasFeature } from '../utils/plan';
import { publicStorefrontPath } from '../utils/storefrontRoute';
import { getBusinessSegment, resolveBusinessTheme, isDefaultStoreImage } from '../segments/businessSegments';
import { getSegmentPlaybook, type PlaybookDockIconKey } from '../segments/segmentPlaybooks';
import { isAdminShortcutAvailable, isAdminShortcutCurrent, visibleAdminShortcuts, type AdminShortcutAccess } from '../segments/adminShortcutPolicy';
import { AdminContextualHelp } from '../components/admin/AdminContextualHelp';
import { PLATFORM_BRAND } from '../lib/brand';
import '../segments/segments.css';
import { useBusinessStatus } from '../platform/useBusinessStatus';
import { useAdminMobileNavigation } from '../hooks/useAdminMobileNavigation';
import { moduleIsActive } from '../platform/api';
import { usePwaIdentity } from '../services/pwaIdentity';
import { getInstallPrompt, installPwa, subscribeInstallPrompt } from '../services/pwaInstall';
import { PwaAccessCard } from '../components/PwaAccessCard';
import { Copy, CreditCard } from 'lucide-react';
import { storeApi } from '../services/storeApi';
import { UserProfileMenu, type ProfileMenuItem } from '../components/ui/UserProfileMenu';
import { useCounterSalesMode } from '../hooks/useCounterSalesMode';
import {
  ADMIN_ACCESS_MODE_EVENT,
  ADMIN_ACCESS_MODE_KEY,
  confirmAdminAccessMode,
  isAdminAccessModeConfirmed,
  isRouteVisibleInAccessMode,
  prefetchSimplifiedRoutes,
  readAdminAccessMode,
  toggleAdminAccessMode,
  writeAdminAccessMode,
  type AdminAccessMode,
} from '../utils/adminAccessMode';
import '../components/admin/admin-navigation.css';
import './operational-navigation.css';
import './fitness-mobile-navigation.css';
import './mobile-bottom-nav.css';
import '../styles/operational-summary.css';

const navSections: Array<{ label: string; items: Array<{ to: string; label: string; icon: LucideIcon; end?: boolean; requiresFeature?: string }> }> = [
  {
    label: 'Início',
    items: [
      { to: '/admin', label: 'Visão geral', icon: LayoutDashboard, end: true },
      { to: '/admin/primeiros-passos', label: 'Primeiros passos', icon: Rocket },
      { to: '/admin/ia', label: 'Central de IA', icon: Sparkles },
    ],
  },
  {
    label: 'Operação',
    items: [
      { to: '/admin/pedidos', label: 'Pedidos', icon: ShoppingBag },
      { to: '/admin/vendas-presenciais', label: 'Vendas presenciais', icon: WalletCards },
      { to: '/admin/mesas', label: 'Mesas e garçom', icon: UtensilsCrossed },
      { to: '/admin/gestao-comercial', label: 'Gestão comercial & O.S.', icon: Boxes },
      { to: '/admin/financeiro', label: 'Financeiro', icon: Landmark, requiresFeature: 'finance' },
      { to: '/admin/analytics', label: 'Análises', icon: BarChart3, requiresFeature: 'analytics' },
    ],
  },
  {
    label: 'Catálogo e entregas',
    items: [
      { to: '/admin/produtos', label: 'Catálogo', icon: Package },
      { to: '/admin/estoque', label: 'Estoque e locais', icon: Boxes },
      { to: '/admin/categorias', label: 'Categorias', icon: Tags },
      { to: '/admin/entregas', label: 'Entregas', icon: Truck },
    ],
  },
  {
    label: 'Loja e conta',
    items: [
      { to: '/admin/configuracoes', label: 'Configurações da loja', icon: Settings },
      { to: '/admin/configuracoes#settings-pix', label: 'Recebimento das vendas', icon: WalletCards },
      { to: '/admin/plano', label: 'Plano e pagamentos VendeWeb', icon: BadgeDollarSign },
    ],
  },
  {
    label: 'Mais ferramentas',
    items: [
      { to: '/admin/modulos', label: 'Módulos opcionais', icon: Boxes },
      { to: '/admin/negocio', label: 'Segmento e permissões', icon: ShieldCheck },
    ],
  },
];

const fitnessOfficeNav: typeof navSections = [
 {label:'Seu dia a dia',items:[{to:'/admin',label:'Hoje',icon:LayoutDashboard,end:true},{to:officePaths.people,label:'Alunos e pacientes',icon:Users},{to:officePaths.agenda,label:'Agenda',icon:Clock3},{to:officePaths.care,label:'Atendimentos',icon:HeartPulse},{to:officePaths.partners,label:'Parceria e combos',icon:Users},{to:officePaths.contracts,label:'Contratações',icon:ShoppingBag},{to:officePaths.finance,label:'Financeiro',icon:Landmark,requiresFeature:'finance'}]},
 {label:'Gestão e ferramentas',items:[{to:officePaths.store,label:'Minha loja',icon:Store},{to:officePaths.team,label:'Equipe e acesso',icon:ShieldCheck},{to:officePaths.settings,label:'Configurações',icon:Settings}]}
];
const printingNavSections: typeof navSections = [
 {label:'Sua oficina',items:[{to:'/admin',label:'Mesa de trabalho',icon:LayoutDashboard,end:true},{to:'/admin/impressao-3d/orcamentos',label:'Orçamentos e projetos',icon:ClipboardList},{to:'/admin/pedidos',label:'Pedidos e entregas',icon:ShoppingBag},{to:'/admin/impressao-3d/producao',label:'Fila de impressão',icon:Printer}]},
 {label:'Materiais e resultado',items:[{to:'/admin/estoque',label:'Filamentos e materiais',icon:Layers3},{to:'/admin/impressao-3d/custos',label:'Custos e precificação',icon:Calculator},{to:'/admin/financeiro',label:'Caixa e resultado',icon:Landmark,requiresFeature:'finance'}]},
 {label:'Vendas',items:[{to:'/admin/produtos',label:'Catálogo de peças',icon:Package},{to:'/admin/vendas-presenciais',label:'Venda presencial',icon:WalletCards},{to:'/admin/analytics',label:'Análises de vendas',icon:BarChart3,requiresFeature:'analytics'}]},
 {label:'Loja e conta',items:[{to:'/admin/configuracoes',label:'Configurações da loja',icon:Settings},{to:'/admin/configuracoes#settings-pix',label:'Recebimentos e Pix',icon:WalletCards},{to:'/admin/plano',label:'Meu plano VendeWeb',icon:BadgeDollarSign}]},
 {label:'Mais ferramentas',items:[{to:'/admin/categorias',label:'Categorias do catálogo',icon:Tags},{to:'/admin/entregas',label:'Áreas de entrega',icon:Truck},{to:'/admin/negocio',label:'Segmento e permissões',icon:ShieldCheck},{to:'/admin/modulos',label:'Recursos avançados',icon:Boxes},{to:'/admin/ia',label:'Central de IA',icon:Sparkles}]}
];
const segmentMenuLabels: Record<string, Record<string,string>> = {
 food:{'/admin/produtos':'Cardápio','/admin/pedidos':'Pedidos e preparo'},
 confectionery:{'/admin/produtos':'Doces e encomendas','/admin/pedidos':'Pedidos e encomendas'},
 retail:{'/admin/produtos':'Produtos','/admin/pedidos':'Vendas e pedidos'},
 rentals:{'/admin/produtos':'Catálogo para locação','/admin/pedidos':'Pedidos e pagamentos'},
 services:{'/admin/produtos':'Serviços à venda','/admin/pedidos':'Contratações'},
 florist:{'/admin/produtos':'Flores e presentes','/admin/pedidos':'Encomendas e entregas'},
 personal:{'/admin/produtos':'Consultorias e serviços','/admin/pedidos':'Contratações'},
 nutrition:{'/admin/produtos':'Consultas e pacotes','/admin/pedidos':'Contratações'},
 beauty:{'/admin/produtos':'Produtos para revenda','/admin/pedidos':'Vendas de produtos','/admin/financeiro':'Financeiro geral'},
 creator:{'/admin/produtos':'Produtos e parcerias','/admin/pedidos':'Vendas e contratações'},
};

function segmentSections(segment:string): typeof navSections {
 const all=navSections.flatMap(section=>section.items);
 const pick=(paths:string[])=>paths.flatMap(path=>all.filter(item=>item.to===path));
 const catalog:Record<string,string>={food:'Cardápio e estoque',confectionery:'Doces e produção',retail:'Produtos e estoque',rentals:'Catálogo de locação',services:'Serviços à venda',personal:'Consultorias à venda',nutrition:'Consultas e pacotes',florist:'Flores e presentes',creator:'Ofertas e parcerias'};
 if(segment==='beauty') return [
  {label:'Seu dia a dia',items:[...pick(['/admin']),{to:'/admin/beleza?tab=agenda',label:'Agenda',icon:Clock3},{to:'/admin/beleza?tab=clientes',label:'Clientes',icon:Users},{to:'/admin/beleza?tab=caixa',label:'Caixa do salão',icon:Landmark}]},
  {label:'Gestão do salão',items:[{to:'/admin/beleza?tab=servicos',label:'Serviços e preços',icon:Package},{to:'/admin/beleza?tab=equipe',label:'Equipe e horários',icon:Users},{to:'/admin/beleza?tab=insumos',label:'Insumos',icon:Boxes},{to:'/admin/beleza?tab=politicas',label:'Sinais e políticas',icon:ShieldCheck},{to:'/admin/beleza?tab=solicitacoes',label:'Solicitações',icon:MessageCircle}]},
  {label:'Venda de produtos',items:pick(['/admin/produtos','/admin/pedidos','/admin/estoque','/admin/categorias','/admin/vendas-presenciais','/admin/financeiro'])},
  {label:'Configuração',items:pick(['/admin/configuracoes','/admin/plano','/admin/negocio','/admin/primeiros-passos'])},
 ];
 return [
  {label:'Seu dia a dia',items:pick(['/admin','/admin/pedidos','/admin/vendas-presenciais','/admin/mesas','/admin/gestao-comercial'])},
  {label:catalog[segment]||'Catálogo e estoque',items:pick(['/admin/produtos','/admin/estoque','/admin/categorias'])},
  {label:'Financeiro e resultados',items:pick(['/admin/financeiro','/admin/analytics'])},
  {label:'Loja e recebimentos',items:pick(['/admin/configuracoes','/admin/configuracoes#settings-pix','/admin/entregas','/admin/plano'])},
  {label:'Ferramentas e configuração',items:[...pick(['/admin/primeiros-passos','/admin/ia']),{to:'/admin/automacoes',label:'Automações',icon:BellRing},...pick(['/admin/modulos','/admin/negocio'])]},
 ];
}
const dockIcons: Record<PlaybookDockIconKey, LucideIcon> = {
  overview: LayoutDashboard,
  orders: ShoppingBag,
  catalog: Package,
  finance: Landmark,
  schedule: Clock3,
  production: Printer,
  clients: Users,
};
const BILLING_WARNING_DAYS = 7;

export default function AdminLayout() {
  const { settings, planUsage, dataMode, products, saveSettings } = useStore();
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [copiedStoreLink, setCopiedStoreLink] = useState(false);
  const handleProfileLogoUpload = async (file: File) => {
    if (!settings.id || avatarBusy) return;
    setAvatarBusy(true);
    try {
      const { url } = await storeApi.uploadStoreAsset(settings.id, file, 'logo');
      await saveSettings({ ...settings, logoUrl: url });
    } finally {
      setAvatarBusy(false);
    }
  };
  const { user, signOut, platformAdmin, membership, memberships, selectStore } = useAuth();
  const {state:business,loading:businessLoading}=useBusinessStatus(membership?.storeId||'');
  const { enabled: counterSalesEnabled } = useCounterSalesMode(dataMode === 'demo' || !['owner','admin','manager'].includes(membership?.role || '') ? '' : membership?.storeId || '');
  const navigate = useNavigate();
  const location = useLocation();
  usePwaIdentity(settings.id&&settings.slug?{kind:'admin',slug:settings.slug,storeId:settings.id,name:settings.name,iconUrl:settings.logoUrl}:null);
  useEffect(()=>{
    const requested=new URLSearchParams(location.search).get('store');
    if(!requested || !memberships.some(item=>item.storeId===requested))return;
    if(membership?.storeId!==requested)selectStore(requested);
    navigate(location.pathname,{replace:true});
  },[location.pathname,location.search,membership?.storeId,memberships,selectStore,navigate]);
  const [open, setOpen] = useState(false);
  const { triggerRef, sidebarRef } = useAdminMobileNavigation(open, setOpen);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [accessMode, setAccessMode] = useState<AdminAccessMode>(() => readAdminAccessMode());
  const modeScope = user?.id || '1';
  const [modeConfirmed, setModeConfirmed] = useState<boolean>(() => isAdminAccessModeConfirmed(modeScope));
  const [isMobileOrStandalone, setIsMobileOrStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth <= 820 || Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches);
  });
  useEffect(() => {
    setModeConfirmed(isAdminAccessModeConfirmed(modeScope));
  }, [modeScope]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches)
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (standalone) {
      try { window.localStorage.setItem('vendeweb:admin-pwa-active:v1', '1'); } catch { /* opcional */ }
    }
    const syncViewport = () => {
      setIsMobileOrStandalone(window.innerWidth <= 820 || Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches));
    };
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);
  const [billingOverview, setBillingOverview] = useState<StoreBillingOverview | null>(null);
  const installPrompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt, () => null);
  const segment = getBusinessSegment(business?.profile?.primary_segment || settings.visualTheme);
  const segmentPresentation = segment.id !== 'food' && settings.visualTheme.preset !== 'doce_lua';
  const logoUrl = segmentPresentation && isDefaultStoreImage(settings.logoUrl) ? '/assets/placeholder-catalog.svg' : settings.logoUrl;
  const theme = resolveBusinessTheme(settings.visualTheme);
  const segmentStyle = segmentPresentation ? { '--segment-primary': theme.primaryColor, '--segment-accent': theme.accentColor } as CSSProperties : undefined;
  const fitnessOffice=isFitnessOffice(business,membership?.role,Boolean(membership?.limitedAccess));
  const showFitnessDock = fitnessOffice;
  const officeSections=fitnessOfficeNav.map(section=>({...section,items:section.items.filter(item=>(item.to!==officePaths.people||moduleIsActive(business,'clients'))&&(item.to!==officePaths.agenda||moduleIsActive(business,'appointments'))&&(![officePaths.contracts,officePaths.finance,officePaths.partners].includes(item.to)||['owner','admin'].includes(membership?.role||'')))}));
  const isPrintingOffice = segment.id === 'printing3d' && Boolean(business?.profile) && !membership?.limitedAccess && ['owner','admin','manager'].includes(membership?.role||'');
  const shortcutAccess: AdminShortcutAccess = {
    segment: segment.id, role: membership?.role, limited: Boolean(membership?.limitedAccess),
    finance: planHasFeature(planUsage.plan, 'finance'), analytics: planHasFeature(planUsage.plan, 'analytics'),
    counterSales: counterSalesEnabled, support: customerSupportEnabled, tracksStock: products.some(p => p.trackStock),
    printingOffice: isPrintingOffice, modules: business?.modules.filter(item => item.effective).map(item => item.code) || [],
  };
  const dailySections=(fitnessOffice?officeSections:isPrintingOffice?printingNavSections:segmentSections(segment.id)).map(section=>{
    const preparationNavAllowed = new Set(['/admin','/admin/primeiros-passos','/admin/produtos','/admin/estoque','/admin/categorias','/admin/entregas','/admin/configuracoes','/admin/negocio']);
    const deliverySegments = ['food', 'confectionery', 'retail', 'printing3d', 'rentals', 'florist'];
    const items = section.items.filter((item) => (!item.requiresFeature || planHasFeature(planUsage.plan, item.requiresFeature))
      && isAdminShortcutAvailable(item.to, shortcutAccess)
      && isRouteVisibleInAccessMode(item.to, accessMode, shortcutAccess)
      && (item.to !== '/admin/ia' || membership?.role === 'owner' || membership?.role === 'admin')
      && (!membership?.limitedAccess || preparationNavAllowed.has(item.to.split('#')[0]))
      && (item.to !== '/admin/entregas' || deliverySegments.includes(segment.id))
      && (item.to !== '/admin/estoque' || deliverySegments.includes(segment.id) || products.some((product) => product.trackStock)));

    return {...section,items};
  });
  const shortcuts=dailySections.flatMap(section=>section.items).filter(item=>item.to!=='/admin');
  useEffect(()=>{if(isPrintingOffice&&!location.hash){window.scrollTo({top:0,behavior:'auto'});document.getElementById('admin-main')?.scrollTo({top:0});}},[isPrintingOffice,location.pathname,location.hash]);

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

  useEffect(() => {
    if (accessMode !== 'simplified' || businessLoading || !membership?.storeId) return;
    if (settings.id && settings.id !== membership.storeId) return;
    prefetchSimplifiedRoutes(segment.id, {
      fitnessOffice,
      printingOffice: isPrintingOffice,
      finance: shortcutAccess.finance,
      analytics: shortcutAccess.analytics,
      counterSales: shortcutAccess.counterSales,
      support: shortcutAccess.support,
      limited: shortcutAccess.limited,
    });
  }, [
    accessMode,
    businessLoading,
    membership?.storeId,
    settings.id,
    segment.id,
    fitnessOffice,
    isPrintingOffice,
    shortcutAccess.finance,
    shortcutAccess.analytics,
    shortcutAccess.counterSales,
    shortcutAccess.support,
    shortcutAccess.limited,
  ]);

  const handleSelectAccessMode = (next: AdminAccessMode) => {
    writeAdminAccessMode(next);
    confirmAdminAccessMode(modeScope);
    setAccessMode(next);
    setModeConfirmed(true);
  };

  const handleToggleAccessMode = () => {
    handleSelectAccessMode(toggleAdminAccessMode(accessMode));
  };

  useEffect(() => {
    try { setSidebarCollapsed(window.localStorage.getItem('foodweb_admin_sidebar_collapsed') === '1'); } catch { /* storage indisponível */ }
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem('foodweb_admin_sidebar_collapsed', sidebarCollapsed ? '1' : '0'); } catch { /* storage indisponível */ }
  }, [sidebarCollapsed]);

  const installAdminApp = async () => { await installPwa(); };

  const logout = async () => {
    try { window.sessionStorage.setItem('vendeweb:admin-explicit-logout', '1'); } catch { /* opcional */ }
    navigate('/admin/login', { replace: true, state: { loggedOut: true } });
    await signOut();
  };

  useEffect(() => {
    let active = true;
    if (!settings.id) {
      setBillingOverview(null);
      return () => { active = false; };
    }

    const refresh = () => void billingApi.getOverview(settings.id)
      .then((overview) => { if (active) setBillingOverview(overview); })
      .catch(() => { if (active) setBillingOverview(null); });

    refresh();
    const interval = window.setInterval(refresh, 120_000);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [settings.id]);

  const storeOnline = settings.active && settings.accessStatus !== 'suspended';
  const storefrontHref = publicStorefrontPath(settings.slug);
  const billingStatus = getBillingVisualStatus({
    billingState: billingOverview?.subscription?.billingState,
    nextDueDate: billingOverview?.subscription?.nextDueDate,
    dueDay: billingOverview?.subscription?.dueDay,
    warningDays: BILLING_WARNING_DAYS,
  });
  const subscription = billingOverview?.subscription;
  const planIdentity = `${billingOverview?.currentPlan?.name || ''} ${planUsage.plan.name || ''}`;
  const isComplimentaryPlan = subscription?.billingState === 'complimentary'
    || (subscription?.billingMode === 'complimentary' && subscription.billingState !== 'trial')
    || (subscription?.status === 'active' && subscription.billingAmount === 0 && planUsage.subscriptionStatus !== 'trial')
    || /vital[ií]cio|cortesia|isenta|sem cobrança/i.test(planIdentity);

  return (
    <div data-fitness-office={fitnessOffice||undefined} data-printing-office={isPrintingOffice||undefined} data-business-segment={segment.id} data-visual-preset={settings.visualTheme.preset} style={segmentStyle} className={`admin-shell vw-rapid-admin food-admin-parity-v054 ${segmentPresentation ? 'admin-business-theme' : ''} ${sidebarCollapsed ? "is-sidebar-collapsed" : ""}`}>
      <a className="admin-operation-skip" href="#admin-main">Ir para o conteúdo</a>
      <button ref={triggerRef} type="button" className="admin-mobile-menu" onClick={() => setOpen(true)} aria-label="Abrir menu" aria-expanded={open} aria-controls="admin-sidebar"><Menu size={21} /></button>
      {open && <button type="button" className="admin-backdrop" onClick={() => setOpen(false)} aria-label="Fechar menu" tabIndex={-1} aria-hidden="true" />}

      <aside ref={sidebarRef} id="admin-sidebar" className={`admin-sidebar ${open ? 'is-open' : ''}`} role={open ? 'dialog' : undefined} aria-label={open ? 'Menu do negócio' : undefined} aria-modal={open || undefined}>
        <button className="admin-sidebar-close" onClick={() => setOpen(false)} aria-label="Fechar"><X /></button>
        <button type="button" className="admin-sidebar-collapse" onClick={() => setSidebarCollapsed((current) => !current)} aria-pressed={sidebarCollapsed} aria-label={sidebarCollapsed ? "Expandir menu" : "Recolher menu"} title={sidebarCollapsed ? "Expandir menu" : "Recolher menu"}>{sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button>
        <div className="admin-brand">{segmentPresentation?<Store size={24}/>:<img className="platform-brand-icon" src="/assets/vendeweb-mark.svg" alt=""/>}<div><strong>{PLATFORM_BRAND}</strong><span>{segmentPresentation?segment.adminTitle:'Administração'}</span></div></div>
        <div className="admin-store-mini"><ImageWithFallback src={logoUrl} fallbackSrc={segmentPresentation?'/assets/placeholder-catalog.svg':undefined} alt={`Logo ${settings.name}`} /><div><strong>{settings.name}</strong><span>{settings.city} · {settings.state}</span></div></div>

        <div className="admin-sidebar__mode" role="group" aria-label="Visualização do painel">
          <span>Visualização do painel</span>
          <div className="admin-sidebar__mode-actions">
            <button
              type="button"
              aria-pressed={accessMode === 'simplified'}
              className={accessMode === 'simplified' ? 'is-active' : ''}
              onClick={() => handleSelectAccessMode('simplified')}
            >
              <Layers3 size={15} aria-hidden="true" />
              <span>Simplificado</span>
            </button>
            <button
              type="button"
              aria-pressed={accessMode === 'detailed'}
              className={accessMode === 'detailed' ? 'is-active' : ''}
              onClick={() => handleSelectAccessMode('detailed')}
            >
              <LayoutGrid size={15} aria-hidden="true" />
              <span>Detalhado</span>
            </button>
          </div>
        </div>

        {memberships.length > 1 && (
          <label className="admin-store-switcher">
            <span>Loja ativa</span>
            <select value={membership?.storeId || ''} onChange={(event) => selectStore(event.target.value)}>
              {memberships.map((item) => <option value={item.storeId} key={item.storeId}>{item.storeId === settings.id ? settings.name : item.storeName || item.storeId}</option>)}
            </select>
          </label>
        )}

        <nav id="admin-navigation" className="admin-nav" aria-label="Navegação do negócio">
          {customerSupportEnabled&&!membership?.limitedAccess&&['owner','admin','manager'].includes(membership?.role||'')&&isRouteVisibleInAccessMode('/admin/atendimento',accessMode,shortcutAccess)&&<div className="admin-nav__group"><NavLink to="/admin/atendimento" onClick={()=>setOpen(false)}><MessageCircle size={18}/><span className="admin-nav-text">Atendimento</span></NavLink></div>}
          {business?.profile?.primary_segment==='rentals'&&moduleIsActive(business,'rentals')&&!membership?.limitedAccess&&['owner','admin','manager'].includes(membership?.role||'')&&isRouteVisibleInAccessMode('/admin/modulos?tab=rentals',accessMode,shortcutAccess)&&<div className="admin-nav__group"><span className="admin-nav__label">Locações</span><Link to="/admin/modulos?tab=rentals" onClick={()=>setOpen(false)} className={isAdminShortcutCurrent('/admin/modulos?tab=rentals',location.pathname,location.search,location.hash)?'active':''} aria-current={isAdminShortcutCurrent('/admin/modulos?tab=rentals',location.pathname,location.search,location.hash)?'page':undefined}><Boxes size={18}/><span className="admin-nav-text">Reservas e equipamentos</span></Link></div>}
          {!isPrintingOffice&&business?.profile?.primary_segment==='printing3d'&&moduleIsActive(business,'custom')&&!membership?.limitedAccess&&isRouteVisibleInAccessMode('/admin/modulos?tab=custom',accessMode,shortcutAccess)&&<div className="admin-nav__group"><span className="admin-nav__label">Impressão 3D</span><Link to="/admin/modulos?tab=custom" onClick={()=>setOpen(false)} className={isAdminShortcutCurrent('/admin/modulos?tab=custom',location.pathname,location.search,location.hash)?'active':''} aria-current={isAdminShortcutCurrent('/admin/modulos?tab=custom',location.pathname,location.search,location.hash)?'page':undefined}><Boxes size={18}/><span className="admin-nav-text">Orçamentos e personalizados</span></Link></div>}
          {!fitnessOffice&&segment.id==='fitness'&&!membership?.limitedAccess&&business?.profile&&['clients','training','appointments'].some(code=>moduleIsActive(business,code as 'clients'|'training'|'appointments'))&&<div className="admin-nav__group"><span className="admin-nav__label">Academia</span>{moduleIsActive(business,'clients')&&isRouteVisibleInAccessMode('/admin/operacao?tab=clients',accessMode,shortcutAccess)&&<Link to="/admin/operacao?tab=clients" onClick={()=>setOpen(false)} className={isAdminShortcutCurrent('/admin/operacao?tab=clients',location.pathname,location.search,location.hash)?'active':''} aria-current={isAdminShortcutCurrent('/admin/operacao?tab=clients',location.pathname,location.search,location.hash)?'page':undefined}><LayoutDashboard size={18}/><span className="admin-nav-text">Alunos</span></Link>}{moduleIsActive(business,'training')&&isRouteVisibleInAccessMode('/admin/fitness#treinos',accessMode,shortcutAccess)&&<Link to="/admin/fitness#treinos" onClick={()=>setOpen(false)} className={isAdminShortcutCurrent('/admin/fitness#treinos',location.pathname,location.search,location.hash)?'active':''} aria-current={isAdminShortcutCurrent('/admin/fitness#treinos',location.pathname,location.search,location.hash)?'page':undefined}><Boxes size={18}/><span className="admin-nav-text">Treinos</span></Link>}{moduleIsActive(business,'appointments')&&isRouteVisibleInAccessMode('/admin/fitness',accessMode,shortcutAccess)&&<NavLink to="/admin/fitness" onClick={()=>setOpen(false)}><Clock3 size={18}/><span className="admin-nav-text">Agenda e horários</span></NavLink>}</div>}
          {!fitnessOffice&&business?.profile&&segment.id!=='fitness'&&segment.id!=='beauty'&&['clients','appointments','creator','training','nutrition'].some(code=>moduleIsActive(business,code as 'clients'|'appointments'|'creator'|'training'|'nutrition'))&&!membership?.limitedAccess&&(()=>{
            const routineItems=[
              ...(moduleIsActive(business,'appointments')&&isRouteVisibleInAccessMode('/admin/operacao?tab=appointments',accessMode,shortcutAccess)?[{to:'/admin/operacao?tab=appointments',label:'Agenda de atendimentos',icon:Clock3}]:[]),
              ...(moduleIsActive(business,'clients')&&isRouteVisibleInAccessMode('/admin/operacao?tab=clients',accessMode,shortcutAccess)?[{to:'/admin/operacao?tab=clients',label:segment.id==='nutrition'?'Clientes e pacientes':segment.id==='personal'?'Alunos':'Clientes',icon:Users}]:[]),
              ...(moduleIsActive(business,'creator')&&isRouteVisibleInAccessMode('/admin/operacao?tab=campaigns',accessMode,shortcutAccess)?[{to:'/admin/operacao?tab=campaigns',label:'Campanhas e parcerias',icon:Sparkles}]:[]),
              ...(isRouteVisibleInAccessMode('/admin/operacao',accessMode,shortcutAccess)?[{to:'/admin/operacao',label:'Todas as rotinas',icon:LayoutDashboard}]:[]),
            ];
            if(!routineItems.length)return null;
            return <div className="admin-nav__group"><span className="admin-nav__label">Rotina do negócio</span>{routineItems.map(({to,label,icon:Icon})=>{const current=isAdminShortcutCurrent(to,location.pathname,location.search,location.hash);return <Link key={to} to={to} onClick={()=>setOpen(false)} className={current?'active':''} aria-current={current?'page':undefined}><Icon size={18}/><span className="admin-nav-text">{label}</span></Link>;})}</div>;
          })()}
          {dailySections.map((section, sectionIndex) => {
            const items = section.items;
            const visibleItems=items;
            if (!visibleItems.length) return null;
            const links = visibleItems.map(({ to, label, icon: Icon, end }) => {
              const itemLabel = !fitnessOffice && !isPrintingOffice ? segmentMenuLabels[segment.id]?.[to] || label : label;
              const isSettingsLink = to.startsWith('/admin/configuracoes');
              if(to === '/admin/modulos'||to.startsWith('/admin/beleza?')){
                const current=isAdminShortcutCurrent(to,location.pathname,location.search,location.hash);
                return <Link key={to} to={to} className={current?'active':''} aria-current={current?'page':undefined} title={itemLabel} aria-label={itemLabel} onClick={()=>setOpen(false)}><Icon size={18}/><span className="admin-nav-text">{itemLabel}</span></Link>;
              }
              return <NavLink key={to} to={to} end={end} className={fitnessOffice ? ()=>location.pathname===to?'active':'' : isSettingsLink ? () => location.pathname === '/admin/configuracoes' && (to.includes('#') ? location.hash === '#settings-pix' : location.hash !== '#settings-pix') ? 'active' : '' : undefined} title={itemLabel} aria-label={itemLabel} onClick={() => setOpen(false)}><Icon size={18} /><span className="admin-nav-text">{itemLabel}</span></NavLink>;
            });
            const active=visibleItems.some(item=>{const path=item.to.split(/[?#]/)[0];return path===location.pathname||(path!=='/admin'&&location.pathname.startsWith(path+'/'));});
            const essential=accessMode==='simplified' ? true : (fitnessOffice ? sectionIndex===0 : isPrintingOffice ? sectionIndex===0 : section.label==='Seu dia a dia');
            if(!essential) return <NavFolder key={`${membership?.storeId}:${membership?.role}:${section.label}`} scope={`${membership?.storeId||''}:${membership?.role||''}:${segment.id}`} label={section.label} active={active} collapsed={sidebarCollapsed}>{links}</NavFolder>;
            return <div className="admin-nav__group" key={section.label}><span className="admin-nav__label">{section.label}</span>{links}</div>;
          })}
        </nav>

        <div className="admin-sidebar__bottom">
          {installPrompt && <button onClick={() => void installAdminApp()}><Smartphone size={18} /><span className="admin-sidebar-text">Instalar app no celular</span></button>}
          {platformAdmin && <a href="/admin-master"><LayoutDashboard size={18} /><span className="admin-sidebar-text">Admin Master</span></a>}
          <button type="button" onClick={() => void logout()}><LogOut size={18} /><span className="admin-sidebar-text">Sair da conta</span></button>
        </div>
      </aside>

      <section className="admin-content">
        <header className="admin-topbar">
          <div className="admin-topbar__context">
            <span className="eyebrow">{segmentPresentation?segment.label:dataMode === 'demo' ? 'MODO DEMONSTRAÇÃO' : segment.label}</span>
            <div className="admin-topbar__meta">
              <strong>Plano {planUsage.plan.name}</strong>
              <span className={`admin-live-status ${storeOnline ? 'is-online' : 'is-offline'}`}><CircleCheckBig size={14} />{storeOnline ? 'Loja online' : 'Loja indisponível'}</span>
            </div>
          </div>

          <div className="admin-topbar__actions">
            <button
              type="button"
              className={`admin-access-mode-toggle ${accessMode === 'simplified' ? 'is-simplified' : 'is-detailed'}`}
              onClick={handleToggleAccessMode}
              aria-pressed={accessMode === 'detailed'}
              title={accessMode === 'simplified' ? 'Modo Simplificado ativo. Clique para exibir todas as telas.' : 'Modo Detalhado ativo. Clique para voltar ao Modo Simplificado.'}
              aria-label={accessMode === 'simplified' ? 'Modo Simplificado — alternar para Modo Detalhado' : 'Modo Detalhado — alternar para Modo Simplificado'}
            >
              {accessMode === 'simplified' ? <Layers3 size={15} aria-hidden="true" /> : <LayoutGrid size={15} aria-hidden="true" />}
              <span className="admin-access-mode-toggle__full">{accessMode === 'simplified' ? 'Modo Simplificado' : 'Modo Detalhado'}</span>
              <span className="admin-access-mode-toggle__short" aria-hidden="true">{accessMode === 'simplified' ? 'Modo: Simplificado' : 'Modo: Detalhado'}</span>
            </button>
            <AdminNotifications />
            {!isComplimentaryPlan && billingStatus.visible && (
              <button
                type="button"
                className={`admin-billing-status-v047 admin-billing-status-rc66 ${billingStatus.overdue ? 'is-overdue' : billingStatus.dueSoon ? 'is-warning' : 'is-current'}`}
                onClick={() => navigate('/admin/plano#vencimento')}
                title={`${billingStatus.label}. ${billingStatus.caption}. Abrir Meu plano.`}
                aria-label={`${billingStatus.label}. ${billingStatus.caption}. Abrir Meu plano.`}
              >
                {billingStatus.overdue ? <AlertTriangle size={18} /> : billingStatus.dueSoon ? <Clock3 size={18} /> : <CircleCheckBig size={18} />}
                <span><strong>{billingStatus.label}</strong><small>{billingStatus.caption}</small></span>
              </button>
            )}
            <div className="admin-topbar__store-actions">
              <AdminStoreShare />
              <a className="admin-topbar__store-link" href={storefrontHref} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden="true" /><span className="vw-header-action-label">Abrir vitrine</span></a>
            </div>
            <UserProfileMenu
              initials={(user?.email || 'AD').slice(0, 2).toUpperCase()}
              avatarUrl={settings.logoUrl}
              onChangeAvatar={handleProfileLogoUpload}
              avatarBusy={avatarBusy}
              title={settings.id === membership?.storeId ? settings.name : membership?.storeName || 'Administrador'}
              subtitle={user?.email}
              roleBadge={fitnessOffice ? 'Personal / Gestão' : segment.label}
              stores={memberships.map((item) => ({
                id: item.storeId,
                name: item.storeId === settings.id ? settings.name : item.storeName || item.storeId,
                active: item.storeId === membership?.storeId,
              }))}
              onSelectStore={(id) => selectStore(id)}
              items={([
                { id: 'storefront', label: 'Ver loja pública', icon: ExternalLink, href: storefrontHref, external: true },
                {
                  id: 'copy-link',
                  label: copiedStoreLink ? 'Link da loja copiado' : 'Copiar link da loja',
                  icon: Copy,
                  onSelect: () => {
                    const url = typeof window !== 'undefined' ? `${window.location.origin}${storefrontHref}` : storefrontHref;
                    void navigator.clipboard?.writeText(url).then(() => {
                      setCopiedStoreLink(true);
                      window.setTimeout(() => setCopiedStoreLink(false), 2500);
                    }).catch(() => {});
                  },
                },
                {
                  id: 'access-mode',
                  label: accessMode === 'simplified'
                    ? 'Trocar para Modo Detalhado (Todas as telas)'
                    : 'Trocar para Modo Simplificado (Principais telas)',
                  icon: accessMode === 'simplified' ? LayoutGrid : Layers3,
                  onSelect: handleToggleAccessMode,
                },
                { id: 'settings', label: 'Configurações da loja', icon: Settings, to: '/admin/configuracoes' },
                { id: 'plan', label: 'Meu plano / Assinatura', icon: CreditCard, to: '/admin/plano' },
                { id: 'pix', label: 'Recebimento e Pix', icon: WalletCards, to: '/admin/configuracoes#settings-pix' },
                { id: 'security', label: 'Segurança / 2º fator', icon: ShieldCheck, to: '/admin/configuracoes#settings-security' },
                ...(fitnessOffice
                  ? [
                      { id: 'partners', label: 'Parceria e combos', icon: Users, to: officePaths.partners },
                      { id: 'professional', label: 'Área Profissional', icon: Dumbbell, to: '/profissional' },
                    ]
                  : []),
                ...(platformAdmin ? [{ id: 'master', label: 'Admin Master', icon: LayoutDashboard, href: '/admin-master' }] : []),
              ] as ProfileMenuItem[])}
              logoutLabel="Sair"
              onLogout={() => void logout()}
            />
          </div>
        </header>
        {membership?.approvalStatus === 'pending' && <div className={`self-service-approval-banner ${membership.limitedAccess?'is-limited':'is-trial'}`}><ShieldCheck size={18}/><div><strong>{membership.limitedAccess?'Cadastro em preparação':'Cadastro em análise'}</strong><span>{membership.limitedAccess?'Você pode configurar cardápio, identidade, entregas e configurações. Pedidos, Analytics, Financeiro, cobrança e a vitrine ficam bloqueados até a aprovação do Admin Master.':'Seu Demo está disponível enquanto o Admin Master revisa o cadastro.'}</span></div></div>}
        <main id="admin-main" tabIndex={-1} className="admin-page">
          {location.pathname === '/admin' && !membership?.limitedAccess && !modeConfirmed && isMobileOrStandalone && (
            <section className="admin-mode-quick-prompt" role="region" aria-label="Escolha de visualização do painel">
              <div className="admin-mode-quick-prompt__header">
                <div>
                  <strong>Como prefere usar o painel agora?</strong>
                  <span>Você pode mudar a qualquer momento no topo ou no menu.</span>
                </div>
                <button
                  type="button"
                  className="admin-mode-quick-prompt__close"
                  aria-label="Fechar escolha de visualização"
                  onClick={() => {
                    confirmAdminAccessMode(modeScope);
                    setModeConfirmed(true);
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="admin-mode-quick-prompt__actions">
                <button
                  type="button"
                  className={accessMode === 'simplified' ? 'is-active' : ''}
                  aria-pressed={accessMode === 'simplified'}
                  onClick={() => handleSelectAccessMode('simplified')}
                >
                  <Layers3 size={17} aria-hidden="true" />
                  <span>
                    <strong>Modo Simplificado</strong>
                    <small>Principais telas da rotina</small>
                  </span>
                </button>
                <button
                  type="button"
                  className={accessMode === 'detailed' ? 'is-active' : ''}
                  aria-pressed={accessMode === 'detailed'}
                  onClick={() => handleSelectAccessMode('detailed')}
                >
                  <LayoutGrid size={17} aria-hidden="true" />
                  <span>
                    <strong>Modo Detalhado</strong>
                    <small>Todas as telas e recursos</small>
                  </span>
                </button>
              </div>
            </section>
          )}
          <div hidden={fitnessOffice}><PwaAccessCard role="admin" scope={`${user?.id||''}:${membership?.storeId||''}`} name={settings.name||'VendeWeb Admin'} notifications={settings.notificationsDesktopEnabled}/></div>{!businessLoading && (fitnessOffice || isPrintingOffice || ['food','confectionery','beauty'].includes(segment.id)) && settings.id===membership?.storeId && location.pathname==='/admin' && !membership?.limitedAccess && shortcuts.length>0 &&
          <RoutineLinks key={String(user?.id)+':'+membership?.storeId+':'+segment.id}
            scope={String(user?.id)+':'+membership?.storeId+':'+segment.id} items={shortcuts} />}
          <FitnessOfficeGate business={business} loading={businessLoading}><div className="vw-workspace-view" key={`${location.pathname}:${membership?.storeId || 'none'}`}><Outlet context={shortcutAccess} /></div></FitnessOfficeGate></main>
      </section>
      {isPrintingOffice&&<nav className="p3-mobile-dock" aria-label="Acesso rápido da oficina">{isRouteVisibleInAccessMode('/admin',accessMode,shortcutAccess)&&<Link to="/admin" aria-current={location.pathname==='/admin'?'page':undefined}><LayoutDashboard size={20}/><span>Oficina</span></Link>}{isRouteVisibleInAccessMode('/admin/impressao-3d/custos',accessMode,shortcutAccess)&&<Link to="/admin/impressao-3d/custos" aria-current={location.pathname.includes('/custos')?'page':undefined}><Calculator size={20}/><span>Calcular</span></Link>}{isRouteVisibleInAccessMode('/admin/impressao-3d/producao',accessMode,shortcutAccess)&&<Link to="/admin/impressao-3d/producao" aria-current={location.pathname.includes('/producao')?'page':undefined}><Printer size={20}/><span>Fila 3D</span></Link>}{isRouteVisibleInAccessMode('/admin/pedidos',accessMode,shortcutAccess)&&<Link to="/admin/pedidos" aria-current={location.pathname==='/admin/pedidos'?'page':undefined}><ShoppingBag size={20}/><span>Pedidos</span></Link>}<button onClick={()=>setOpen(true)} aria-label="Menu completo da oficina" aria-expanded={open}><Menu size={20}/><span>Menu</span></button></nav>}
      {showFitnessDock && <nav className="fitness-mobile-dock" aria-label="Atalhos Fitness">
        {isRouteVisibleInAccessMode('/admin',accessMode,shortcutAccess)&&<Link to="/admin" aria-current={location.pathname === '/admin' ? 'page' : undefined}><LayoutDashboard size={20} aria-hidden="true"/><span>Hoje</span></Link>}
        {moduleIsActive(business,'clients')&&isRouteVisibleInAccessMode(officePaths.people,accessMode,shortcutAccess)&&<Link to={officePaths.people} aria-current={location.pathname === officePaths.people ? 'page' : undefined}><Users size={20} aria-hidden="true"/><span>Alunos</span></Link>}
        {moduleIsActive(business,'training')&&isRouteVisibleInAccessMode(officePaths.training,accessMode,shortcutAccess)?<Link to={officePaths.training} aria-current={location.pathname === officePaths.training ? 'page' : undefined}><Dumbbell size={20} aria-hidden="true"/><span>Treinos</span></Link>:['owner','admin'].includes(membership?.role||'')&&shortcutAccess.finance&&isRouteVisibleInAccessMode(officePaths.finance,accessMode,shortcutAccess)&&<Link to={officePaths.finance} aria-current={location.pathname === officePaths.finance ? 'page' : undefined}><WalletCards size={20} aria-hidden="true"/><span>Financeiro</span></Link>}
        {moduleIsActive(business,'appointments')&&isRouteVisibleInAccessMode(officePaths.agenda,accessMode,shortcutAccess)&&<Link to={officePaths.agenda} aria-current={location.pathname === officePaths.agenda ? 'page' : undefined}><Clock3 size={20} aria-hidden="true"/><span>Agenda</span></Link>}
        <button type="button" onClick={()=>setOpen(true)} aria-label="Menu completo" aria-expanded={open} aria-controls="admin-sidebar"><Menu size={20} aria-hidden="true"/><span>Menu</span></button>
      </nav>}
      {!isPrintingOffice && !showFitnessDock && !membership?.limitedAccess && (
        <nav className="admin-mobile-dock" aria-label="Atalhos rápidos do negócio">
          {visibleAdminShortcuts(getSegmentPlaybook(segment.id).mobileDock, shortcutAccess)
            .filter((item) => isRouteVisibleInAccessMode(item.to, accessMode, shortcutAccess))
            .map((item) => {
            const Icon = dockIcons[item.iconKey];
            const isCurrent = isAdminShortcutCurrent(item.to, location.pathname, location.search, location.hash);
            return (
              <Link key={item.to + item.label} to={item.to} aria-current={isCurrent ? 'page' : undefined}>
                <Icon size={20} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button type="button" onClick={() => setOpen(true)} aria-label="Menu completo" aria-expanded={open} aria-controls="admin-sidebar">
            <Menu size={20} aria-hidden="true" />
            <span>Menu</span>
          </button>
        </nav>
      )}
      {location.pathname!=='/admin/ia' && (membership?.mustChangePassword ? <PlatformHelpButton/> : <AdminContextualHelp key={`${membership?.storeId}:${location.pathname}:${location.search}:${location.hash}`} segment={segment.id} fitnessOffice={fitnessOffice} printingOffice={isPrintingOffice} access={shortcutAccess}/>) }
    </div>
  );
}



function RoutineLinks({items,scope}:{items:{to:string;label:string}[];scope:string}){
  const key='vw:rotina:'+scope;
  const [pinned,setPinned]=useState<string[]>(()=>{
    try{
      const saved:unknown=JSON.parse(localStorage.getItem(key)||'[]');
      return Array.isArray(saved)?saved.filter(x=>typeof x==='string').slice(0,4):[];
    }catch{return [];}
  });
  const [temporary,setTemporary]=useState(false);
  const available=new Map(items.map(item=>[item.to,item.label]));
  const visible=pinned.filter(path=>available.has(path));
  function toggle(path:string){
    const next=visible.includes(path)?visible.filter(p=>p!==path):[...visible,path].slice(0,4);
    setPinned(next);
    try{localStorage.setItem(key,JSON.stringify(next));}catch{setTemporary(true);}
  }
  return <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8,marginBottom:10}}>
    {visible.map(path=><Link key={path} to={path} className="secondary-button">{available.get(path)}</Link>)}
    <SmoothCollapse
      variant="bare"
      title={`★ ${visible.length ? 'Editar atalhos' : 'Fixar atalhos na tela inicial'}`}
    >
      <p>Escolha até quatro tarefas para este dispositivo.</p>
      {temporary&&<p role="status">Preferências válidas só nesta tela.</p>}
      <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
        {Array.from(available,([path,label])=><button type="button" key={path} disabled={visible.length>=4&&!visible.includes(path)}
          aria-pressed={visible.includes(path)} className={visible.includes(path)?'primary-button':'secondary-button'} onClick={()=>toggle(path)}>{label}</button>)}
      </div>
    </SmoothCollapse>
  </div>;
}

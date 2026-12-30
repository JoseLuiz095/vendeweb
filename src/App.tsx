import { lazy as reactLazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';

const CHUNK_RELOAD_KEY = 'vendeweb_chunk_reload_at';
async function clearShellCachesSafe() {
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.filter((key) => /^(?:foodweb|vendeweb)-/.test(key)).map((key) => window.caches.delete(key)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.update().catch(() => undefined)));
    }
  } catch { /* segue com recarregamento normal */ }
}

function lazy<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return reactLazy(() =>
    factory().catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      const isStaleChunk = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(message);
      if (isStaleChunk && typeof window !== 'undefined') {
        try {
          const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
          if (!Number.isFinite(last) || Date.now() - last > 60_000) {
            window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
            await clearShellCachesSafe();
            window.location.reload();
            return new Promise<{ default: T }>((_resolve, reject) => {
              window.setTimeout(() => reject(error), 4000);
            });
          }
        } catch { /* sessionStorage indisponível */ }
      }
      throw error;
    }),
  );
}
const AdminLayout=lazy(()=>import('./layouts/AdminLayout'));
const MasterLayout=lazy(()=>import('./layouts/MasterLayout'));
const StoreLayout=lazy(()=>import('./layouts/StoreLayout'));
import { useAuth } from './contexts/AuthContext';
import { LoadingState } from './components/ui/AsyncState';
import { canonicalPlatformRedirect, hasOriginBoundAuthCallback, hasOriginBoundShoppingState, isOriginBoundShoppingPath } from './lib/brand';

const PrintingAdminRoute=lazy(()=>import('./printing/PrintingAdminRoute'));
const Analytics=lazy(()=>import('./pages/admin/Analytics'));
const Finance=lazy(()=>import('./pages/admin/Finance'));
const CategoriesAdmin=lazy(()=>import('./pages/admin/Categories'));
const Dashboard=lazy(()=>import('./pages/admin/Dashboard'));
const AdminLogin=lazy(()=>import('./pages/admin/Login'));
const ForgotPassword=lazy(()=>import('./pages/admin/ForgotPassword'));
const ResetPassword=lazy(()=>import('./pages/admin/ResetPassword'));
const FitnessAccess=lazy(()=>import('./pages/fitness/FitnessAccess'));
const FitnessStudentPortal=lazy(()=>import('./pages/fitness/FitnessStudentPortal'));
const FirstAccessPassword=lazy(()=>import('./pages/admin/FirstAccessPassword'));
const OrdersAdmin=lazy(()=>import('./pages/admin/Orders'));
const Onboarding=lazy(()=>import('./pages/admin/Onboarding'));
const ProductForm=lazy(()=>import('./pages/admin/ProductForm'));
const ProductsAdmin=lazy(()=>import('./pages/admin/Products'));
const InventoryWorkspace=lazy(()=>import('./pages/admin/InventoryWorkspace'));
const LegacyStockLocations=lazy(()=>import('./pages/admin/InventoryWorkspace').then(module=>({default:module.LegacyStockLocations})));
const SettingsAdmin=lazy(()=>import('./pages/admin/Settings'));
const CounterSales=lazy(()=>import('./pages/admin/CounterSales'));
const DeliveryZonesAdmin=lazy(()=>import('./pages/admin/DeliveryZones'));
const AdminPlan=lazy(()=>import('./pages/admin/Plan'));
const MasterLogin=lazy(()=>import('./pages/master/Login'));
const MasterMfa=lazy(()=>import('./pages/master/Mfa'));
const MasterDashboard=lazy(()=>import('./pages/master/Dashboard'));
const MasterStores=lazy(()=>import('./pages/master/Stores'));
const MasterSignupRequests=lazy(()=>import('./pages/master/SignupRequests'));
const MasterPlans=lazy(()=>import('./pages/master/Plans'));
const MasterPayments=lazy(()=>import('./pages/master/Payments'));
const MasterDiagnostics=lazy(()=>import('./pages/master/Diagnostics'));
const MasterOperationsCenter=lazy(()=>import('./pages/master/OperationsCenter'));
const MasterCommercialExpansion=lazy(()=>import('./pages/master/CommercialExpansion'));
const MasterAIHistory=lazy(()=>import('./pages/master/AIHistorySettings'));
const MasterStoreIndicators=lazy(()=>import('./pages/master/StoreIndicators'));
const DemoProvisioning=lazy(()=>import('./pages/master/DemoProvisioning'));
const Cart=lazy(()=>import('./pages/store/Cart'));
const Checkout=lazy(()=>import('./pages/store/Checkout'));
const Home=lazy(()=>import('./pages/store/Home'));
const SelfSignup=lazy(()=>import('./pages/store/SelfSignup'));
const SignupComplete=lazy(()=>import('./pages/store/SignupComplete'));
const ProductDetail=lazy(()=>import('./pages/store/ProductDetail'));
const OrderSuccess=lazy(()=>import('./pages/store/OrderSuccess'));
const CustomerConversation=lazy(()=>import('./pages/conversation/CustomerConversation'));
const NotFound=lazy(()=>import('./pages/NotFound'));
const ModulesPage=lazy(()=>import('./modules/ModulesPage'));
const EventsPage=lazy(()=>import('./modules/EventsPage'));
const BusinessModules=lazy(()=>import('./platform/BusinessModules'));
const BeautyAdmin=lazy(()=>import('./beauty/BeautyAdmin'));
const BeautyHomeRoute=lazy(()=>import('./beauty/BeautyHomeRoute'));
const BusinessOperations=lazy(()=>import('./platform/OperationsPage'));
const FitnessAdmin=lazy(()=>import('./platform/FitnessAdminPage'));
const ProfessionalPortal=lazy(()=>import('./platform/ProfessionalPortal'));
const StoreAI=lazy(()=>import('./pages/admin/StoreAI'));
const AutomationsAdmin=lazy(()=>import('./pages/admin/Automations'));
const SupportInbox=lazy(()=>import('./support/SupportInbox'));
const TablesAndWaiter=lazy(()=>import('./pages/admin/TablesAndWaiter'));
const CommercialSuite=lazy(()=>import('./pages/admin/CommercialSuite'));

function ProtectedAdmin() {
  const { user, membership, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="page-center"><LoadingState label="Validando acesso..."/></div>;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />;
  if (!membership) return <div className="access-denied"><h1>Acesso indisponível</h1><p>Este usuário não possui vínculo administrativo ativo ou a loja está temporariamente indisponível.</p><a href="/admin/login">Voltar ao login</a></div>;
  if (membership.mustChangePassword && location.pathname !== '/admin/primeiro-acesso') return <Navigate to="/admin/primeiro-acesso" replace />;
  const preparationRouteAllowed = location.pathname === '/admin'
    || location.pathname === '/admin/primeiros-passos'
    || location.pathname.startsWith('/admin/produtos')
    || ['/admin/estoque','/admin/categorias','/admin/entregas','/admin/configuracoes','/admin/negocio'].includes(location.pathname);
  if (membership.limitedAccess && !preparationRouteAllowed) return <Navigate to="/admin/primeiros-passos" replace />;
  return <AdminLayout />;
}

function ProtectedMaster() {
  const { user, platformAdmin, mfaLevel, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="page-center"><LoadingState label="Validando Admin Master..."/></div>;
  if (!user) return <Navigate to="/admin-master/login" replace state={{ from: location.pathname }} />;
  if (!platformAdmin) return <div className="access-denied"><h1>Acesso restrito</h1><p>Seu usuário não possui permissão de administrador da plataforma.</p><a href="/admin/login">Ir para o painel da loja</a></div>;
  if (location.pathname === '/admin-master/mfa') return <Outlet/>;
  if (mfaLevel !== 'aal2') return <Navigate to="/admin-master/mfa" replace state={{ from: location.pathname }} />;
  return <MasterLayout />;
}

const fallback=<div className="page-center"><LoadingState label="Carregando interface..."/></div>;

export function CanonicalPlatformBoundary({ children }: { children: ReactNode }){
  const location=useLocation();
  // Mantém toda a jornada iniciada na origem anterior. Nenhum carrinho, dado
  // pessoal ou token é transportado em query string para outra origem.
  const [preserveShoppingSession]=useState(()=>{
    if(typeof window==='undefined')return false;
    if(isOriginBoundShoppingPath(window.location.pathname))return true;
    try{return hasOriginBoundShoppingState(window.localStorage)||hasOriginBoundAuthCallback(window.location.href,window.localStorage)}catch{return true}
  });
  const target=typeof window==='undefined'?null:canonicalPlatformRedirect(window.location.href,preserveShoppingSession);

  useEffect(()=>{
    if(target)window.location.replace(target);
  },[target,location.pathname,location.search,location.hash]);

  return target?fallback:children;
}

export default function App() {
  return <Suspense fallback={fallback}><Routes>
    <Route path="/fitness/:storeId/treinos" element={<FitnessStudentPortal/>} />
    <Route path="/fitness/:storeId" element={import.meta.env.DEV?<FitnessAccess/>:<Navigate to="/" replace/>} />
    <Route path="/profissional" element={<ProfessionalPortal />} />
    <Route path="/modulos/eventos/:sellerId" element={<EventsPage />} />
    <Route path="/modulos/eventos/pedido/:eventOrderId" element={<EventsPage />} />
    <Route element={<StoreLayout />}>
      <Route path="/" element={<Home />} />
      <Route path="/produto/:slug" element={<ProductDetail />} />
      <Route path="/carrinho" element={<Cart />} />
      <Route path="/finalizar" element={<Checkout />} />
      <Route path="/:storeSlug" element={<Home />} />
      <Route path="/:storeSlug/produto/:slug" element={<ProductDetail />} />
      <Route path="/:storeSlug/carrinho" element={<Cart />} />
      <Route path="/:storeSlug/finalizar" element={<Checkout />} />
    </Route>
    <Route path="/conversa/pedido" element={<CustomerConversation />} />
    <Route path="/pedido/:orderId" element={<OrderSuccess />} />
    <Route path="/:storeSlug/pedido/:orderId" element={<OrderSuccess />} />

    <Route path="/cadastro" element={<SelfSignup />} />
    <Route path="/cadastro/confirmar" element={<SignupComplete />} />

    <Route path="/admin/login" element={<AdminLogin />} />
    <Route path="/admin/esqueci-senha" element={<ForgotPassword />} />
    <Route path="/admin/redefinir-senha" element={<ResetPassword />} />
    <Route element={<ProtectedAdmin />}>
      <Route path="/admin/primeiro-acesso" element={<FirstAccessPassword />} />
      <Route path="/admin" element={<BeautyHomeRoute><PrintingAdminRoute section="overview"><Dashboard /></PrintingAdminRoute></BeautyHomeRoute>} />
      <Route path="/admin/primeiros-passos" element={<Onboarding />} />
      <Route path="/admin/analytics" element={<Analytics />} />
      <Route path="/admin/financeiro" element={<PrintingAdminRoute section="finance"><Finance /></PrintingAdminRoute>} />
      <Route path="/admin/produtos" element={<PrintingAdminRoute section="catalog"><ProductsAdmin /></PrintingAdminRoute>} />
      <Route path="/admin/estoque" element={<PrintingAdminRoute section="materials"><InventoryWorkspace /></PrintingAdminRoute>} />
      <Route path="/admin/estoque-locais" element={<LegacyStockLocations />} />
      <Route path="/admin/produtos/novo" element={<ProductForm />} />
      <Route path="/admin/produtos/:id" element={<ProductForm />} />
      <Route path="/admin/categorias" element={<CategoriesAdmin />} />
      <Route path="/admin/pedidos" element={<PrintingAdminRoute section="orders"><OrdersAdmin /></PrintingAdminRoute>} />
      <Route path="/admin/entregas" element={<DeliveryZonesAdmin />} />
      <Route path="/admin/configuracoes" element={<SettingsAdmin />} />
      <Route path="/admin/vendas-presenciais" element={<CounterSales />} />
      <Route path="/admin/plano" element={<AdminPlan />} />
      <Route path="/admin/impressao-3d/orcamentos" element={<PrintingAdminRoute section="quotes"/>}/>
      <Route path="/admin/impressao-3d/producao" element={<PrintingAdminRoute section="production"/>}/>
      <Route path="/admin/impressao-3d/custos" element={<PrintingAdminRoute section="costs"/>}/>
      <Route path="/admin/impressao-3d/sociedade" element={<PrintingAdminRoute section="partnership"/>}/>
      <Route path="/admin/modulos" element={<ModulesPage />} />
      <Route path="/admin/negocio" element={<BusinessModules />} />
      <Route path="/admin/operacao" element={<BeautyHomeRoute legacyOperation><BusinessOperations /></BeautyHomeRoute>} />
      <Route path="/admin/beleza" element={<BeautyAdmin />} />
      <Route path="/admin/fitness" element={<FitnessAdmin />} />
      <Route path="/admin/fitness/:officeArea" element={<Navigate to="/admin" replace/>} />
      <Route path="/admin/ia" element={<StoreAI />} />
      <Route path="/admin/automacoes" element={<AutomationsAdmin />} />
      <Route path="/admin/atendimento" element={<SupportInbox />} />
      <Route path="/admin/mesas" element={<TablesAndWaiter />} />
      <Route path="/admin/gestao-comercial" element={<CommercialSuite />} />
    </Route>

    <Route path="/admin-master/login" element={<MasterLogin />} />
    <Route element={<ProtectedMaster />}>
      <Route path="/admin-master/mfa" element={<MasterMfa />} />
      <Route path="/admin-master" element={<MasterDashboard />} />
      <Route path="/admin-master/operacao" element={<MasterOperationsCenter />} />
      <Route path="/admin-master/lojas" element={<MasterStores />} />
      <Route path="/admin-master/indicadores" element={<MasterStoreIndicators />} />
      <Route path="/admin-master/solicitacoes" element={<MasterSignupRequests />} />
      <Route path="/admin-master/planos" element={<MasterPlans />} />
      <Route path="/admin-master/pagamentos" element={<MasterPayments />} />
      <Route path="/admin-master/demonstracao" element={<DemoProvisioning />} />
      <Route path="/admin-master/expansao" element={<MasterCommercialExpansion />} />
      <Route path="/admin-master/diagnostico" element={<MasterDiagnostics />} />
      <Route path="/admin-master/ia" element={<MasterAIHistory />} />
      <Route path="/admin-master/modulos" element={<ModulesPage master />} />
      <Route path="/admin-master/segmentos" element={<BusinessModules master />} />
    </Route>

    <Route path="/404" element={<NotFound/>}/>
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense>;
}



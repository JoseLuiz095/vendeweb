import { ArrowRight, Clock3, Store, ShoppingBag, House, Search } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
const StorefrontStyles = lazy(() => import('./StorefrontStyles'));
import { useCart } from '../contexts/CartContext';
import { useStore } from '../contexts/StoreContext';
import { currency } from '../utils/format';
import { storefrontPath } from '../utils/storefrontRoute';
import { isFoodWebMarketingRoot } from '../lib/config';
import { getStorefrontThemeStyle } from '../utils/storeVisualTheme';
import { StorePlatformFooter } from '../components/StorePlatformFooter';
import { getBusinessSegment, resolveBusinessTheme } from '../segments/businessSegments';
import { usePwaIdentity } from '../services/pwaIdentity';
import { PwaAccessCard } from '../components/PwaAccessCard';
import SupportLauncher from '../support/SupportLauncher';
import '../segments/segments.css';
import '../segments/storefront-motion.css';
import './store-purchase-focus.css';

export default function StoreLayout(){
  const location=useLocation();
  const marketingRoot=typeof window!=='undefined'&&isFoodWebMarketingRoot(location.pathname,window.location.hostname);
  const {settings,storeUnavailable,unavailableStoreName,storeBasePath}=useStore();
  const {totalItems,subtotal}=useCart();
  usePwaIdentity(settings.id && settings.slug ? {kind:'customer',slug:settings.slug,name:settings.name,iconUrl:settings.logoUrl,root:!storeBasePath}:null);
  useEffect(()=>{window.scrollTo({top:0,left:0,behavior:'auto'})},[location.pathname]);

  if(marketingRoot)return <main className="store-layout marketing-root-layout"><Outlet/></main>;

  const segment=getBusinessSegment(settings.visualTheme);
  const storefrontThemeStyle=getStorefrontThemeStyle(resolveBusinessTheme(settings.visualTheme));
  const useSegmentPresentation=segment.id!=='food'&&settings.visualTheme.preset!=='doce_lua';

  if(segment.id==='fitness' && /\/(carrinho|finalizar)(\/|$)/.test(location.pathname)){
    return <Navigate to={storefrontPath(storeBasePath)} replace/>;
  }

  if(storeUnavailable){
    return <main className="store-layout food-storefront-theme storefront-unavailable-page" style={storefrontThemeStyle}>
      <section className="storefront-unavailable-card">
        <div className="storefront-unavailable-icon"><Store size={30}/></div>
        <span className="eyebrow">CATÁLOGO TEMPORARIAMENTE INDISPONÍVEL</span>
        <h1>{unavailableStoreName||'Estabelecimento'}</h1>
        <p>Esta loja está passando por uma pausa temporária no catálogo online.</p>
        <div className="storefront-unavailable-note"><Clock3 size={18}/><span>Tente novamente mais tarde. Nenhum dado do estabelecimento ou dos pedidos anteriores foi removido.</span></div>
        <small>VendeWeb · pedidos online</small>
      </section>
    </main>;
  }

  const scrollBehavior = (): ScrollBehavior =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  const path=location.pathname;
  const eventBudget=path===storefrontPath(storeBasePath)&&new URLSearchParams(location.search).get('eventos')==='1'&&segment.id!=='rentals'&&segment.id!=='fitness';
  const hideDock=eventBudget||path.includes('/carrinho')||path.includes('/finalizar')||path.includes('/pedido/');
  const progressiveHome = path===storefrontPath(storeBasePath) && (segment.id==='food' || settings.visualTheme.preset==='doce_lua');
  const showNavigation=path===storefrontPath(storeBasePath) && segment.id!=='fitness'&&!eventBudget;
  const showDock=segment.id!=='fitness'&&totalItems>0&&!hideDock&&!showNavigation;

  return <main data-business-segment={segment.id} data-visual-preset={settings.visualTheme.preset} className={`store-layout food-storefront-theme storefront-motion ${useSegmentPresentation?'storefront-business-theme':''} ${showDock?'has-mobile-cart-dock':''} ${showNavigation?'has-store-bottom-navigation':''}`} style={storefrontThemeStyle}><Suspense fallback={null}><StorefrontStyles/></Suspense><div key={location.pathname} className="store-route-view"><Outlet/></div><SupportLauncher/>{settings.id&&path===storefrontPath(storeBasePath)&&!eventBudget&&<div className="container"><PwaAccessCard role="customer" scope={settings.id} name={settings.name}/></div>}<StorePlatformFooter compact={hideDock}/>{showDock&&<Link className="mobile-cart-dock" to={progressiveHome ? { pathname: path, search: location.search, hash: '#continuar-pedido' } : storefrontPath(storeBasePath,'/finalizar')} onClick={progressiveHome ? () => document.getElementById('continuar-pedido')?.scrollIntoView({behavior:scrollBehavior()}) : undefined} aria-label={`Continuar pedido com ${totalItems} item(ns)`}><span className="mobile-cart-dock__icon"><ShoppingBag size={19}/><b key={totalItems} className="vw-cart-quantity">{totalItems}</b></span><span className="mobile-cart-dock__copy"><small>Seu carrinho</small><strong>{currency.format(subtotal)}</strong></span><span className="mobile-cart-dock__action">Finalizar <ArrowRight size={17}/></span></Link>}{showNavigation&&<nav className="store-bottom-navigation" aria-label="Navegação da loja"><button type="button" onClick={()=>window.scrollTo({top:0,behavior:scrollBehavior()})}><House size={20}/><span>Início</span></button><button type="button" onClick={()=>document.getElementById('cardapio')?.scrollIntoView({behavior:scrollBehavior()})}><Search size={20}/><span>Catálogo</span></button><Link to={storefrontPath(storeBasePath,'/carrinho')}><span className="store-bottom-navigation__cart"><ShoppingBag size={20}/>{totalItems>0&&<b key={totalItems} className="vw-cart-quantity">{totalItems}</b>}</span><span>Carrinho</span></Link></nav>}</main>;
}


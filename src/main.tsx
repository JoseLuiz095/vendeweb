import { StrictMode, Suspense, lazy, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App, { CanonicalPlatformBoundary } from './App';
import { AuthProvider } from './contexts/AuthContext';
import { CartProvider } from './contexts/CartContext';
import { StoreProvider } from './contexts/StoreContext';
import { ToastProvider } from './contexts/ToastContext';
import InterfaceRecovery from './components/ui/InterfaceRecovery';
import { installGlobalInteractionTelemetry } from './services/interactionTelemetry';
import { startInstallCapture } from './services/pwaInstall';
import './styles.css';
import './styles/material-density.css';
import './styles/material-density-public.css';

const OrderPayment = lazy(() => import('./pages/store/OrderPayment'));
const isPaymentPage = /^\/pagamento\/pix\/?$/.test(window.location.pathname);
if (!isPaymentPage) installGlobalInteractionTelemetry();
startInstallCapture();

function recoverMissingStylesheets() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  let running = false;
  let fetchedFreshHtml = false;
  let timerId: number | undefined;

  const hasCoreStyles = () =>
    getComputedStyle(document.documentElement).getPropertyValue('--vw-core-styles-ready').trim() === '1';

  const hasRecoveredStyle = (pathname: string) =>
    Array.from(document.head.querySelectorAll<HTMLStyleElement>('style[data-vw-recovered]'))
      .some((el) => el.dataset.vwRecovered === pathname);

  const isHtmlContentType = (response: Response) =>
    Boolean(response.headers.get('content-type')?.toLowerCase().includes('text/html'));

  const injectCssFromUrl = async (href: string, bustCache: boolean): Promise<boolean> => {
    const resolved = new URL(href, window.location.origin);
    const pathname = resolved.pathname;
    if (hasRecoveredStyle(pathname)) return true;
    if (bustCache) resolved.searchParams.set('recover', String(Date.now()));
    const response = await fetch(resolved.href, { cache: 'reload', credentials: 'omit' });
    if (!response.ok || isHtmlContentType(response)) return false;
    const cssText = await response.text();
    if (!cssText.trim()) return false;
    const style = document.createElement('style');
    style.dataset.vwRecovered = pathname;
    style.textContent = cssText;
    document.head.appendChild(style);
    return true;
  };

  const recoverFromFreshHtml = async () => {
    if (fetchedFreshHtml || hasCoreStyles()) return;
    fetchedFreshHtml = true;
    try {
      const response = await fetch('/index.html', { cache: 'no-store', credentials: 'omit' });
      if (!response.ok || !isHtmlContentType(response)) {
        window.dispatchEvent(new Event('vite:preloadError'));
        return;
      }
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const freshHrefs = Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="/assets/build/"]'))
        .map((el) => el.getAttribute('href') || '')
        .filter(Boolean);
      let injectedAny = false;
      for (const href of freshHrefs) {
        try {
          if (await injectCssFromUrl(href, false)) injectedAny = true;
        } catch {
          /* tenta o próximo stylesheet listado */
        }
      }
      if (!injectedAny || !hasCoreStyles()) {
        window.dispatchEvent(new Event('vite:preloadError'));
      }
    } catch {
      window.dispatchEvent(new Event('vite:preloadError'));
    }
  };

  const isLinkBroken = (link: HTMLLinkElement) => {
    try {
      return !link.sheet || link.sheet.cssRules.length === 0;
    } catch {
      // SecurityError indica stylesheet cross-origin carregado.
      return false;
    }
  };

  const verify = async (force = false) => {
    if (running) return;
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="/assets/build/"]'));
    const brokenLinks = links.filter(isLinkBroken);
    if (hasCoreStyles() && brokenLinks.length === 0) return;
    if (!force && document.readyState !== 'complete') return;

    running = true;
    try {
      const targets = brokenLinks.length > 0 ? brokenLinks : links;
      let needsFreshHtml = targets.length === 0;
      for (const link of targets) {
        try {
          const ok = await injectCssFromUrl(link.href, true);
          if (!ok) needsFreshHtml = true;
        } catch {
          needsFreshHtml = true;
        }
      }
      if (needsFreshHtml || !hasCoreStyles()) {
        await recoverFromFreshHtml();
      }
    } finally {
      running = false;
    }
  };

  window.addEventListener('error', (event) => {
    const target = event.target;
    if (target instanceof HTMLLinkElement && target.rel === 'stylesheet' && target.href.includes('/assets/build/')) {
      void verify(true);
    }
  }, true);

  if (document.readyState === 'complete') {
    void verify(true);
  } else {
    window.addEventListener('load', () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      void verify(true);
    }, { once: true });
    timerId = window.setTimeout(() => void verify(true), 4500);
  }
}

if (import.meta.env.PROD) recoverMissingStylesheets();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js?v=20261230-pwa7', { scope: '/', updateViaCache: 'none' }).then((reg) => {
      void reg.update().catch(() => {});
    }).catch(() => {
      // O app continua funcionando normalmente mesmo sem o modo instalável.
    });
  });
}

const root = document.getElementById('root');
if (!root) throw new Error('Elemento #root não encontrado.');
root.classList.add('vw-material-density');

function OpeningReady({ children }: { children: ReactNode }) {
  useEffect(() => {
    const splash = document.getElementById('foodweb-splash-screen');
    if (!splash) return;
    splash.classList.add('is-ready');
    const timer = window.setTimeout(() => splash.remove(), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
    return () => window.clearTimeout(timer);
  }, []);
  return children;
}

createRoot(root).render(
  <StrictMode>
    <OpeningReady><BrowserRouter>
      <InterfaceRecovery>
        {isPaymentPage ? <Suspense fallback={<main role="status">Conferindo pagamento…</main>}><OrderPayment/></Suspense> : <CanonicalPlatformBoundary>
          <ToastProvider>
            <AuthProvider>
              <StoreProvider>
                <CartProvider>
                  <App />
                </CartProvider>
              </StoreProvider>
            </AuthProvider>
          </ToastProvider>
        </CanonicalPlatformBoundary>}
      </InterfaceRecovery>
    </BrowserRouter></OpeningReady>
  </StrictMode>,
);



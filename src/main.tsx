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
  let retried = false;
  let fetchedFreshHtml = false;
  let timerId: number | undefined;

  const hasRootTokens = () => Boolean(getComputedStyle(document.documentElement).getPropertyValue('--ink').trim());

  const recoverFromFreshHtml = async () => {
    if (fetchedFreshHtml || hasRootTokens()) return;
    fetchedFreshHtml = true;
    try {
      const response = await fetch('/index.html', { cache: 'no-store', credentials: 'omit' });
      if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('text/html')) {
        window.dispatchEvent(new Event('vite:preloadError'));
        return;
      }
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const freshHrefs = Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="/assets/build/"]'))
        .map((el) => el.getAttribute('href') || '')
        .filter(Boolean);
      const currentHrefs = new Set(
        Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="/assets/build/"]'))
          .map((el) => new URL(el.href, window.location.origin).pathname),
      );
      let injected = false;
      for (const href of freshHrefs) {
        const path = new URL(href, window.location.origin).pathname;
        if (currentHrefs.has(path)) continue;
        const freshLink = document.createElement('link');
        freshLink.rel = 'stylesheet';
        freshLink.href = href;
        freshLink.crossOrigin = 'anonymous';
        document.head.appendChild(freshLink);
        injected = true;
      }
      if (!injected) {
        window.dispatchEvent(new Event('vite:preloadError'));
      }
    } catch {
      window.dispatchEvent(new Event('vite:preloadError'));
    }
  };

  const verify = (force = false) => {
    if (hasRootTokens()) return;
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="/assets/build/"]'));
    if (!force && document.readyState !== 'complete') return;
    if (retried) {
      void recoverFromFreshHtml();
      return;
    }
    let replaced = false;
    for (const link of links) {
      try {
        if (link.sheet && link.sheet.cssRules.length > 0) continue;
      } catch {
        continue;
      }
      const retry = document.createElement('link');
      retry.rel = 'stylesheet';
      const nextUrl = new URL(link.href, window.location.origin);
      nextUrl.searchParams.set('recover', String(Date.now()));
      retry.href = nextUrl.href;
      if (link.crossOrigin) retry.crossOrigin = link.crossOrigin;
      retry.onerror = () => {
        void recoverFromFreshHtml();
      };
      link.replaceWith(retry);
      replaced = true;
    }
    if (replaced) {
      retried = true;
      window.setTimeout(() => {
        if (!hasRootTokens()) void recoverFromFreshHtml();
      }, 3000);
    }
  };

  window.addEventListener('error', (event) => {
    const target = event.target;
    if (target instanceof HTMLLinkElement && target.rel === 'stylesheet' && target.href.includes('/assets/build/')) {
      verify(true);
    }
  }, true);

  if (document.readyState === 'complete') {
    verify(true);
  } else {
    window.addEventListener('load', () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      verify(true);
    }, { once: true });
    timerId = window.setTimeout(() => verify(true), 4500);
  }
}

if (import.meta.env.PROD) recoverMissingStylesheets();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js?v=20261230-pwa6', { scope: '/', updateViaCache: 'none' }).then((reg) => {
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



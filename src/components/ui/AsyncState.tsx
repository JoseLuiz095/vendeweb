import { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShoppingBag } from 'lucide-react';

async function clearShellAndNavigate(targetPath?: string) {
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
  if (targetPath) window.location.assign(targetPath);
  else window.location.reload();
}

export function LoadingState({ label='Carregando...' }: { label?: string }) {
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setStalled(true), 10000);
    return () => window.clearTimeout(timer);
  }, []);

  const isAdmin = typeof window !== 'undefined' && /^\/admin(?:\/|-master(?:\/|$)|$)/.test(window.location.pathname);

  return (
    <div
      className="async-state"
      role="status"
      style={{
        minHeight: '220px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: '8px',
        padding: '32px 16px',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        color: '#4d5f54',
        background: '#ffffff',
      }}
    >
      <ShoppingBag aria-hidden="true" className="spin-soft" size={28} style={{ width: 28, height: 28, flexShrink: 0 }} />
      <strong style={{ color: '#18203d', fontSize: '1rem' }}>{label}</strong>
      {stalled && (
        <div style={{ display: 'grid', gap: '8px', marginTop: '8px', maxWidth: '320px' }}>
          <small style={{ color: '#53675b', lineHeight: 1.45 }}>
            Está demorando mais que o esperado. Confira sua conexão ou recarregue a interface.
          </small>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center' }}>
            <button
              type="button"
              className="secondary-button"
              style={{ minHeight: '44px', padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#18203d', fontWeight: 600, cursor: 'pointer' }}
              onClick={() => void clearShellAndNavigate()}
            >
              Recarregar interface
            </button>
            {isAdmin && (
              <button
                type="button"
                className="secondary-button"
                style={{ minHeight: '44px', padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#18203d', fontWeight: 600, cursor: 'pointer' }}
                onClick={() => void clearShellAndNavigate('/admin/login')}
              >
                Ir para o login
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
export function ErrorState({ message, onRetry }: { message:string; onRetry?:()=>void }) {
  return <div className="async-state async-state--error" role="alert"><AlertTriangle aria-hidden="true" size={28}/><strong>Não foi possível carregar</strong><p>{message}</p>{onRetry&&<button className="secondary-button" onClick={onRetry}><RefreshCw size={16}/>Tentar novamente</button>}</div>;
}
export function EmptyState({ title, text }: { title:string; text?:string }) {
  return <div className="async-state"><ShoppingBag size={28}/><strong>{title}</strong>{text&&<p>{text}</p>}</div>;
}

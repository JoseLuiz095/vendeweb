import { AlertTriangle, RefreshCw, ShoppingBag } from 'lucide-react';

export function LoadingState({ label='Carregando...' }: { label?: string }) {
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
    </div>
  );
}
export function ErrorState({ message, onRetry }: { message:string; onRetry?:()=>void }) {
  return <div className="async-state async-state--error" role="alert"><AlertTriangle aria-hidden="true" size={28}/><strong>Não foi possível carregar</strong><p>{message}</p>{onRetry&&<button className="secondary-button" onClick={onRetry}><RefreshCw size={16}/>Tentar novamente</button>}</div>;
}
export function EmptyState({ title, text }: { title:string; text?:string }) {
  return <div className="async-state"><ShoppingBag size={28}/><strong>{title}</strong>{text&&<p>{text}</p>}</div>;
}

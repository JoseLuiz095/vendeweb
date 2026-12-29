import './interface-recovery.css';
import { Component, type ReactNode } from 'react';
import { recordPlatformEvent } from '../../services/interactionTelemetry';
import { getDiagnosticStore } from '../../lib/requestDiagnostics';

// A deploy may remove a lazy chunk still referenced by an open tab. Keep drafts
// mounted when possible and let the user choose when to reload.
export default class InterfaceRecovery extends Component<{children: ReactNode}, {fatal: boolean; loadFailed: boolean}> {
  state = {fatal: false, loadFailed: false};
  static getDerivedStateFromError() { return {fatal: true}; }
  private reported = false;
  private report = () => {
    if (this.reported) return;
    this.reported = true;
    const admin = /^\/admin(?:\/|-master(?:\/|$)|$)/.test(window.location.pathname);
    void recordPlatformEvent({action: admin ? 'admin_interface_load_failed' : 'store_interface_load_failed', result: 'error', storeId: getDiagnosticStore(),
      errorCode: 'INTERFACE_LOAD_ERROR', errorMessage: 'Falha ao carregar ou exibir a interface; confira a versão e a conexão.'});
  };
  private onPreloadError = () => { this.report(); this.setState({loadFailed: true}); };
  componentDidMount() { window.addEventListener('vite:preloadError', this.onPreloadError); }
  componentWillUnmount() { window.removeEventListener('vite:preloadError', this.onPreloadError); }
  componentDidCatch() { this.report(); }
  private clearStaleShellAndGo = async (targetPath?: string) => {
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
  };
  render() {
    const {fatal, loadFailed} = this.state;
    const isAdmin = typeof window !== 'undefined' && /^\/admin(?:\/|-master(?:\/|$)|$)/.test(window.location.pathname);
    return <>
      {(fatal || loadFailed) && <section
        className="admin-card interface-recovery"
        role="alert"
        aria-label="Recuperar interface"
        style={{
          position: 'fixed',
          inset: 'auto 12px 90px',
          zIndex: 12000,
          maxWidth: '520px',
          marginInline: 'auto',
          padding: '20px',
          borderRadius: '14px',
          border: '1px solid #d5dbe6',
          background: '#ffffff',
          color: '#18203d',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          boxShadow: '0 8px 40px #18203d40',
        }}
      >
        <h2 style={{ fontSize: '1.1rem', marginTop: 0 }}>Não foi possível carregar parte da tela</h2>
        <p>Confira sua conexão. A página também pode estar usando arquivos de uma versão anterior.</p>
        <p>Recarregar pode descartar alterações ainda não salvas. Copie o que conseguir antes de continuar.</p>
        <div style={{display:'flex',flexWrap:'wrap',gap:'8px',marginTop:'12px'}}>
          <button type="button" className="secondary-button" style={{minHeight:'44px',padding:'8px 14px',cursor:'pointer'}} onClick={() => {
            if (!fatal && !window.confirm('Recarregar a página? Alterações ainda não salvas podem ser perdidas.')) return;
            void this.clearStaleShellAndGo();
          }}>Recarregar interface</button>
          {fatal && isAdmin && <button type="button" className="secondary-button" style={{minHeight:'44px',padding:'8px 14px',cursor:'pointer'}} onClick={() => void this.clearStaleShellAndGo('/admin/login')}>Ir para o login</button>}
          {!fatal && <button type="button" className="secondary-button" style={{minHeight:'44px',padding:'8px 14px',cursor:'pointer'}} onClick={() => this.setState({loadFailed: false})}>Continuar nesta tela</button>}
        </div>
      </section>}
      {!fatal && this.props.children}
    </>;
  }
}

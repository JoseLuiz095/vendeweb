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
  render() {
    const {fatal, loadFailed} = this.state;
    return <>
      {(fatal || loadFailed) && <section
        className="admin-card interface-recovery"
        role="alert"
        aria-label="Recuperar interface"
        style={{
          position: 'fixed',
          inset: 'auto 12px 90px',
          zIndex: 12000,
          maxWidth: '560px',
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
        <button type="button" className="secondary-button" onClick={() => {
          if (window.confirm('Recarregar a página? Alterações ainda não salvas podem ser perdidas.')) window.location.reload();
        }}>Recarregar interface</button>
        {!fatal && <button type="button" className="secondary-button" onClick={() => this.setState({loadFailed: false})}>Continuar nesta tela</button>}
      </section>}
      {!fatal && this.props.children}
    </>;
  }
}

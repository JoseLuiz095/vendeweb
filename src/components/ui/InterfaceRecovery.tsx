import './interface-recovery.css';
import { Component, type ReactNode } from 'react';
import { recordPlatformEvent } from '../../services/interactionTelemetry';
import { getDiagnosticStore } from '../../lib/requestDiagnostics';
import { recoverPage, recoveryLogin } from '../../lib/interfaceRecovery';

export default class InterfaceRecovery extends Component<{children: ReactNode}> {
  state = {fatal: false, loadFailed: false, offline: false, refreshing: false};
  static getDerivedStateFromError() { return {fatal: true}; }
  private reported = false;
  private report(source: 'preload' | 'render') {
    if (this.reported) return;
    this.reported = true;
    const admin = recoveryLogin(window.location.pathname);
    const errorCode = !navigator.onLine ? 'INTERFACE_OFFLINE'
      : source === 'preload' ? 'INTERFACE_LOAD_ERROR' : 'INTERFACE_RENDER_ERROR';
    void recordPlatformEvent({
      action: admin ? 'admin_interface_load_failed' : 'store_interface_load_failed',
      result: 'error', storeId: getDiagnosticStore(), errorCode,
      errorMessage: errorCode === 'INTERFACE_OFFLINE' ? 'Navegador sem conexão.'
        : source === 'preload' ? 'Falha ao carregar arquivos da interface.' : 'Falha ao exibir a tela.',
    });
  }
  private connection = () => this.setState({offline: !navigator.onLine});
  private onPreloadError = () => {
    this.report('preload');
    this.setState({loadFailed: true, offline: !navigator.onLine});
  };
  componentDidMount() {
    window.addEventListener('vite:preloadError', this.onPreloadError);
    window.addEventListener('online', this.connection);
    window.addEventListener('offline', this.connection);
    this.connection();
  }
  componentWillUnmount() {
    window.removeEventListener('vite:preloadError', this.onPreloadError);
    window.removeEventListener('online', this.connection);
    window.removeEventListener('offline', this.connection);
  }
  componentDidCatch() { this.report('render'); }
  private reload = async (login = false) => {
    if (this.state.refreshing || !navigator.onLine) return;
    if (!this.state.fatal && !window.confirm('Recarregar a página? Alterações ainda não salvas podem ser perdidas.')) return;
    this.setState({refreshing:true});
    try { await recoverPage(login); }
    finally { this.setState({refreshing:false}); }
  };
  render() {
    const {fatal, loadFailed, offline, refreshing} = this.state;
    const login = typeof window !== 'undefined' && recoveryLogin(window.location.pathname);
    return <>
      {(fatal || loadFailed) && <section
        className="admin-card interface-recovery" role="alert" aria-label="Recuperar interface"
        style={{position:'fixed', inset:'auto 12px 90px', zIndex:12000, maxWidth:480,
          boxSizing:'border-box', maxHeight:'70vh', overflow:'auto', marginInline:'auto',
          padding:18, borderRadius:16, background:'#fff', color:'#18203d', fontFamily:'system-ui, sans-serif'}}
      >
        <h2>{offline ? 'Sem conexão' : 'Não foi possível carregar parte da tela'}</h2>
        <p>{offline ? 'Aguarde a conexão voltar para recarregar. ' : ''}
          {fatal ? 'Recarregue para abrir a tela novamente.' : 'Você pode continuar aqui. Recarregar pode apagar alterações não salvas.'}
        </p>
        <div className="interface-recovery__actions">
          {!fatal && <button type="button" className="primary-button" disabled={refreshing} onClick={() => {
            this.reported = false;
            this.setState({loadFailed:false});
          }}>Continuar nesta tela</button>}
          <button type="button" className={fatal ? 'primary-button' : 'secondary-button'}
            disabled={offline || refreshing} onClick={() => void this.reload()}>
            {refreshing ? 'Recarregando…' : 'Recarregar interface'}
          </button>
          {fatal && login && <button type="button" className="secondary-button" disabled={offline || refreshing}
            onClick={() => void this.reload(true)}>Ir para o login</button>}
        </div>
      </section>}
      {!fatal && this.props.children}
    </>;
  }
}

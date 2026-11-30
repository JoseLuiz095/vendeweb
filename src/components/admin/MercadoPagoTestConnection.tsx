import { useEffect, useRef, useState } from 'react';
import { completeMercadoPagoTest, completeMercadoPagoDiagnostic, startMercadoPagoDiagnostic, disconnectMercadoPagoTest, mercadoPagoTestStatus, startMercadoPagoTest, type MercadoPagoCallback } from '../../services/mercadoPagoTestApi';
import { MercadoPagoIsolatedPixPilot } from './MercadoPagoIsolatedPixPilot';
import { MercadoPagoIsolatedCardPilot } from './MercadoPagoIsolatedCardPilot';

export function MercadoPagoTestConnection({ storeId, canManage, callback }: { storeId: string; canManage: boolean; callback: MercadoPagoCallback | null }) {
  const [status, setStatus] = useState<'loading' | 'connected' | 'disconnected' | 'unavailable'>('loading');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const scope = useRef(storeId);
  scope.current = storeId;
  const completion = useRef<{ storeId: string; promise: Promise<string> } | null>(null);
  useEffect(() => { scope.current = storeId; return () => { scope.current = ''; }; }, [storeId]);

  useEffect(() => {
    let active = true;
    setStatus('loading'); setMessage('');
    if (!canManage || !storeId) { setStatus('unavailable'); return () => { active = false; }; }
    void (async () => {
      try {
        if (callback) {
          if ('error' in callback) throw new Error('Autorização não concluída. Inicie a conexão novamente.');
          if (!completion.current) completion.current = { storeId, promise: /^D_[A-Za-z0-9_-]{43}$/.test(callback.state) ? completeMercadoPagoDiagnostic(storeId, callback) : completeMercadoPagoTest(storeId, callback).then(()=> 'Conta de teste conectada. Isso ainda não habilita pagamentos reais.') };
          if (completion.current.storeId !== storeId) throw new Error('A loja selecionada mudou.');
          const message = await completion.current.promise;
          if (active) setMessage(message);
        }
        const result = await mercadoPagoTestStatus(storeId);
        if (active) setStatus(result.connected ? 'connected' : 'disconnected');
      } catch {
        const diagnosticCallback = callback && !('error' in callback) && /^D_[A-Za-z0-9_-]{43}$/.test(callback.state);
        if (diagnosticCallback) {
          try { const result = await mercadoPagoTestStatus(storeId); if (active) setStatus(result.connected ? 'connected' : 'disconnected'); }
          catch { if (active) setStatus('unavailable'); }
          if (active) setMessage('Resultado da comparação não confirmado. A consulta não envia pagamentos; tente verificar novamente.');
        } else if (active) { setStatus('unavailable'); setMessage('Não foi possível confirmar a conexão de teste. Tente novamente.'); }
      }
    })();
    return () => { active = false; };
  }, [storeId, canManage, callback]);

  const act = async (action: 'connect' | 'disconnect' | 'retry' | 'diagnostic') => {
    if (busy) return;
    if (action === 'disconnect' && !window.confirm('Desconectar esta conta de teste?')) return;
    const requestedStore = storeId;
    setBusy(true); setMessage('');
    try {
      if (action === 'connect' || action === 'diagnostic') {
        const url = action === 'diagnostic' ? await startMercadoPagoDiagnostic(requestedStore) : await startMercadoPagoTest(requestedStore);
        if (scope.current === requestedStore) window.location.assign(url);
        return;
      }
      if (action === 'disconnect') await disconnectMercadoPagoTest(requestedStore);
      const result = await mercadoPagoTestStatus(requestedStore);
      if (scope.current === requestedStore) { setStatus(result.connected ? 'connected' : 'disconnected'); if (action === 'disconnect') setMessage('Conta de teste desconectada.'); }
    } catch { if (scope.current === requestedStore) { setStatus('unavailable'); setMessage('Conexão de teste indisponível. Tente novamente.'); } }
    finally { if (scope.current === requestedStore) setBusy(false); }
  };

  return <div className="admin-info-box" style={{ display: 'grid', gap: 8, marginTop: 14 }}>
    <strong>Mercado Pago · ambiente de teste</strong>
    <span>Conecte uma conta de teste da própria loja. Esta etapa não cria cobranças nem ativa pagamentos reais.</span>
    {!canManage ? <small>Somente proprietário ou administrador pode gerenciar a conexão.</small> : <>
      <span role="status">{status === 'loading' ? 'Consultando conexão…' : status === 'connected' ? 'Conta de teste conectada' : status === 'disconnected' ? 'Conta de teste não conectada' : 'Não foi possível verificar a conexão'}</span>
      {message && <small role="status">{message}</small>}
      {status !== 'loading' && <div>{status === 'connected' ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void act('disconnect')}>Desconectar conta de teste</button> : status === 'disconnected' ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void act('connect')}>Conectar conta de teste</button> : <button type="button" className="secondary-button" disabled={busy} onClick={() => void act('retry')}>Tentar novamente</button>}</div>}
      {status === 'connected' && import.meta.env.VITE_MERCADO_PAGO_OAUTH_DIAGNOSTIC_UI === 'true' && <><small>Consulta de credenciais da conta de teste 3835760583. Não cria cobranças e preserva o vínculo salvo desta loja.</small><button type="button" className="secondary-button" disabled={busy} onClick={() => void act('diagnostic')}>Verificar credenciais da mesma conta de teste</button></>}
      {status === 'connected' && <MercadoPagoIsolatedPixPilot key={`pix-${storeId}`} storeId={storeId}/>}
      {status === 'connected' && <MercadoPagoIsolatedCardPilot key={`card-${storeId}`} storeId={storeId}/>}
    </>}
  </div>;
}

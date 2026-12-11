import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCounterSalesMode } from '../../hooks/useCounterSalesMode';
import { counterSalesApi } from '../../services/counterSalesApi';

export default function CounterSalesSettings({ storeId, demo }: { storeId: string; demo: boolean }) {
  const { enabled, loading, error, reload } = useCounterSalesMode(demo ? '' : storeId);
  const [busy, setBusy] = useState(false);
  const [savingTarget, setSavingTarget] = useState<boolean | null>(null);
  const [feedback, setFeedback] = useState('');
  const request = useRef<{ target: boolean; id: string } | null>(null);
  const change = async (target: boolean) => {
    if (busy) return;
    setBusy(true); setSavingTarget(target); setFeedback('');
    if (!request.current || request.current.target !== target) request.current = { target, id: crypto.randomUUID() };
    try {
      await counterSalesApi.command(storeId, 'configure', { enabled: target }, request.current.id);
      request.current = null;
      await reload(); setFeedback(target ? 'Venda presencial ativada. Acesse pelo menu Vendas presenciais.' : 'Venda presencial desativada. O histórico foi preservado.');
    } catch (cause) { setFeedback(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); setSavingTarget(null); }
  };
  return <section className="admin-card" id="settings-counter" aria-labelledby="counter-settings-title">
    <h2 id="counter-settings-title">Venda presencial sem pedido</h2>
    <p>Para eventos, empresas e pontos onde o cliente pega o produto e paga direto por Pix ou dinheiro. Disponível para qualquer ramo que venda produtos físicos.</p>
    <p><strong>Como funciona:</strong> separe os produtos, conte as sobras e confira o dinheiro e o extrato Pix. O sistema mostra se os valores batem.</p>
    {demo ? <p>Entre na sua loja para ativar e registrar vendas presenciais.</p> : loading ? <p role="status">Consultando preferência…</p> : error ? <div role="alert"><p>Não foi possível consultar a venda presencial. {error}</p><button type="button" className="secondary-button" onClick={() => void reload()}>Tentar novamente</button></div> : <>
      <label className="switch-row"><span><strong>Ativar venda presencial sem pedido</strong><small>Salvo ao alterar. Não exige pedido ou cadastro do cliente. A conferência dos recebimentos é feita por você.</small></span><input type="checkbox" checked={savingTarget ?? enabled} disabled={busy || !storeId} onChange={e => void change(e.target.checked)} /></label>
      {enabled && <Link className="primary-button" to="/admin/vendas-presenciais?modo=periodos">Abrir vendas presenciais</Link>}
    </>}
    {feedback && <p role="status">{feedback}</p>}
  </section>;
}

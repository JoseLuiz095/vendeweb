import { useEffect, useState, type SyntheticEvent } from 'react';
import { infinitePayApi } from './infinitePayApi';

type Options = {
  handle: string;
  enabled: boolean;
  pix: boolean;
  seller_installments: number;
  pix_discount: number;
  expiry_minutes: number;
  ask_delivery_address: boolean;
};
type Review = { order_id: string; gross_cents: number; food_orders: { order_number: number } | null };
type Connection = { available: boolean; connected?: boolean; settings?: Options; reviews?: Review[] };

export function InfinitePaySettings({ storeId }: { storeId: string }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [options, setOptions] = useState<Options>();
  const [connected, setConnected] = useState(false);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    void infinitePayApi<Connection>({ action: 'settings', storeId }).then(result => {
      if (!active || !result.available) return;
      setOptions(result.settings);
      setReviews(result.reviews || []);
      setConnected(Boolean(result.connected));
    }).catch(() => { if (active) setError('Não foi possível carregar a conexão InfinitePay.'); });
    return () => { active = false; };
  }, [storeId, revision]);

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!options || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await infinitePayApi<Connection>({ action: 'save', storeId, ...options, key: key.trim() });
      if (!result.connected || !result.settings) throw new Error('Integração indisponível para esta loja.');
      setOptions(result.settings);
      setKey('');
      setConnected(true);
      setNotice('Configuração salva.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  if (!options) return null;
  return <div className="admin-info-box">
    <div>
      <h3>Pagamento online · InfinitePay</h3>
      <p>{connected ? 'Conta conectada.' : 'Ative o Checkout Integrado na InfinitePay e copie a chave para conectar esta loja.'}</p>
      {!connected && <a href="https://ajuda.infinitepay.io/pt-BR/articles/10766888-como-usar-o-checkout-integrado-da-infinitepay" target="_blank" rel="noreferrer">Como gerar a chave</a>}
      <fieldset disabled={saving}>
        <label>InfiniteTag<input value={options.handle} maxLength={81} onChange={event => setOptions({ ...options, handle: event.target.value })} placeholder="$sualoja" /></label>
        <label>{connected ? 'Nova chave de integração (opcional)' : 'Chave de integração'}<input autoComplete="off" type="password" value={key} onChange={event => setKey(event.target.value)} /></label>
        <label className="switch-row"><span><strong>Ativar pagamento online</strong><small>Os novos pedidos pela opção Pix passam pelo checkout da InfinitePay.</small></span><input type="checkbox" checked={options.enabled} onChange={event => setOptions({ ...options, enabled: event.target.checked })} /></label>
        <label className="switch-row"><span>Aceitar Pix junto com cartão</span><input type="checkbox" checked={options.pix} onChange={event => setOptions({ ...options, pix: event.target.checked })} /></label>
        <label>Quem paga as taxas do cartão<select value={options.seller_installments} onChange={event => setOptions({ ...options, seller_installments: Number(event.target.value) })}>
          <option value={0}>Cliente paga</option>
          {Array.from({ length: 11 }, (_, index) => index + 1).map(count => <option key={count} value={count}>Loja paga até {count}x</option>)}
          <option value={12}>Loja paga em todas as parcelas</option>
        </select></label>
        <details><summary>Mais opções</summary>
          <label>Desconto no Pix (%)<input type="number" min={0} max={99} value={options.pix_discount} onChange={event => setOptions({ ...options, pix_discount: Number(event.target.value) })} /></label>
          <label className="switch-row"><span>Solicitar endereço para entrega na InfinitePay</span><input type="checkbox" checked={options.ask_delivery_address} onChange={event => setOptions({ ...options, ask_delivery_address: event.target.checked })} /></label>
          <label>Validade da cobrança (minutos)<input type="number" min={10} max={1440} value={options.expiry_minutes} onChange={event => setOptions({ ...options, expiry_minutes: Number(event.target.value) })} /></label>
        </details>
        <button type="button" className="secondary-button" onClick={event => void save(event)}>{saving ? 'Salvando…' : 'Salvar InfinitePay'}</button>
      </fieldset>
      {connected && <details>
        <summary>Pagamentos para conferência ({reviews.length})</summary>
        {reviews.length ? <ul>{reviews.map(review => <li key={review.order_id}>
          Pedido #{review.food_orders?.order_number ?? review.order_id} · {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(review.gross_cents / 100)}
        </li>)}</ul> : <p>Nenhum pagamento para conferência.</p>}
        <button type="button" onClick={() => retry(value => value + 1)}>Atualizar conferência</button>
      </details>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
  </div>;
}

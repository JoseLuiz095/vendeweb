import { useEffect, useState } from 'react';
import { currency } from '../../utils/format';
import { formatOrderNumber } from '../../utils/orderConfirmation';
import { infinitePayApi } from './infinitePayApi';

type Payment = { status: 'ready' | 'creating' | 'pending' | 'paid' | 'review' | 'cancelled' | 'expired'; url?: string };

export function InfinitePayCheckout({ token, orderNumber, storeName, total }: { token: string; orderNumber: number; storeName: string; total: number }) {
  const [payment, setPayment] = useState<Payment>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const parameters = new URLSearchParams(window.location.search);
    const transaction = parameters.get('transaction_nsu');
    const slug = parameters.get('slug');
    const refresh = () => {
      if (document.hidden) return;
      void infinitePayApi<Payment>({ action: 'status', token, transaction, slug }).then(value => {
        if (!active) return;
        setPayment(value);
        if (value.status === 'paid' || value.status === 'review' || value.status === 'cancelled') window.clearInterval(interval);
      }).catch(() => { /* The customer can still retry payment or wait for the next status check. */ });
    };
    const interval = window.setInterval(refresh, 8000);
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [token]);
  const pay = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await infinitePayApi<Payment>({ action: 'start', token, returnUrl: window.location.origin + window.location.pathname });
      setPayment(result);
      if (result.url && new URL(result.url).origin === 'https://checkout.infinitepay.io') window.location.assign(result.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível abrir o pagamento.');
    } finally {
      setBusy(false);
    }
  };
  const status = payment?.status;
  const canPay = !status || status === 'ready' || status === 'pending';
  return <main className="order-success-page"><section className="order-success-card">
    <h1>Pagamento do pedido #{formatOrderNumber(orderNumber)}</h1>
    <p>{storeName}</p><p>Total do pedido {currency.format(total)}</p>
    <p role="status">{status === 'paid' ? 'Pagamento confirmado.' :
      status === 'review' ? 'Pagamento em conferência. Fale com a loja.' :
      status === 'cancelled' ? 'Pedido cancelado.' :
      status === 'expired' ? 'Link expirado. Fale com a loja.' :
      status === 'creating' ? 'Preparando o pagamento…' : 'Aguardando pagamento.'}</p>
    {error && <p role="alert">{error}</p>}
    {canPay && <button type="button" className="primary-button" disabled={busy} onClick={() => void pay()}>{busy ? 'Abrindo…' : 'Pagar online'}</button>}
  </section></main>;
}

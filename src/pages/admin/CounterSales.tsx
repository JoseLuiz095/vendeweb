import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useStore } from '../../contexts/StoreContext';
import CounterQuickCharge from '../../components/admin/CounterQuickCharge';
import CounterSalesWorkspace from '../../components/admin/CounterSalesWorkspace';
import CashRegisterTab from '../../components/admin/CashRegisterTab';
import ExchangeVoucherTab from '../../components/admin/ExchangeVoucherTab';

export default function CounterSales() {
  const { settings, products, reloadAdmin, dataMode, loading } = useStore();
  const { membership } = useAuth();
  const [params, setParams] = useSearchParams();
  const modo = params.get('modo');
  const tab = modo === 'periodos' ? 'periods' : modo === 'caixa' ? 'cash' : modo === 'trocas' ? 'exchange' : 'pdv';
  const setTab = (next: 'pdv' | 'periods' | 'cash' | 'exchange') => {
    const updated = new URLSearchParams(params);
    if (next === 'periods') updated.set('modo', 'periodos');
    else if (next === 'cash') updated.set('modo', 'caixa');
    else if (next === 'exchange') updated.set('modo', 'trocas');
    else updated.delete('modo');
    setParams(updated);
  };

  if (dataMode === 'demo') return <section className="admin-card"><h1>Vendas presenciais</h1><p>Entre na sua loja para separar produtos e conferir recebimentos.</p></section>;
  if (loading || !membership || settings.id !== membership.storeId) return <p role="status">Carregando a loja selecionada…</p>;
  if (!['owner', 'admin', 'manager'].includes(membership.role)) return <p role="alert">Solicite acesso ao administrador da loja para conferir vendas presenciais.</p>;

  return (
    <div className="admin-page-content">
      <div className="ops-toolbar" role="tablist" aria-label="Modos de venda presencial">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'pdv'}
          className={tab === 'pdv' ? 'primary-button' : 'secondary-button'}
          onClick={() => setTab('pdv')}
        >
          Cobrar no balcão (PDV Express)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'periods'}
          className={tab === 'periods' ? 'primary-button' : 'secondary-button'}
          onClick={() => setTab('periods')}
        >
          Pontos sem atendente (Períodos)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cash'}
          className={tab === 'cash' ? 'primary-button' : 'secondary-button'}
          onClick={() => setTab('cash')}
        >
          Caixa do dia (Gaveta)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'exchange'}
          className={tab === 'exchange' ? 'primary-button' : 'secondary-button'}
          onClick={() => setTab('exchange')}
        >
          Trocas e Vale-troca
        </button>
      </div>

      {tab === 'pdv' ? (
        <CounterQuickCharge key={`pdv:${membership.storeId}`} />
      ) : tab === 'cash' ? (
        <CashRegisterTab key={`cash:${membership.storeId}`} />
      ) : tab === 'exchange' ? (
        <ExchangeVoucherTab key={`exchange:${membership.storeId}`} />
      ) : (
        <CounterSalesWorkspace
          key={membership.storeId}
          settings={settings}
          products={products}
          onStockChanged={() => reloadAdmin({ silent: true, force: true })}
        />
      )}
    </div>
  );
}

import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useStore } from '../../contexts/StoreContext';
import CounterQuickCharge from '../../components/admin/CounterQuickCharge';
import CounterSalesWorkspace from '../../components/admin/CounterSalesWorkspace';

export default function CounterSales() {
  const { settings, products, reloadAdmin, dataMode, loading } = useStore();
  const { membership } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('modo') === 'periodos' ? 'periods' : 'pdv';
  const setTab = (next: 'pdv' | 'periods') => {
    const updated = new URLSearchParams(params);
    if (next === 'periods') updated.set('modo', 'periodos');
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
      </div>

      {tab === 'pdv' ? (
        <CounterQuickCharge key={`pdv:${membership.storeId}`} />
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

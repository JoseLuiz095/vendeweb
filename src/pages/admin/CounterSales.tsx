import { useAuth } from '../../contexts/AuthContext';
import { useStore } from '../../contexts/StoreContext';
import CounterSalesWorkspace from '../../components/admin/CounterSalesWorkspace';

export default function CounterSales() {
  const { settings, products, reloadAdmin, dataMode, loading } = useStore();
  const { membership } = useAuth();
  if (dataMode === 'demo') return <section className="admin-card"><h1>Vendas presenciais</h1><p>Entre na sua loja para separar produtos e conferir recebimentos.</p></section>;
  if (loading || !membership || settings.id !== membership.storeId) return <p role="status">Carregando a loja selecionada…</p>;
  if (!['owner', 'admin', 'manager'].includes(membership.role)) return <p role="alert">Solicite acesso ao administrador da loja para conferir vendas presenciais.</p>;
  return <CounterSalesWorkspace key={membership.storeId} settings={settings} products={products} onStockChanged={() => reloadAdmin({ silent: true, force: true })}/>;
}

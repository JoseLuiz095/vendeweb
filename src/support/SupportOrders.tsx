import type { SupportOrder } from '../services/customerSupportApi';
import { currency, formatDateTimeBR } from '../utils/format';
const status:Record<string,string>={received:'Recebido',confirmed:'Confirmado',preparing:'Em preparação',ready:'Pronto',out_for_delivery:'Saiu para entrega',delivered:'Entregue',picked_up:'Retirado',cancelled:'Cancelado'};
export function SupportOrders({orders}:{orders:SupportOrder[]}){
 if(!orders.length)return null;
 return <section className="support-linked-orders" aria-label="Pedidos relacionados"><h3>Pedidos relacionados</h3>{orders.map(order=><article key={order.id}><strong>Pedido #{order.number}</strong><p>{status[order.status]||'Consulte a loja para confirmar o andamento'}</p><p>Pagamento: {order.paymentStatus==='paid'?'Confirmado pelo sistema':order.paymentStatus==='pending'?'Aguardando confirmação':'Consulte a loja'}</p><p>Total registrado: {currency.format(order.total)}</p>{order.scheduledFor&&<p>Programado para {formatDateTimeBR(order.scheduledFor)}</p>}</article>)}</section>;
}

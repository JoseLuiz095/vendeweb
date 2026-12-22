import { useState } from 'react';
import type { Order } from '../../types';

/** A local visual packing aid; never confirms fulfillment or changes order quantities. */
export default function KitchenItems({ order }: { order: Order }) {
  const [checked, setChecked] = useState<string[]>([]);
  const packing = order.status === 'ready' || order.status === 'out_for_delivery';
  if (!order.items?.length) return <p>Itens indisponíveis. Abra o pedido para conferir.</p>;
  return <div className="kds-item-list">
    {packing && <strong>Conferência nesta tela · {checked.length}/{order.items.length}</strong>}
    <ul>{order.items.map(item => <li key={item.id}>
      {packing ? <label><input type="checkbox" checked={checked.includes(item.id)} onChange={event=>setChecked(previous=>event.target.checked?[...previous,item.id]:previous.filter(id=>id!==item.id))}/><span>{item.quantity}× {item.productName}</span></label> : <strong>{item.quantity}× {item.productName}</strong>}
      {item.variantName && <small>{item.variantName}</small>}
      {item.options.map(option=><small key={option.id}>{option.quantity}× {option.optionName} · {option.groupName}</small>)}
    </li>)}</ul>
    {order.notes && <small>Observação: {order.notes}</small>}
    {packing && checked.length === order.items.length && <p role="status">Todos os itens conferidos. Confira a embalagem e o destino.</p>}
  </div>;
}

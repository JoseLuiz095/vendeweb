import { StaffConversation } from '../conversation/StaffConversation';
import { orderConversationEnabled } from '../../services/orderConversationApi';
import { restFetch } from '../../lib/supabaseRest';
import { CreditCard, FileText, MapPin, Pencil, Printer, Save, Store, Truck, X, Minus, Plus, Trash2, Ban, History } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useModalAccessibility } from '../useModalAccessibility';
import { SmoothCollapse } from '../ui/MotionPrimitives';
import type { Order, OrderDetailsUpdate, OrderItem, Product, StoreSettings } from '../../types';
import './order-details-mobile.css';
import './delivery-route.css';
import { currency, formatDateTimeBR } from '../../utils/format';
import { formatOrderNumber } from '../../utils/orderConfirmation';
import { deliveryMapAddress, deliverySearchUrl, deliveryWhatsAppUrl } from '../../utils/deliveryMaps';
import { buildOrderThermalHtml, openThermalPrintWindow } from '../../utils/thermalPrintHtml';
import { downloadPdfBlob, generateCommercialPdfBlob } from '../../utils/commercialDocumentPdf';

type OrderDetailsModalProps = {
  order: Order;
  products: Product[];
  settings: StoreSettings;
  onClose: () => void;
  onSave: (input: OrderDetailsUpdate) => Promise<void>;
  onCancelOrder?: (orderId: string) => Promise<boolean>;
  saving: boolean;
};

const toLocalDateTimeInput = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

type DraftItem = OrderItem & { replacementProductId?: string };

export function OrderDetailsModal({ order, products, settings, onClose, onSave, onCancelOrder, saving }: OrderDetailsModalProps) {
  const [editing, setEditing] = useState(false);
  const [points,setPoints]=useState<Array<{id:string;name:string;stock_location_id:string}>>([]);
  const [pointsError,setPointsError]=useState('');
  const [auditOpen,setAuditOpen]=useState(false);
  const [auditLoading,setAuditLoading]=useState(false);
  const [auditError,setAuditError]=useState('');
  const [audit,setAudit]=useState<{items:Array<{product_id:string;product_name:string;quantity:number;inventory_reserved_quantity:number}>;movements:Array<{product_id:string;location_id:string;event_type:string;quantity:number;created_at:string}>;locations:Array<{id:string;name:string}>}|null>(null);
  useEffect(()=>{
    if(!auditOpen)return;
    let active=true;setAuditLoading(true);setAuditError('');
    void Promise.all([
      restFetch<Array<{product_id:string;product_name:string;quantity:number;inventory_reserved_quantity:number}>>(`food_order_items?order_id=eq.${encodeURIComponent(order.id)}&select=product_id,product_name,quantity,inventory_reserved_quantity`),
      restFetch<Array<{product_id:string;location_id:string;event_type:string;quantity:number;created_at:string}>>(`food_order_stock_movements?store_id=eq.${encodeURIComponent(order.storeId)}&order_id=eq.${encodeURIComponent(order.id)}&select=product_id,location_id,event_type,quantity,created_at&order=created_at.desc`),
      restFetch<Array<{id:string;name:string}>>(`food_stock_locations?store_id=eq.${encodeURIComponent(order.storeId)}&select=id,name`),
    ]).then(([items,movements,locations])=>{if(active)setAudit({items,movements,locations});})
      .catch(()=>{if(active)setAuditError('Não foi possível carregar as movimentações.');})
      .finally(()=>{if(active)setAuditLoading(false);});
    return()=>{active=false};
  },[auditOpen,order.id,order.storeId,order.inventoryStatus]);
  useEffect(()=>{let active=true;void restFetch<Array<{id:string;name:string;stock_location_id:string}>>(`food_pickup_locations?store_id=eq.${encodeURIComponent(order.storeId)}&active=eq.true&select=id,name,stock_location_id`).then(rows=>{if(active)setPoints(rows.filter(p=>p.stock_location_id));}).catch(()=>{if(active)setPointsError('Não foi possível carregar os pontos. Tente reabrir o detalhe.');});return()=>{active=false};},[order.storeId]);
  const [cancelling, setCancelling] = useState(false);
  const dialogRef=useRef<HTMLElement>(null);
  useModalAccessibility(true,dialogRef,onClose,!saving&&!cancelling);
  const [draftItems, setDraftItems] = useState<DraftItem[]>(() => order.items || []);
  const [newProductId, setNewProductId] = useState('');
  const [locationStock,setLocationStock]=useState<Record<string,number>>({});
  useEffect(()=>{
    if(!editing || !order.stockLocationId)return;
    let active=true;
    void restFetch<Array<{product_id:string;stock_quantity:number;stock_reserved_quantity:number}>>(
      `food_product_location_stock?store_id=eq.${encodeURIComponent(order.storeId)}&location_id=eq.${encodeURIComponent(order.stockLocationId)}&select=product_id,stock_quantity,stock_reserved_quantity`
    ).then(rows=>{if(active)setLocationStock(Object.fromEntries(rows.map(row=>[row.product_id,Math.max(0,row.stock_quantity-row.stock_reserved_quantity)])));})
      .catch(()=>{if(active)setLocationStock({});});
    return()=>{active=false};
  },[editing,order.storeId,order.stockLocationId]);
  const [draft, setDraft] = useState<OrderDetailsUpdate>({
    pickupLocationId: order.pickupLocationId,
    expectedPickupLocationId: order.pickupLocationId,
    customerName: order.customerName,
    customerPhone: order.customerPhone || '',
    scheduledFor: toLocalDateTimeInput(order.scheduledFor),
    notes: order.notes || '',
  });
  // O detalhe precisa continuar editável mesmo depois do recebimento ou do
  // encerramento: o histórico também pode receber correções operacionais
  // (telefone, observação ou agendamento) sem reabrir o pedido.
  const canEdit = true;
  const canEditItems = order.paymentStatus !== 'paid' && order.inventoryStatus !== 'committed' && order.status !== 'cancelled' && Boolean(order.items?.length);
  const replacementProducts = products.filter(product => product.storeId===order.storeId && product.active && product.availabilityStatus==='available' && product.stockStatus!=='unavailable' && !product.optionGroups.some(group=>group.active && group.minChoices>0));
  const addableProducts = replacementProducts.filter(product => {
    if (!product.trackStock) return true;
    const available = order.stockLocationId ? locationStock[product.id] : (product.stockQuantity ?? 0) - (product.stockReservedQuantity ?? 0);
    const alreadyAdded = draftItems.filter(item => item.replacementProductId === product.id).reduce((sum, item) => sum + item.quantity, 0);
    return available !== undefined && available > alreadyAdded;
  });
  const addProduct = () => {
    const product = addableProducts.find(item => item.id === newProductId);
    if (!product) return;
    const unitPrice = product.promotionalPrice ?? product.price;
    setDraftItems(current => [...current, { id: crypto.randomUUID(), orderId: order.id, productId: product.id,
      productName: product.name, quantity: 1, unitPrice, variantPriceDelta: 0, itemTotal: unitPrice,
      options: [], replacementProductId: product.id }]);
    setNewProductId('');
  };
  const itemsChanged = canEditItems && (draftItems.length !== order.items?.length || draftItems.some(item=>{
    const original=order.items?.find(current=>current.id===item.id);
    return !original || item.quantity!==original.quantity || Boolean(item.replacementProductId);
  }));
  const draftSubtotal=draftItems.reduce((sum,item)=>sum+item.itemTotal,0);
  const mapAddress = deliveryMapAddress(order);
  const mapUrl = mapAddress ? deliverySearchUrl(mapAddress) : '';
  const deliveryMessage = `Entrega do pedido #${formatOrderNumber(order.orderNumber)}\nEndereço: ${mapAddress}${order.deliveryComplement ? ` · ${order.deliveryComplement}` : ''}${order.referencePoint ? `\nReferência: ${order.referencePoint}` : ''}\n${mapUrl}`;
  const address = [
    order.deliveryStreet && `${order.deliveryStreet}${order.deliveryNumber ? `, ${order.deliveryNumber}` : ''}`,
    order.deliveryComplement,
    order.deliveryNeighborhood,
    order.deliveryCity && order.deliveryState ? `${order.deliveryCity}/${order.deliveryState}` : order.deliveryCity || order.deliveryState,
    order.deliveryZipCode && `CEP ${order.deliveryZipCode}`,
  ].filter(Boolean).join(' · ');

  useEffect(() => {
    if (editing) return;
    setDraftItems(order.items || []);
    setDraft({
      pickupLocationId: order.pickupLocationId,
    expectedPickupLocationId: order.pickupLocationId,
    customerName: order.customerName,
      customerPhone: order.customerPhone || '',
      scheduledFor: toLocalDateTimeInput(order.scheduledFor),
      notes: order.notes || '',
    });
  }, [order, editing]);

  const submit = async () => {
    try {
      await onSave({
        pickupLocationId: draft.pickupLocationId && draft.pickupLocationId !== draft.expectedPickupLocationId ? draft.pickupLocationId : undefined,
        expectedPickupLocationId: draft.expectedPickupLocationId,
        customerName: draft.customerName.trim(),
        customerPhone: draft.customerPhone?.trim() || undefined,
        scheduledFor: draft.scheduledFor || undefined,
        notes: draft.notes?.trim() || undefined,
        items: itemsChanged ? draftItems.map((item) => item.replacementProductId
          ? {productId:item.replacementProductId,quantity:item.quantity}
          : {itemId:item.id,quantity:item.quantity}) : undefined,
      });
      setEditing(false);
    } catch {
      // O painel exibe o erro por toast e mantém o formulário aberto para correção.
    }
  };

  const changeItemQuantity = (itemId: string, quantity: number) => setDraftItems((current) => current.map((item) => {
    if(item.id!==itemId)return item;
    const next=Math.max(1,Math.min(99,quantity));
    return {...item,quantity:next,itemTotal:Math.round((item.itemTotal/item.quantity)*next*100)/100};
  }));
  const replaceItem = (itemId:string, productId:string) => setDraftItems(current=>current.map(item=>{
    if(item.id!==itemId)return item;
    const original=order.items?.find(row=>row.id===itemId);
    if(!original)return item;
    if(productId===original.productId)return {...original,quantity:item.quantity,itemTotal:Math.round((original.itemTotal/original.quantity)*item.quantity*100)/100};
    const replacement=replacementProducts.find(product=>product.id===productId);
    if(!replacement)return item;
    const unitPrice=replacement.promotionalPrice??replacement.price;
    return {...item,replacementProductId:productId,productId,productName:replacement.name,unitPrice,
      variantName:undefined,variantPriceDelta:0,options:[],itemTotal:Math.round(unitPrice*item.quantity*100)/100};
  }));
  const removeItem = (itemId: string) => setDraftItems((current) => current.filter((item) => item.id !== itemId));
  const cancelOrder = async () => {
    if (!onCancelOrder || cancelling) return;
    if (!window.confirm(`Cancelar o pedido #${formatOrderNumber(order.orderNumber)}? O estoque reservado será liberado e esta ação ficará registrada no histórico.`)) return;
    setCancelling(true);
    try {
      if (await onCancelOrder(order.id)) onClose();
    } finally {
      setCancelling(false);
    }
  };

  return <motion.div className="modal-overlay order-details-modal-overlay" role="presentation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }}>
    <motion.section ref={dialogRef} tabIndex={-1} className="master-modal master-modal--wide order-details-modal" role="dialog" aria-modal="true" aria-labelledby="order-details-title" initial={{ opacity: 0, y: 12, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}>
      <button type="button" className="modal-close" aria-label="Fechar detalhes do pedido" onClick={onClose} disabled={saving || cancelling}><X /></button>
      <div className="order-details-modal__header">
        <div>
          <span className="eyebrow">CONFERÊNCIA DO PEDIDO</span>
          <h2 id="order-details-title">Pedido #{formatOrderNumber(order.orderNumber)}</h2>
          <p>{order.customerName} · criado em {formatDateTimeBR(order.createdAt)}</p>
        </div>
        <span className={`order-details-modal__payment-status ${order.paymentStatus === 'paid' ? 'is-paid' : ''}`}>{order.paymentStatus === 'paid' ? order.paymentReportedByCustomer?'Pago informado pelo cliente':'Recebido' : 'A receber'}</span>
      </div>

      <div className="order-details-modal__contact"><strong>Cliente:</strong> {order.customerName}{order.customerPhone && <> · <strong>Telefone:</strong> {order.customerPhone}</>}</div>
      <section className="order-details-modal__section order-details-modal__products" aria-labelledby="order-products-title">
        <div className="order-details-modal__products-heading"><h3 id="order-products-title"><Store size={17} /> Produtos <small>· {order.items?.length || 0} item(ns)</small></h3><strong>{currency.format(order.total)}</strong></div>
        {order.items?.length ? <div className="order-details-modal__items">{order.items.map((item) => <article className="order-details-modal__item" key={item.id}>
          <div><strong>{item.quantity}x {item.productName}</strong>{item.variantName && <small>{item.variantName}</small>}{item.options.length > 0 && <ul>{item.options.map((option) => <li key={option.id}>{option.quantity > 1 ? `${option.quantity}x ` : ''}{option.groupName}: {option.optionName}{option.priceDelta ? ` · ${option.priceDelta > 0 ? '+' : ''}${currency.format(option.priceDelta)}` : ''}</li>)}</ul>}</div>
          <strong>{currency.format(item.itemTotal)}</strong>
        </article>)}</div> : <p className="order-details-modal__empty">Este pedido não possui itens detalhados disponíveis.</p>}
        <div className="order-details-modal__summary"><span>Subtotal<strong>{currency.format(order.subtotal)}</strong></span>{order.deliveryFee ? <span>Entrega<strong>{currency.format(order.deliveryFee)}</strong></span> : null}<span className="is-total">Total<strong>{currency.format(order.total)}</strong></span></div>
      </section>
      {!editing && order.notes && <section className="order-details-modal__section order-details-modal__instructions"><h3>Observações para atender este pedido</h3><p className="order-details-modal__notes">{order.notes}</p></section>}

      <section className="order-details-modal__section order-details-modal__facts">
        <div className="order-details-modal__quick-facts"><span><CreditCard size={16} /> {paymentLabel(order)}</span><span>{order.deliveryType === 'delivery' ? <Truck size={16} /> : <Store size={16} />} {order.deliveryType === 'delivery' ? 'Delivery' : 'Retirada'}{order.deliveryZoneName ? ` · ${order.deliveryZoneName}` : ''}</span></div>
        <div className="order-details-modal__fact"><span>{order.deliveryType === 'delivery' ? <MapPin size={16} /> : <Store size={16} />}Local / horário</span><strong>{order.scheduledFor ? formatDateTimeBR(order.scheduledFor) : 'Sem horário agendado'}</strong>{order.deliveryType === 'delivery' ? <small>{address || order.deliveryAddress || 'Endereço não informado'}{order.referencePoint ? ` · Ref.: ${order.referencePoint}` : ''}</small> : order.pickupLocationId ? <small>{points.find(point=>point.id===order.pickupLocationId)?.name || 'Ponto de retirada vinculado ao pedido'}</small> : settings.pickupInstructions ? <small>{settings.pickupInstructions}</small> : null}</div>
      </section>

      {order.deliveryType === 'delivery' && (mapUrl ? <div className="delivery-route__actions"><a className="secondary-button" href={mapUrl} target="_blank" rel="noopener noreferrer">Abrir endereço no Maps</a><a className="secondary-button" href={deliveryWhatsAppUrl(deliveryMessage)} target="_blank" rel="noopener noreferrer">Compartilhar entrega no WhatsApp</a></div> : <p>Endereço insuficiente para abrir no Maps.</p>)}

      <section className="order-details-modal__section order-stock-audit">
        <SmoothCollapse
          variant="bare"
          open={auditOpen}
          onOpenChange={setAuditOpen}
          triggerClassName="order-stock-audit__toggle"
          title={<span className="vw-inline-icon"><History size={17}/> Estoque deste pedido</span>}
          badge={auditOpen ? 'Ocultar' : 'Ver movimentos'}
        >
          <div className="order-stock-audit__body">
            <p>Local de saída: <strong>{audit?.locations.find(location=>location.id===order.stockLocationId)?.name||'Estoque principal da loja'}</strong>. A baixa ocorre ao concluir a entrega ou retirada.</p>
            {auditLoading?<p>Consultando movimentações…</p>:auditError?<p role="alert">{auditError} <button type="button" onClick={()=>{setAuditOpen(false);setTimeout(()=>setAuditOpen(true),0);}}>Tentar novamente</button></p>:<>
              {audit?.items.map((item,index)=><p key={index}><strong>{item.product_name}</strong> · {item.quantity} pedido(s) · {item.inventory_reserved_quantity} reservado(s)</p>)}
              {audit?.movements.length?<ul>{audit.movements.map((movement,index)=><li key={index}><strong>{movement.event_type==='sale'?'Saída':movement.event_type==='return'?'Devolução':movement.event_type}</strong> {movement.event_type==='sale'?'-':'+'}{movement.quantity} {audit.items.find(item=>item.product_id===movement.product_id)?.product_name||'produto'} · {audit.locations.find(location=>location.id===movement.location_id)?.name||'Local não encontrado'} · {formatDateTimeBR(movement.created_at)}</li>)}</ul>:<small>Sem saída física registrada. Reservas são exibidas pelo saldo atual dos itens; alterações anteriores de reserva não possuem histórico individual.</small>}
            </>}
          </div>
        </SmoothCollapse>
      </section>

      {editing ? <section className="order-details-modal__section">
        <div className="order-details-modal__section-title"><Pencil size={17} /><h3>Editar dados operacionais</h3></div>
        <p className="order-details-modal__hint">Enquanto o pedido não foi recebido nem teve baixa física, adicione produtos, troque o sabor ou ajuste quantidades aqui. A reserva antiga é liberada e o novo produto é reservado no local do pedido ao salvar.</p>
        {!canEditItems && <p className="order-details-modal__hint">Os produtos não podem ser alterados em pedidos pagos, cancelados ou com baixa de estoque concluída.</p>}{canEditItems && <div className="order-details-modal__edit-items"><strong className="order-details-modal__edit-label">Produtos do pedido</strong>{draftItems.map((item) => <article className="order-details-modal__edit-item" key={item.id}><div><strong>{item.productName}</strong>{item.replacementProductId && <small>Substitui {order.items?.find(original=>original.id===item.id)?.productName}</small>}{item.variantName && <small>{item.variantName}</small>}{item.options.length > 0 && <small>{item.options.map((option) => `${option.quantity > 1 ? `${option.quantity}x ` : ''}${option.optionName}`).join(' · ')}</small>}{order.items?.some(original=>original.id===item.id) && <label className="order-details-modal__replace">Trocar por outro produto<select aria-label={`Trocar ${order.items?.find(original=>original.id===item.id)?.productName||item.productName}`} value={item.replacementProductId||order.items?.find(original=>original.id===item.id)?.productId||''} onChange={event=>replaceItem(item.id,event.target.value)}><option value={order.items?.find(original=>original.id===item.id)?.productId||''}>Manter produto atual</option>{replacementProducts.filter(product=>product.id!==order.items?.find(original=>original.id===item.id)?.productId).map(product=><option key={product.id} value={product.id}>{product.name} · {currency.format(product.promotionalPrice??product.price)}{product.trackStock&&order.stockLocationId&&locationStock[product.id]!==undefined?` · ${locationStock[product.id]} disponível no local`:''}</option>)}</select></label>}</div><div className="order-details-modal__edit-item-actions"><div className="order-details-modal__quantity"><button type="button" onClick={() => changeItemQuantity(item.id, item.quantity - 1)} disabled={item.quantity <= 1} aria-label={`Diminuir ${item.productName}`}><Minus size={14}/></button><strong>{item.quantity}</strong><button type="button" onClick={() => changeItemQuantity(item.id, item.quantity + 1)} disabled={item.quantity >= 99} aria-label={`Aumentar ${item.productName}`}><Plus size={14}/></button></div><button type="button" className="order-details-modal__remove-item" onClick={() => removeItem(item.id)} disabled={draftItems.length <= 1} aria-label={`Remover ${item.productName}`}><Trash2 size={14}/></button></div></article>)}<div className="order-details-modal__add-product"><label htmlFor="order-add-product">Adicionar produto</label><select id="order-add-product" value={newProductId} onChange={event=>setNewProductId(event.target.value)} disabled={Boolean(draft.pickupLocationId && draft.pickupLocationId !== draft.expectedPickupLocationId)}><option value="">Selecione um produto</option>{addableProducts.map(product=><option key={product.id} value={product.id}>{product.name} · {currency.format(product.promotionalPrice??product.price)}{product.trackStock ? ` · ${order.stockLocationId ? locationStock[product.id] : Math.max(0,(product.stockQuantity??0)-(product.stockReservedQuantity??0))} disponível(is)` : ''}</option>)}</select><button type="button" className="secondary-button" onClick={addProduct} disabled={!newProductId || !addableProducts.some(product=>product.id===newProductId) || Boolean(draft.pickupLocationId && draft.pickupLocationId !== draft.expectedPickupLocationId)}><Plus size={14}/>Adicionar</button><small>Para adicionar em outro ponto, salve a alteração do ponto primeiro. Produtos com opções obrigatórias não estão disponíveis aqui.</small></div>{draftItems.length === 0 && <p className="order-details-modal__empty">Mantenha pelo menos um produto no pedido.</p>}{itemsChanged&&<p className="order-details-modal__preview">Novo total estimado: <strong>{currency.format(draftSubtotal+(order.deliveryFee||0))}</strong>. Confira com o cliente antes de salvar.</p>}<small className="order-details-modal__hint">O servidor confirma preço e saldo do local. Produtos com escolhas obrigatórias não aparecem para troca.</small></div>}
        <div className="order-details-modal__edit-grid">
          {order.deliveryType==='pickup' && <label className="full">Ponto de retirada<select value={draft.pickupLocationId || ''} disabled={saving || ['cancelled','delivered','picked_up'].includes(order.status)} onChange={event=>setDraft(current=>({...current,pickupLocationId:event.target.value}))}><option value="">Manter local atual</option>{points.map(point=><option key={point.id} value={point.id}>{point.name}</option>)}</select><small>A reserva muda para o estoque vinculado ao ponto. A baixa física ocorre ao concluir a retirada. Saldo insuficiente impede a troca imediata.</small>{pointsError&&<small role="alert">{pointsError}</small>}</label>}
          <label>Cliente<input required value={draft.customerName} onChange={(event) => setDraft((current) => ({ ...current, customerName: event.target.value }))} /></label>
          <label>Telefone<input value={draft.customerPhone || ''} onChange={(event) => setDraft((current) => ({ ...current, customerPhone: event.target.value }))} /></label>
          <label>Agendamento<input type="datetime-local" value={draft.scheduledFor || ''} onChange={(event) => setDraft((current) => ({ ...current, scheduledFor: event.target.value }))} /></label>
          <label className="full">Observação<textarea aria-label="Observação" rows={3} maxLength={500} value={draft.notes || ''} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} /></label>
        </div>
      </section> : null}

      {orderConversationEnabled && !editing && <StaffConversation storeId={order.storeId} orderId={order.id}/>}

      <div className="master-modal-actions order-details-modal__actions">
        {editing ? <><button type="button" className="secondary-button" onClick={() => setEditing(false)} disabled={saving}>Cancelar</button><button type="button" className="primary-button" onClick={() => void submit()} disabled={saving || !draft.customerName.trim() || (canEditItems && draftItems.length === 0)}><Save size={16} />{saving ? 'Salvando...' : 'Salvar alterações'}</button></> : <><button type="button" className="secondary-button" onClick={onClose}>Fechar</button><button type="button" className="secondary-button" onClick={() => {
          const html = buildOrderThermalHtml({
            storeName: settings.name,
            storePhone: settings.whatsapp,
            orderNumber: formatOrderNumber(order.orderNumber),
            createdAt: formatDateTimeBR(order.createdAt),
            customerName: order.customerName,
            customerPhone: order.customerPhone,
            fulfillmentLabel: order.deliveryType === 'delivery' ? 'Delivery' : 'Retirada',
            addressText: address || order.deliveryAddress,
            paymentLabel: paymentLabel(order),
            paymentStatusLabel: order.paymentStatus === 'paid' ? 'Recebido' : 'A receber',
            items: (order.items || []).map((i) => ({ name: i.productName, quantity: i.quantity, unitPrice: i.unitPrice, total: i.itemTotal })),
            subtotal: order.subtotal,
            deliveryFee: order.deliveryFee,
            total: order.total,
            notes: order.notes,
          });
          openThermalPrintWindow(`Pedido #${formatOrderNumber(order.orderNumber)}`, html, '80mm');
        }}><Printer size={16} />Térmica 80mm</button><button type="button" className="secondary-button" onClick={() => {
          void generateCommercialPdfBlob({
            kind: 'NOTA DE VENDA',
            documentNumber: String(formatOrderNumber(order.orderNumber)),
            issuedAt: formatDateTimeBR(order.createdAt),
            storeName: settings.name,
            storePhone: settings.whatsapp,
            storeCity: settings.city,
            primaryColor: settings.visualTheme.primaryColor,
            customerName: order.customerName,
            customerPhone: order.customerPhone,
            customerAddress: address || order.deliveryAddress,
            items: (order.items || []).map((i) => ({ name: i.productName, quantity: i.quantity, unitPrice: i.unitPrice, total: i.itemTotal })),
            subtotal: order.subtotal,
            total: order.total,
            notes: order.notes,
            pixConfig: {
              enabled: settings.pixEnabled,
              receiptMode: settings.pixReceiptMode,
              copyPaste: settings.pixCopyPaste,
              key: settings.pixKey,
              receiver: settings.pixReceiver,
              city: settings.city,
            },
          }).then((blob) => downloadPdfBlob(blob, `pedido-${formatOrderNumber(order.orderNumber)}.pdf`));
        }}><FileText size={16} />PDF + PIX</button>{order.paymentStatus !== 'paid' && order.status !== 'cancelled' && onCancelOrder && <button type="button" className="order-details-modal__cancel-button" onClick={() => void cancelOrder()} disabled={cancelling}><Ban size={16}/>{cancelling ? 'Cancelando...' : 'Cancelar pedido'}</button>}{canEdit && <button type="button" className="primary-button" onClick={() => setEditing(true)}><Pencil size={16} />Editar pedido</button>}</>}
      </div>
    </motion.section>
  </motion.div>;
}

function paymentLabel(order: Order) {
  return { confirm: 'Combinar com a loja', pix: 'PIX', card: 'Cartão', cash: 'Dinheiro' }[order.paymentMethod];
}


import QRCode from 'qrcode';
import PixCopyButton from '../components/PixCopyButton';
import {buildPixPayloadWithAmount} from '../utils/pix';
import {orderSchedulePresentation} from '../utils/orderSchedulePresentation';
import {useState,useRef,useEffect,useMemo} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {Plus,Search,PackageCheck,Clock3,ArrowRight,ShoppingBag,MessageCircle,Users,Printer} from 'lucide-react';
import {useStore} from '../contexts/StoreContext';
import {OrderDetailsModal} from '../components/admin/OrderDetailsModal';
import {WhatsAppOrderImportPanel,type WhatsAppOrderImportApplyPayload} from '../components/admin/WhatsAppOrderImportPanel';
import type {KnownCustomerRef} from '../utils/whatsappOrderParser';
import {normalizeWhatsappPhone} from '../utils/customerSales';
import {currency} from '../utils/format';
import {atOrderStockLocation,isProductPaused,manualOrderStockShortfalls,manualOrderSubtotal} from '../utils/manualOrderStock';
import {useDefaultOrderStock} from '../hooks/useDefaultOrderStock';
import type {Order,ManualOrderInput,ManualOrderItemInput,CreateOrderResult,StoreSettings} from '../types';
import {orderLane,orderStageLabels} from './officeModel';
import {DEFAULT_ORDER_SPLIT_CONFIG,splitOrderRevenue} from './partnership';
import {partnershipApi,type PartnershipData} from './partnershipApi';
import PrintingDialog from './PrintingDialog';
type OrderLine = { id: string; quantity: number; options: ManualOrderItemInput['options'] };
const emptyOrderLine = (): OrderLine => ({id: '', quantity: 1, options: []});

function PrintingOrderPix({order, settings, close}: {
 order: Pick<CreateOrderResult, 'orderNumber' | 'total'>;
 settings: StoreSettings;
 close: () => void;
}) {
 const {payload, error} = useMemo(() => {
  try {
   return {payload: buildPixPayloadWithAmount({
    receiptMode: settings.pixReceiptMode, copyPaste: settings.pixCopyPaste, key: settings.pixKey,
    receiver: settings.pixReceiver, city: settings.city || 'Linhares',
    amount: order.total, txid: `PED${order.orderNumber}`,
   }), error: ''};
  } catch (issue) {
   return {payload: '', error: issue instanceof Error ? issue.message : 'Não foi possível gerar o Pix.'};
  }
 }, [order.orderNumber, order.total, settings.pixReceiptMode, settings.pixCopyPaste, settings.pixKey, settings.pixReceiver, settings.city]);
 const [qr, setQr] = useState('');
 useEffect(() => {
  if (!payload) return;
  let live = true;
  void QRCode.toDataURL(payload, {errorCorrectionLevel: 'M', margin: 2, width: 280})
   .then(image => {if (live) setQr(image);})
   .catch(() => {if (live) setQr('unavailable');});
  return () => {live = false;};
 }, [payload]);

 return <PrintingDialog title={`Pix do pedido #${order.orderNumber}`} close={close}>
  <p><strong>{currency.format(order.total)}</strong> · A receber</p>
  {payload ? <>
   {qr === 'unavailable' ? <p role="status">Use o código Pix Copia e Cola abaixo.</p>
    : qr ? <img src={qr} width={280} height={280} style={{maxWidth: '100%', height: 'auto'}} alt={`QR Code Pix de ${currency.format(order.total)}`}/>
    : <p role="status">Gerando QR Code…</p>}
   <PixCopyButton value={payload}/>
  </> : <p role="alert">{error}</p>}
 </PrintingDialog>;
}

export default function PrintingOrders(){
 const {settings}=useStore();
 return <PrintingOrdersScreen key={settings.id}/>;
}

 function PrintingOrdersScreen(){
 const store=useStore();const {orders,products,settings}=store;
 const navigate=useNavigate();
 const [pixOrder, setPixOrder] = useState<(Pick<CreateOrderResult, 'orderNumber' | 'total'> & {storeId: string})>();
 const location=useLocation(),queue=new URLSearchParams(location.search).get('queue');
 const [query,setQuery]=useState(''),[payment,setPayment]=useState('all'),[history,setHistory]=useState(false),[selected,setSelected]=useState<Order>(),[receive,setReceive]=useState<Order>(),[ack,setAck]=useState(false),[create,setCreate]=useState(false),[waOpen,setWaOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [partnership,setPartnership]=useState<PartnershipData>();
 const [finishingOrderId,setFinishingOrderId]=useState<string|null>(null);
 const [finishingTargetStatus,setFinishingTargetStatus]=useState<Order['status']>('ready');
 const [selectedPartnerIds,setSelectedPartnerIds]=useState<string[]>([]);
 useEffect(()=>{
  if(!settings.id)return;
  let active=true;
  void partnershipApi.load(settings.id).then(data=>{if(active)setPartnership(data);}).catch(()=>{/* opcional: não bloqueia pedidos */});
  return ()=>{active=false;};
 },[settings.id]);
 useEffect(()=>{setPayment(queue==='payment'?'pending':'all');setHistory(false);},[queue,location.key]);
 const [draft,setDraft]=useState({name:'',phone:'',scheduled:'',method:'pix' as ManualOrderInput['paymentMethod'],fulfillment:'pickup' as 'pickup'|'delivery',source:'other' as ManualOrderInput['source'],notes:''});
 const [lines,setLines]=useState<OrderLine[]>([emptyOrderLine()]);const lock=useRef(false),requestKeys=useRef(new Map<string,string>());
 const activeCatalogProducts=useMemo(()=>products.filter(p=>p.active),[products]);
 const {stock:defaultStock}=useDefaultOrderStock(settings.id,create&&store.dataMode==='supabase');
 const orderItems=lines.map(({id,...line})=>({...line,productId:id}));
 const localProducts=store.dataMode==='demo'?activeCatalogProducts:defaultStock
  ? activeCatalogProducts.map(product=>atOrderStockLocation(product,defaultStock.balances)):[];
 const shortfalls=manualOrderStockShortfalls(orderItems,localProducts);
 const updateChoices = (lineIndex: number, groupId: string, itemIds: string[]) => {
  setLines(current => current.map((line, index) => index === lineIndex ? {
   ...line,
   options: [...line.options.filter(option => option.groupId !== groupId),
    ...itemIds.map(itemId => ({groupId, itemId, quantity: 1}))],
  } : line));
  setError('');
 };
 const orderIssue = () => {
  const scheduledAt = draft.scheduled ? new Date(draft.scheduled) : null;
  if (scheduledAt && (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) {
   return 'Escolha um prazo em um horário futuro. Pode ser hoje.';
  }
  if (draft.fulfillment === 'delivery' && !settings.deliveryEnabled) return 'Selecione retirada ou habilite as entregas.';
  if (draft.fulfillment === 'delivery' && settings.deliveryStartTime && scheduledAt) {
   const [hour, minute] = settings.deliveryStartTime.split(':').map(Number);
   const deliveryAt = scheduledAt;
   if (deliveryAt.getHours() * 60 + deliveryAt.getMinutes() < hour * 60 + minute) {
    return `As entregas começam às ${settings.deliveryStartTime}. Escolha um horário a partir desse horário.`;
   }
  }
  for (const line of lines) {
   if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) return 'Informe de 1 a 99 unidades por item.';
   const product = activeCatalogProducts.find(candidate => candidate.id === line.id);
   if (!product) return 'Escolha uma peça ativa para cada item do pedido.';
   if (isProductPaused(product)) return `${product.name} está pausado. Selecione outra peça ou remova este item.`;
   for (const group of product.optionGroups.filter(group => group.active)) {
    const available = group.items.filter(item => item.active);
    if (available.length < group.minChoices) return `${product.name}: ative opções suficientes em “${group.name}” na ficha da peça.`;
    const selected = available.filter(item => line.options.some(option => option.groupId === group.id && option.itemId === item.id));
    if (selected.length < group.minChoices) return `${product.name}: preencha “${group.name}”.`;
   }
  }
  return '';
 };

 const knownCustomers=useMemo<KnownCustomerRef[]>(()=>{
  const map=new Map<string,KnownCustomerRef>();
  for(const o of orders){
   const name=o.customerName?.trim();
   if(!name||name==='Venda anônima')continue;
   const digits=normalizeWhatsappPhone(o.customerPhone);
   const key=digits||name.toLocaleLowerCase('pt-BR');
   if(!map.has(key))map.set(key,{name,phone:o.customerPhone||undefined});
  }
  return [...map.values()];
 },[orders]);
 const applyWhatsappOrder=(parsed:WhatsAppOrderImportApplyPayload)=>{
  setDraft(current=>({
   ...current,
   name:parsed.customerName||current.name||'Cliente WhatsApp',
   phone:parsed.customerPhone||current.phone,
   method:parsed.paymentMethod||current.method,
   fulfillment:parsed.fulfillment==='delivery'&&settings.deliveryEnabled?'delivery':'pickup',
   source:'whatsapp',
   notes:parsed.compiledNotes||current.notes,
  }));
  const matchedLines=parsed.matchedItems
   .filter(item=>Boolean(item.productId))
   .slice(0,30)
   .map(item=>({id:item.productId!,quantity:item.quantity,options:[]}));
  if(matchedLines.length)setLines(matchedLines);
  setWaOpen(false);
  setNotice('Dados do WhatsApp preenchidos! Confira as peças e salve o pedido.');
 };
 const run=async(fn:()=>Promise<unknown>)=>{if(lock.current)return false;lock.current=true;setBusy(true);setError('');try{await fn();setNotice('Pedido atualizado.');return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy(false);lock.current=false;}};
 const activePartners=useMemo(()=>partnership?.settings.enabled?partnership.partners.filter(p=>p.active).sort((a,b)=>a.sort_order-b.sort_order):[],[partnership]);
 const requiresPartnerOnReady=Boolean(partnership?.settings.enabled&&activePartners.length>0);
 const openPartnerSelector=(order:Order,targetStatus:Order['status'])=>{
  setError('');
  setNotice('');
  setFinishingOrderId(order.id);
  setFinishingTargetStatus(targetStatus);
  const existingIds=(order.printedByPartnerIds&&order.printedByPartnerIds.length>0?order.printedByPartnerIds:order.printedByPartnerId?[order.printedByPartnerId]:[]).filter(id=>activePartners.some(p=>p.id===id));
  setSelectedPartnerIds(existingIds.length>0?existingIds:activePartners[0]?[activePartners[0].id]:[]);
 };
 const togglePartnerSelection=(partnerId:string)=>{
  setSelectedPartnerIds(current=>current.includes(partnerId)?current.filter(id=>id!==partnerId):[...current,partnerId]);
 };
 const confirmPartnerCompletion=async(order:Order)=>{
  if(!partnership)return;
  const chosenPartners=activePartners.filter(p=>selectedPartnerIds.includes(p.id));
  if(chosenPartners.length===0){setError('Escolha ao menos um sócio ativo para finalizar a impressão.');return;}
  const chosenIds=chosenPartners.map(p=>p.id);
  const chosenNames=chosenPartners.map(p=>p.name).join(' + ');
  const splitMode=partnership.settings.split_mode||'order_revenue';
  const filamentAllowanceBps=partnership.settings.filament_allowance_bps??DEFAULT_ORDER_SPLIT_CONFIG.filament_allowance_bps;
  const splitSnapshot=splitOrderRevenue({
   totalCents:Math.round((order.total||0)*100),
   partners:activePartners,
   reserveBps:partnership.settings.company_reserve_bps,
   filamentAllowanceBps,
   printedByPartnerIds:chosenIds,
   mode:splitMode,
  });
  if(await run(()=>store.completePrintingOrder(order.id,chosenIds,finishingTargetStatus,{partnerName:chosenNames,splitSnapshot}))){
   setFinishingOrderId(null);
   setNotice(`Pedido #${order.orderNumber} finalizado para entrega por ${chosenNames}.`);
  }
 };
 const future=(order:Order)=>Boolean(orderSchedulePresentation(order,Date.now(),settings.openingSchedule.timezone)?.future);
 const shown=orders.filter(o=>(queue==='fulfillment'?o.paymentStatus==='paid'&&!future(o):queue==='scheduled'?o.paymentStatus==='paid'&&future(o):true)&&(history?orderLane(o)==='history':orderLane(o)!=='history')&&(payment==='all'||payment==='paid'&&o.paymentStatus==='paid'||payment==='pending'&&o.paymentStatus!=='paid')&&(!query||[String(o.orderNumber),o.customerName,o.customerPhone,...(o.items||[]).map(i=>i.productName)].some(v=>v?.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')))));
 const lanes=history?[['history','Histórico']]:[['new','Novos e confirmados'],['production','Em produção'],['delivery','Prontos e em entrega']];
 const next=(o:Order):Order['status']|null=>({received:'confirmed',confirmed:'preparing',preparing:'ready',ready:o.deliveryType==='delivery'?'out_for_delivery':'picked_up',out_for_delivery:'delivered'} as Partial<Record<Order['status'],Order['status']>>)[o.status]||null;
 const queueLabel=({payment:'Conferir recebimentos',fulfillment:'Preparar e separar',scheduled:'Conferir agendados'} as Record<string,string>)[queue||''];
 const clearQueue=()=>{const params=new URLSearchParams(location.search);params.delete('queue');navigate({pathname:location.pathname,search:params.toString()?'?'+params.toString():''});};
 const nextLabel:Partial<Record<Order['status'],string>>={received:'Confirmar pedido',confirmed:'Marcar em produção',preparing:requiresPartnerOnReady?'Finalizar p/ entrega':'Marcar como pronto',ready:'Avançar entrega',out_for_delivery:'Confirmar entrega'};
 return <>{queueLabel&&<div className="p3-active-queue" role="status"><span>Fila: <strong>{queueLabel}</strong></span><button type="button" className="secondary-button" onClick={clearQueue}>Ver todos os pedidos</button></div>}<div className="p3-toolbar" data-tour="orders-toolbar"><label className="p3-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Número, cliente ou peça" aria-label="Buscar pedido de impressão"/></label><button type="button" className="secondary-button" onClick={()=>{setCreate(true);setWaOpen(true);setError('');}}><MessageCircle size={17}/>Colar WhatsApp / Print</button><button className="primary-button" onClick={()=>{setCreate(true);setWaOpen(false);setError('');}}><Plus size={17}/>Registrar pedido</button><button className="secondary-button" disabled={busy} onClick={()=>void run(()=>store.reloadOrders())}>Atualizar pedidos</button></div>
 <div className="p3-filters"><div className="p3-chips"><button aria-pressed={!history} onClick={()=>setHistory(false)}>Em andamento</button><button aria-pressed={history} onClick={()=>setHistory(true)}>Entregues e cancelados</button></div><label>Recebimento<select value={payment} onChange={e=>setPayment(e.target.value)}><option value="all">Todos os pagamentos</option><option value="pending">A receber</option><option value="paid">Recebidos</option></select></label><span>{shown.length} pedidos carregados neste filtro</span></div>
 {error&&!create&&!receive&&<p className="p3-error" role="alert">{error}</p>}{notice&&<p className="p3-success" role="status">{notice}</p>}
 <div className={'p3-board '+(history?'p3-board-single':'')} data-tour="orders-board">{lanes.map(([id,label])=><section className="p3-lane" key={id}><header><h2>{label}</h2><span>{shown.filter(o=>orderLane(o)===id).length}</span></header>{shown.filter(o=>orderLane(o)===id).map(o=>{const nextStatus=next(o);const isSelectingPartner=finishingOrderId===o.id;const validSelectedIds=activePartners.filter(p=>selectedPartnerIds.includes(p.id)).map(p=>p.id);const filamentBps=partnership?.settings.filament_allowance_bps??DEFAULT_ORDER_SPLIT_CONFIG.filament_allowance_bps;const filamentSharePct=validSelectedIds.length>0?(filamentBps/100)/validSelectedIds.length:(filamentBps/100);const previewSplit=isSelectingPartner&&partnership&&validSelectedIds.length>0?splitOrderRevenue({totalCents:Math.round((o.total||0)*100),partners:activePartners,reserveBps:partnership.settings.company_reserve_bps,filamentAllowanceBps:filamentBps,printedByPartnerIds:validSelectedIds,mode:partnership.settings.split_mode||'order_revenue'}):null;return <article className="p3-order-card" key={o.id}><div className="p3-row"><strong>#{o.orderNumber}</strong><span className={'p3-badge '+(o.paymentStatus==='paid'?'is-green':'is-amber')}>{o.paymentStatus==='paid'?'Recebido':'A receber'}</span></div><h3>{o.customerName}</h3><p>{o.items?.map(i=>i.quantity+'× '+i.productName).join(' · ')||'Abra os detalhes para conferir as peças.'}</p><span className="p3-meta"><Clock3 size={14}/>{o.scheduledFor?new Date(o.scheduledFor).toLocaleString('pt-BR'):'Prazo a combinar'}</span>{o.inventoryStatus==='awaiting_restock'&&<span className="p3-badge is-amber">Aguardando reposição</span>}<div className="p3-row"><span>{orderStageLabels[o.status]}</span><strong>{currency.format(o.total)}</strong></div>{(o.printedByPartnerName||o.partnerSplitSnapshot)&&<div className="p3-order-split-summary"><div className="p3-row"><span className="p3-badge"><Printer size={12} aria-hidden="true"/> Impresso por {o.printedByPartnerName||o.partnerSplitSnapshot?.printed_by_partner_name}</span>{requiresPartnerOnReady&&o.status!=='cancelled'&&!isSelectingPartner&&<button type="button" className="p3-text-button" disabled={busy} onClick={()=>openPartnerSelector(o,o.status)}>Alterar sócio</button>}</div>{o.partnerSplitSnapshot&&<small>{o.partnerSplitSnapshot.partners.map(p=>`${p.name}: ${currency.format(p.total_cents/100)}${p.filament_cents>0?' (c/ filamento)':''}`).join(' · ')} · Empresa: {currency.format(o.partnerSplitSnapshot.company_cents/100)}</small>}</div>}{requiresPartnerOnReady&&!o.printedByPartnerId&&['ready','out_for_delivery','delivered','picked_up'].includes(o.status)&&!isSelectingPartner&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>openPartnerSelector(o,o.status)}><Users size={15} aria-hidden="true"/>Definir quem imprimiu</button>}{isSelectingPartner&&<section className="p3-partner-select-card" aria-label={`Selecionar sócio do pedido #${o.orderNumber}`}><strong><Users size={15} aria-hidden="true"/> Quem imprimiu este pedido?</strong><small>Marque 1 ou mais sócios. Se os 2 imprimiram, a ajuda de custo de filamento é dividida entre ambos.</small>{activePartners.length>=2&&<button type="button" className="p3-text-button" onClick={()=>setSelectedPartnerIds(activePartners.map(p=>p.id))}>{activePartners.length===2?'Selecionar os 2 sócios':'Selecionar todos os sócios'}</button>}<div className="p3-partner-options" role="group" aria-label="Sócios que imprimiram">{activePartners.map(partner=>{const checked=selectedPartnerIds.includes(partner.id);return <button type="button" role="checkbox" aria-checked={checked} key={partner.id} className={'p3-partner-option'+(checked?' is-selected':'')} onClick={()=>togglePartnerSelection(partner.id)}><span><strong>{partner.name}</strong><small>{partner.printer_label||'Impressora própria'}</small></span><span className="p3-badge">{checked?`+${filamentSharePct.toLocaleString('pt-BR',{maximumFractionDigits:2})}% filamento`:'Selecionar'}</span></button>;})}</div>{previewSplit&&<div className="p3-split-preview" aria-live="polite"><small>Divisão deste pedido ({currency.format(previewSplit.total_cents/100)}):</small><div className="p3-split-chips">{previewSplit.partners.map(line=><span key={line.partner_id} className={'p3-split-chip'+(line.printed?' is-printer':'')}>{line.name}: <strong>{currency.format(line.total_cents/100)}</strong></span>)}<span className="p3-split-chip is-company">Empresa: <strong>{currency.format(previewSplit.company_cents/100)}</strong></span></div></div>}<div className="p3-row"><button type="button" className="primary-button" disabled={busy||validSelectedIds.length===0} onClick={()=>void confirmPartnerCompletion(o)}>Confirmar pronto para entrega</button><button type="button" className="p3-text-button" disabled={busy} onClick={()=>setFinishingOrderId(null)}>Cancelar</button></div></section>}<button className="p3-text-button" onClick={()=>setSelected(o)}>Ver pedido e arquivos da conversa</button>{o.paymentMethod === 'pix' && o.paymentStatus !== 'paid' && o.status !== 'cancelled' && <button type="button" className="secondary-button" onClick={()=>setPixOrder(o)}>Gerar Pix com valor</button>}{nextStatus&&!isSelectingPartner&&<button className="secondary-button" disabled={busy} onClick={()=>{if(requiresPartnerOnReady&&(o.status==='preparing'||((nextStatus==='out_for_delivery'||nextStatus==='picked_up')&&!o.printedByPartnerId))){openPartnerSelector(o,nextStatus);return;}void run(()=>store.updateOrderStatus(o.id,nextStatus));}}>{nextLabel[o.status]}<ArrowRight size={15}/></button>}{(o.status==='received'||o.status==='confirmed')&&<button type="button" className="p3-text-button" disabled={busy} onClick={()=>{if(window.confirm(`Cancelar o pedido #${o.orderNumber}?`))void run(()=>store.updateOrderStatus(o.id,'cancelled'));}}>Cancelar pedido</button>}{o.paymentStatus!=='paid'&&o.status!=='cancelled'&&<button className="p3-text-button" disabled={busy} onClick={()=>{setReceive(o);setAck(false);setError('');}}>Conferir recebimento</button>}</article>;})}{!shown.some(o=>orderLane(o)===id)&&<div className="p3-lane-empty"><PackageCheck size={24}/><p>Nenhum pedido nesta etapa.</p></div>}</section>)}</div>
 {store.hasMoreOrders&&<div className="p3-row" style={{justifyContent:'center',margin:'14px 0'}}><button type="button" className="secondary-button" disabled={store.loadingMoreOrders} aria-busy={store.loadingMoreOrders} onClick={()=>void store.loadMoreOrders()}>{store.loadingMoreOrders?'Carregando mais pedidos...':'Mais pedidos'}</button></div>}
 <p className="p3-footnote">Alterar o andamento não confirma pagamento nem registra consumo de filamento. Os lotes e seus arquivos ficam na Fila de impressão.</p>
 {selected&&<OrderDetailsModal order={orders.find(o=>o.id===selected.id)||selected} products={products} settings={settings} saving={busy} onClose={()=>setSelected(undefined)} onSave={async input=>{if(await run(()=>store.updateOrderDetails(selected.id,input)))setSelected(undefined);}}/>}
 {receive&&<PrintingDialog title="Conferir recebimento" busy={busy} close={()=>setReceive(undefined)}><p>Pedido #{receive.orderNumber} · {receive.customerName}</p><h3>{currency.format(receive.total)}</h3><p>{receive.paymentMethod === 'pix' ? 'Confira o valor e o pagador no extrato do banco antes de confirmar o Pix.' : 'Confira o crédito na conta do lojista antes da confirmação manual.'} A aprovação do projeto e a entrega são etapas separadas.</p><label className="p3-check"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>Conferi o recebimento deste valor</label>{error&&<p role="alert">{error}</p>}<button className="primary-button" disabled={busy||!ack} onClick={async()=>{if(await run(()=>store.confirmOrderPayment(receive.id)))setReceive(undefined);}}>Confirmar recebimento manual</button></PrintingDialog>}
 {create&&<PrintingDialog title="Registrar pedido de peças do catálogo" busy={busy} close={()=>{setCreate(false);setWaOpen(false);}}>{waOpen?<WhatsAppOrderImportPanel products={activeCatalogProducts} knownCustomers={knownCustomers} productLabel="peça" deliverySupported={settings.deliveryEnabled} onApply={applyWhatsappOrder} onClose={()=>setWaOpen(false)} compact/>:<div className="wa-modal-import-trigger"><div><strong>Recebeu o pedido pelo WhatsApp?</strong><small>Cole a mensagem ou o print da conversa para preencher as peças e o cliente.</small></div><button type="button" className="secondary-button compact-button" onClick={()=>setWaOpen(true)}><MessageCircle size={15}/>Colar WhatsApp / Print</button></div>}<form onSubmit={async e=>{e.preventDefault();if(!lines.length)return;const issue=orderIssue();if(issue){setError(issue);return;}const input:ManualOrderInput={customerName:draft.name,customerPhone:draft.phone,source:draft.source,paymentMethod:draft.method,fulfillment:draft.fulfillment,status:'received',received:false,scheduledFor:draft.scheduled?new Date(draft.scheduled).toISOString():undefined,notes:draft.notes,allowBackorder:true,items:orderItems};const intent=JSON.stringify([settings.id,input]);const requestId=requestKeys.current.get(intent)??crypto.randomUUID();requestKeys.current.set(intent,requestId);if(await run(async()=>{const result=await store.createManualOrder({...input,requestId});if(input.paymentMethod==='pix')setPixOrder({...result,storeId:settings.id});})){setCreate(false);setWaOpen(false);requestKeys.current.clear();setLines([emptyOrderLine()]);setDraft({name:'',phone:'',scheduled:'',method:'pix',fulfillment:'pickup',source:'other',notes:''});}}}><p>Para uma peça personalizada ainda sem preço, comece em Orçamentos e projetos.</p><div className="p3-form-grid"><label>Nome do cliente<input required minLength={2} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label><label>WhatsApp<input type="tel" value={draft.phone} onChange={e=>setDraft({...draft,phone:e.target.value})}/></label><label>Prazo combinado (opcional)<input type="datetime-local" value={draft.scheduled} onChange={e=>{setError('');setDraft({...draft,scheduled:e.target.value});}}/><small>Deixe em branco se o prazo estiver a combinar.</small></label><label>Forma de pagamento<select value={draft.method} onChange={e=>setDraft({...draft,method:e.target.value as ManualOrderInput['paymentMethod']})}><option value="pix">Pix</option><option value="card">Cartão</option><option value="cash">Dinheiro</option><option value="confirm">A combinar</option></select></label><label>Entrega ou retirada<select value={draft.fulfillment} onChange={e=>setDraft({...draft,fulfillment:e.target.value as 'pickup'|'delivery'})}><option value="pickup">Retirada</option><option value="delivery" disabled={!settings.deliveryEnabled}>Delivery{settings.deliveryEnabled?'':' (desativado)'}</option></select></label></div>
 {lines.map((line,n)=>{
  const product = activeCatalogProducts.find(candidate => candidate.id === line.id);
  return <div className="p3-order-line" key={n}><label>Peça {n+1}<select required value={line.id} onChange={e=>setLines(current=>current.map((l,i)=>i===n?{...l,id:e.target.value,options:[]}:l))}><option value="">Escolha a peça</option>{activeCatalogProducts.map(p=><option key={p.id} value={p.id}>{p.name} · {currency.format(p.promotionalPrice??p.price)}</option>)}</select></label><label>Quantidade<input required type="number" min="1" max="99" value={line.quantity} onChange={e=>setLines(current=>current.map((l,i)=>i===n?{...l,quantity:Number(e.target.value)}:l))}/></label>{lines.length>1&&<button type="button" className="p3-text-button" onClick={()=>setLines(current=>current.filter((_,i)=>i!==n))}>Remover peça {n+1}</button>}
  {product?.optionGroups.filter(group => group.active).map(group => {
   const choices = group.items.filter(choice => choice.active);
   const selectedIds = choices.filter(choice => line.options.some(option => option.groupId === group.id && option.itemId === choice.id)).map(choice => choice.id);
   const label = `${group.name}${group.minChoices > 0 ? ' (obrigatório)' : ' (opcional)'}`;
   const describe = (choice: typeof choices[number]) => choice.priceDelta
    ? `${choice.name} · ${choice.priceDelta > 0 ? '+' : ''}${currency.format(choice.priceDelta)}`
    : choice.name;

   if (choices.length < group.minChoices) {
    return <p key={group.id} className="p3-error">{group.name}: ative opções suficientes na ficha de {product.name}.</p>;
   }
   if (!choices.length) return null;

   if (group.maxChoices === 1) return <label key={group.id}>{label}
    <select value={selectedIds[0] ?? ''} onChange={event => updateChoices(n, group.id, event.target.value ? [event.target.value] : [])}>
     <option value="">{group.minChoices > 0 ? 'Selecione uma opção' : 'Sem seleção'}</option>
     {choices.map(choice => <option key={choice.id} value={choice.id}>{describe(choice)}</option>)}
    </select>
   </label>;

   return <fieldset key={group.id}>
    <legend>{label}</legend>
    <small>Selecione {group.minChoices > 0 ? `de ${group.minChoices} a` : 'até'} {group.maxChoices}.</small>
    {choices.map(choice => {
     const checked = selectedIds.includes(choice.id);
     return <label key={choice.id}>
      <input type="checkbox" checked={checked} disabled={!checked && selectedIds.length >= group.maxChoices}
       onChange={event => updateChoices(n, group.id, event.target.checked
        ? [...selectedIds, choice.id] : selectedIds.filter(id => id !== choice.id))}/>
      {describe(choice)}
     </label>;
    })}
   </fieldset>;
  })}
 </div>;})}
 <button type="button" className="secondary-button" disabled={lines.length>=30} onClick={()=>setLines([...lines,emptyOrderLine()])}><Plus size={16}/>Adicionar peça</button><label>Observações<textarea maxLength={2000} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>{shortfalls.length>0&&<div className="manual-stock-schedule-card" role="status"><div><strong>Estoque a repor</strong>{shortfalls.map(({product,missing})=><span key={product.id}>{product.name}: faltam {missing} un.</span>)}<span>O pedido pode ser salvo agora. A entrega será liberada após a reposição.</span></div></div>}<p><strong>Total estimado {currency.format(manualOrderSubtotal(orderItems,activeCatalogProducts))}</strong></p>{error&&<p role="alert" className="p3-error">{error}</p>}<button className="primary-button" disabled={busy||!lines.length}><ShoppingBag size={17}/>Salvar pedido a receber</button></form></PrintingDialog>}
 {pixOrder?.storeId === settings.id && <PrintingOrderPix order={pixOrder} settings={settings} close={()=>setPixOrder(undefined)}/>}
 </>;
}


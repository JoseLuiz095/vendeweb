import KitchenItems from '../../components/admin/KitchenItems';
import FloristDispatch from '../../components/admin/FloristDispatch';
import { useAuth } from '../../contexts/AuthContext';
import PartyPreparationPanel from '../../components/admin/PartyPreparationPanel';
import {getBusinessSegment} from '../../segments/businessSegments';
import './ux-task-clarity.css';
import './orders-settings-navigation.css';
import './food-order-actions.css';
import {orderSchedulePresentation} from '../../utils/orderSchedulePresentation';
import './orders-future.css';
import { createOrderPaymentLink, paymentLinksEnabled } from '../../services/orderPaymentApi';
import { useModalAccessibility } from '../../components/useModalAccessibility';
import PixCopyButton from '../../components/PixCopyButton';
import CopyableText from '../../components/CopyableText';
import '../../pages/store/order-payment.css';
import { AlertCircle, AlertTriangle, Ban, CalendarDays, CheckCircle2, ChefHat, ChevronLeft, ChevronRight, CircleDollarSign, Copy, Download, Eye, MessageCircle, Plus, QrCode, RefreshCw, RotateCcw, Search, Share2, ShoppingBag, SlidersHorizontal, Slash, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { AnimatePresence, motion } from 'motion/react';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { InfoHint } from '../../components/ui/InfoHint';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { BatchOrderStatusError } from '../../services/storeApi';
import { OrderDetailsModal } from '../../components/admin/OrderDetailsModal';
import { DeliveryRoute } from '../../components/admin/DeliveryRoute';
import PickupPointOrderSummary from '../../components/admin/PickupPointOrderSummary';
import { QuantityControl } from '../../components/QuantityControl';
import { ProductMedia } from '../../components/ProductMedia';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import { stockLocationsApi, type StockLocation, type ProductLocationStock } from '../../services/stockLocationsApi';
import { trackInteraction } from '../../services/interactionTelemetry';
import { currency, formatDateTimeBR, roundMoney } from '../../utils/format';
import type { ManualOrderInput, ManualOrderItemInput, ManualOrderSource, Order, OrderStatus, PaymentMethod } from '../../types';
import { formatOrderNumber } from '../../utils/orderConfirmation';
import { copyText } from '../../utils/clipboard';
import { buildPixPayloadWithAmount } from '../../utils/pix';
import { sharePixQrImage } from '../../utils/pixShare';
import { buildComeBackMessage, buildOrderStatusMessage, buildSalesRecoveryMessage, normalizeWhatsappPhone, openCustomerWhatsapp } from '../../utils/customerSales';
import { downloadCsv } from '../../utils/exportCsv';
import { WhatsAppOrderImportPanel, type WhatsAppOrderImportApplyPayload } from '../../components/admin/WhatsAppOrderImportPanel';
import type { KnownCustomerRef } from '../../utils/whatsappOrderParser';

const statusOptions: Array<{ value: OrderStatus; label: string }> = [
  { value: 'received', label: 'Recebido' },
  { value: 'confirmed', label: 'Confirmado' },
  { value: 'preparing', label: 'Em preparação' },
  { value: 'ready', label: 'Pronto' },
  { value: 'out_for_delivery', label: 'Saiu para entrega' },
  { value: 'picked_up', label: 'Retirado' },
  // Os dois estados finais ficam juntos no fim para facilitar a localização
  // no seletor e evitar que um pedido seja encerrado por engano.
  { value: 'delivered', label: 'Entregue' },
  { value: 'cancelled', label: 'Cancelado' },
];
const quickManualStatusOptions = statusOptions.filter((status) => status.value !== 'cancelled');

const kdsStatuses: OrderStatus[] = ['received', 'confirmed', 'preparing', 'ready', 'out_for_delivery'];
const statusLabel = Object.fromEntries(statusOptions.map((item) => [item.value, item.label])) as Record<OrderStatus, string>;
const paymentLabel: Record<PaymentMethod, string> = { confirm: 'Combinar com a loja', pix: 'PIX', card: 'Cartão', cash: 'Dinheiro' };
const manualSourceOptions: Array<{ value: ManualOrderSource; label: string }> = [
  { value: 'counter', label: 'Balcão' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'phone', label: 'Telefone' },
  { value: 'ifood', label: 'iFood' },
  { value: 'other', label: 'Outro' },
];
const orderSourceLabel: Record<NonNullable<Order['source']>, string> = {
  site: 'Site', counter: 'Balcão', whatsapp: 'WhatsApp', phone: 'Telefone', ifood: 'iFood', other: 'Outro',
};
const sortOptions = [
  { value: 'newest', label: 'Mais recentes' },
  { value: 'oldest', label: 'Mais antigos' },
  { value: 'total_desc', label: 'Maior valor' },
  { value: 'total_asc', label: 'Menor valor' },
  { value: 'customer_asc', label: 'Cliente A-Z' },
] as const;

const localDateTimeInputValue = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const tomorrowStart = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + 1);
  return date;
};

const tomorrowAt = (hour: number, minute = 0) => {
  const date = tomorrowStart();
  date.setHours(hour, minute, 0, 0);
  return date;
};

const nextDeliveryWindow = (deliveryStartTime?: string) => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(deliveryStartTime || '');
  return tomorrowAt(match ? Number(match[1]) : 18, match ? Number(match[2]) : 0);
};

const dateKey = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const parseDateKey = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const formatCalendarDate = (value: string) => parseDateKey(value).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' });

// Retirado é uma etapa operacional: o pedido só sai da fila quando for
// encerrado como Entregue ou Cancelado. Isso mantém o acompanhamento completo
// até a finalização real da venda.
const historyStatuses = new Set<OrderStatus>(['delivered', 'cancelled']);
const isHistoryOrder = (order: Pick<Order, 'status'>) => historyStatuses.has(order.status);
// A entrega não equivale à conferência bancária da declaração do cliente.
const needsPaymentReview = (order: Pick<Order, 'status' | 'paymentStatus' | 'paymentReportedByCustomer'>) =>
  order.status !== 'cancelled' && (order.paymentStatus !== 'paid' || order.paymentReportedByCustomer === true);

/** Saldo que ainda pode ser usado por um novo pedido. A reserva de pedidos
 * pendentes também precisa ser descontada para que o avulso ofereça
 * agendamento antes de chegar ao RPC e falhar na reserva. */
const availableStock = (product: { trackStock: boolean; stockQuantity?: number; stockReservedQuantity?: number }) =>
  product.trackStock
    ? Math.max(0, Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0))
    : Number.POSITIVE_INFINITY;

const productNeedsFutureScheduling = (product: { availabilityStatus: string; stockStatus: string; trackStock: boolean; stockQuantity?: number; stockReservedQuantity?: number }, quantity = 1) =>
  product.availabilityStatus === 'unavailable'
  || product.stockStatus === 'unavailable'
  || availableStock(product) < quantity;

type SortMode = (typeof sortOptions)[number]['value'];
type CustomerSummary = { key: string; name: string; phone: string; orders: number; total: number; lastAt: string };
type ManualPixView = { orderId: string; orderNumber: number; total: number; payload: string; error?: string };
type ManualOrderMode = 'quick' | 'scheduled';
type SavedOrderFilter = { id: string; name: string; query: string; status: 'all' | OrderStatus; payment: 'all' | 'pending' | 'paid'; sort: SortMode; scheduledDate: string | null };
const newManualOrder = (): Omit<ManualOrderInput, 'items'> => ({
  customerName: 'Venda anônima', customerPhone: '', fulfillment: 'pickup', source: 'counter', paymentMethod: 'pix', status: 'delivered', received: false, notes: '',
});

export default function OrdersAdmin() {
  const { orders, hasMoreOrders, loadingMoreOrders, loadMoreOrders, products, loading, error, reloadAdmin, reloadOrders, updateOrderStatus, updateOrderStatuses, updateOrderDetails, confirmOrderPayment, returnReceiptToReceivable, createManualOrder, settings } = useStore();
  const { membership, mode } = useAuth();
  const segment = getBusinessSegment(settings.visualTheme).id;
  const floristOperator = segment === 'florist' && membership?.storeId === settings.id &&
    ['owner', 'admin', 'manager', 'attendant'].includes(membership.role);
  const isPrinting3d = segment === 'printing3d';
  const prioritizeKitchen = segment === 'food';
  const kitchenEnabled = !isPrinting3d && settings.kdsEnabled;
  const notifyKitchenStatus = !isPrinting3d && settings.kdsNotifyCustomer;
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const queue = ['payment','fulfillment','scheduled','kitchen'].includes(searchParams.get('queue')||'') ? searchParams.get('queue') : null;
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'paid'>('all');
  const [sortBy, setSortBy] = useState<SortMode>('newest');
  const [calendarMonth, setCalendarMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [scheduledDateFilter, setScheduledDateFilter] = useState<string | null>(null);
  const [statusDrafts, setStatusDrafts] = useState<Record<string, OrderStatus>>({});
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchFailures, setBatchFailures] = useState<Array<{ orderId: string; orderNumber?: number; customerName?: string; message: string }>>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [dismissedRecoveryIds, setDismissedRecoveryIds] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [refreshError, setRefreshError] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmingPaymentId, setConfirmingPaymentId] = useState<string | null>(null);
  const [paymentConfirmation, setPaymentConfirmation] = useState<Order | null>(null);
  const paymentConfirmationRef = useRef<HTMLElement>(null);
  useModalAccessibility(Boolean(paymentConfirmation), paymentConfirmationRef, () => setPaymentConfirmation(null), !confirmingPaymentId);
  const [notifyOrderId, setNotifyOrderId] = useState<string | null>(null);
  const [manualOrderOpen, setManualOrderOpen] = useState(false);
  const [stockLocations, setStockLocations] = useState<StockLocation[]>([]);
  const [locationBalances, setLocationBalances] = useState<ProductLocationStock[]>([]);
  const [manualLocationId, setManualLocationId] = useState('');
  const manualAttempts = useRef(new Map<string, string>());
  const manualInFlight = useRef(false);
  const manualSession = useRef(0);
  const activeStore = useRef(settings.id);
  activeStore.current = settings.id;
  const [manualLocationsLoading, setManualLocationsLoading] = useState(false);
  const [manualOrderMode, setManualOrderMode] = useState<ManualOrderMode>('quick');
  const [manualOrder, setManualOrder] = useState<Omit<ManualOrderInput, 'items'>>(newManualOrder);
  const [manualItems, setManualItems] = useState<ManualOrderItemInput[]>([]);
  const [manualProductId, setManualProductId] = useState('');
  const [manualQuantityDraft, setManualQuantityDraft] = useState(1);
  const [manualSaving, setManualSaving] = useState(false);
  const manualDialogRef=useRef<HTMLFormElement>(null);
  useModalAccessibility(manualOrderOpen,manualDialogRef,()=>setManualOrderOpen(false),!manualSaving);
  const [manualPixView, setManualPixView] = useState<ManualPixView | null>(null);
  const [manualPixQrCode, setManualPixQrCode] = useState('');
  const [manualPixQrCodeError, setManualPixQrCodeError] = useState('');
  const [paymentPixView, setPaymentPixView] = useState<ManualPixView | null>(null);
  const [paymentPixQrCode, setPaymentPixQrCode] = useState('');
  const [paymentPixQrCodeError, setPaymentPixQrCodeError] = useState('');
  const [sharingPix, setSharingPix] = useState(false);
  const manualPixRef = useRef<HTMLElement>(null);
  const paymentPixRef = useRef<HTMLElement>(null);
  useModalAccessibility(!!manualPixView, manualPixRef, () => setManualPixView(null), !sharingPix);
  useModalAccessibility(!!paymentPixView, paymentPixRef, () => setPaymentPixView(null), !sharingPix);
  const [detailsOrderId, setDetailsOrderId] = useState<string | null>(null);
  const [detailsSaving, setDetailsSaving] = useState(false);
  const [manualPixPreviewQrCode, setManualPixPreviewQrCode] = useState('');
  const [manualPixPreviewQrCodeError, setManualPixPreviewQrCodeError] = useState('');
  const [manualPixChargeNow, setManualPixChargeNow] = useState(false);
  const [manualPixCopied, setManualPixCopied] = useState(false);
  const [manualFormError, setManualFormError] = useState('');
  const [manualWhatsappOpen, setManualWhatsappOpen] = useState(false);
  const [manualMoreOptionsOpen, setManualMoreOptionsOpen] = useState(false);
  const [savedFilters, setSavedFilters] = useState<SavedOrderFilter[]>([]);
  const [saveFilterName, setSaveFilterName] = useState('');
  const [showSaveFilter, setShowSaveFilter] = useState(false);
  const refreshingRef = useRef(false);
  const rowsRef = useRef<Record<string, HTMLElement | null>>({});
  const mobileRowsRef = useRef<Record<string, HTMLElement | null>>({});
  const highlightedOrderId = searchParams.get('highlight') || '';
  const recoveryStorageKey = `foodweb:orders-recovery-dismissed:${settings.id}`;
  const savedFiltersStorageKey = `foodweb:orders-filters:${settings.id}`;
  const reportManualError = (message: string) => {
    setManualFormError(message);
    showToast(`Pedido avulso não salvo: ${message}`, 'error');
  };
  useEffect(() => {
    ++manualSession.current;
    manualAttempts.current.clear();
    setManualOrderOpen(false);
    setManualWhatsappOpen(false);
    setManualMoreOptionsOpen(false);
    setManualLocationId('');
    setStockLocations([]);
    setLocationBalances([]);
    return () => { ++manualSession.current; };
  }, [settings.id]);
  const productAtLocation = (product: (typeof products)[number], balances = locationBalances) => {
    const balance = balances.find(row => row.product_id === product.id && row.location_id === manualLocationId);
    return { ...product, stockQuantity: Number(balance?.stock_quantity || 0), stockReservedQuantity: Number(balance?.stock_reserved_quantity || 0) };
  };
  const manualStockLabel = (product: (typeof products)[number]) => !product.trackStock ? 'sem controle de estoque'
    : manualLocationsLoading ? 'consultando saldo…' : `${Number(productAtLocation(product).stockQuantity || 0) - Number(productAtLocation(product).stockReservedQuantity || 0)} disponíveis no ponto`;

  useEffect(() => {
    let cancelled = false;
    if (!manualPixView?.payload) {
      setManualPixQrCode('');
      setManualPixQrCodeError('');
      return () => { cancelled = true; };
    }
    setManualPixQrCodeError('');
    void QRCode.toDataURL(manualPixView.payload, { errorCorrectionLevel: 'M', margin: 2, width: 360 })
      .then((dataUrl) => { if (!cancelled) setManualPixQrCode(dataUrl); })
      .catch(() => { if (!cancelled) { setManualPixQrCode(''); setManualPixQrCodeError('O QR Code não pôde ser desenhado neste aparelho. Use o PIX Copia e Cola abaixo.'); } });
    return () => { cancelled = true; };
  }, [manualPixView?.payload]);

  useEffect(() => {
    let cancelled = false;
    if (!paymentPixView?.payload) {
      setPaymentPixQrCode('');
      setPaymentPixQrCodeError('');
      return () => { cancelled = true; };
    }
    setPaymentPixQrCodeError('');
    void QRCode.toDataURL(paymentPixView.payload, { errorCorrectionLevel: 'M', margin: 2, width: 420 })
      .then((dataUrl) => { if (!cancelled) setPaymentPixQrCode(dataUrl); })
      .catch(() => { if (!cancelled) { setPaymentPixQrCode(''); setPaymentPixQrCodeError('O QR Code não pôde ser desenhado neste aparelho. Use o PIX Copia e Cola abaixo.'); } });
    return () => { cancelled = true; };
  }, [paymentPixView?.payload]);

  // Itens indisponíveis também aparecem para que o administrador possa
  // registrá-los como encomenda futura. A validação abaixo impede salvar sem
  // agendamento quando ainda não há disponibilidade.
  const manualProducts = useMemo(() => products.filter((product) => product.active), [products]);
  const manualSubtotal = useMemo(() => roundMoney(manualItems.reduce((sum, item) => {
    const product = products.find((current) => current.id === item.productId);
    if (!product) return sum;
    const optionsTotal = item.options.reduce((optionSum, option) => {
      const group = product.optionGroups.find((current) => current.id === option.groupId);
      const choice = group?.items.find((current) => current.id === option.itemId);
      return optionSum + (choice?.priceDelta || 0) * option.quantity;
    }, 0);
    return sum + ((product.promotionalPrice ?? product.price) + optionsTotal) * item.quantity;
  }, 0)), [manualItems, products]);

  const manualUnavailableItem = useMemo(() => manualItems.map((item) => {
    const product = products.find((current) => current.id === item.productId);
    if (!product) return null;
    const unavailable = productNeedsFutureScheduling(productAtLocation(product), item.quantity);
    return unavailable ? { item, product } : null;
  }).find(Boolean) || null, [manualItems, products, locationBalances, manualLocationId]);
  const alternateStocks = useMemo(() => manualUnavailableItem ? stockLocations.filter((location) =>
    location.id !== manualLocationId && location.active
    && manualItems.every((item) => {
      const product = products.find((candidate) => candidate.id === item.productId);
      if (!product) return false;
      const balance = locationBalances.find((row) => row.product_id === item.productId && row.location_id === location.id);
      return !productNeedsFutureScheduling({ ...product, stockQuantity: Number(balance?.stock_quantity || 0), stockReservedQuantity: Number(balance?.stock_reserved_quantity || 0) }, item.quantity);
    })
  ) : [], [manualUnavailableItem, stockLocations, manualLocationId, manualItems, products, locationBalances]);

  const manualPixPreview = useMemo(() => {
    if (!manualPixChargeNow || manualOrder.paymentMethod !== 'pix') return { payload: '', error: '' };
    if (manualSubtotal <= 0) return { payload: '', error: 'Adicione pelo menos um produto para calcular e gerar o PIX com valor.' };
    try {
      return {
        payload: buildPixPayloadWithAmount({
          receiptMode: settings.pixReceiptMode,
          copyPaste: settings.pixCopyPaste,
          key: settings.pixKey,
          receiver: settings.pixReceiver,
          city: settings.city || 'Linhares',
          amount: manualSubtotal,
          txid: 'PEDAVULSO',
        }),
        error: '',
      };
    } catch (error) {
      return { payload: '', error: error instanceof Error ? error.message : 'Configure a chave PIX ou um PIX Copia e Cola estático válido nas configurações da loja.' };
    }
  }, [manualOrder.paymentMethod, manualPixChargeNow, manualSubtotal, settings.city, settings.pixCopyPaste, settings.pixKey, settings.pixReceiver, settings.pixReceiptMode]);
  const manualPixPreviewPayload = manualPixPreview.payload;

  useEffect(() => {
    let cancelled = false;
    if (!manualPixPreviewPayload) {
      setManualPixPreviewQrCode('');
      setManualPixPreviewQrCodeError('');
      return () => { cancelled = true; };
    }
    setManualPixPreviewQrCodeError('');
    void QRCode.toDataURL(manualPixPreviewPayload, { errorCorrectionLevel: 'M', margin: 2, width: 280 })
      .then((dataUrl) => { if (!cancelled) setManualPixPreviewQrCode(dataUrl); })
      .catch(() => { if (!cancelled) { setManualPixPreviewQrCode(''); setManualPixPreviewQrCodeError('O QR Code não pôde ser desenhado neste aparelho. Use o PIX Copia e Cola.'); } });
    return () => { cancelled = true; };
  }, [manualPixPreviewPayload]);

  const knownWhatsappCustomers = useMemo<KnownCustomerRef[]>(() => {
    const map = new Map<string, KnownCustomerRef>();
    for (const order of orders) {
      const digits = normalizeWhatsappPhone(order.customerPhone);
      const name = order.customerName?.trim();
      if (!name || name === 'Venda anônima' || name === 'Cliente balcão') continue;
      const key = digits || name.toLocaleLowerCase('pt-BR');
      if (!map.has(key)) {
        map.set(key, { name, phone: order.customerPhone || undefined });
      }
    }
    return [...map.values()];
  }, [orders]);

  const openManualOrder = (startWithWhatsapp = false) => {
    const session = ++manualSession.current;
    const storeId = settings.id;
    manualAttempts.current.clear();
    setManualLocationsLoading(true);
    setStockLocations([]);
    setLocationBalances([]);
    void stockLocationsApi.list(settings.id).then(([locations, balances]) => {
      if (session !== manualSession.current || activeStore.current !== storeId) return;
      const active = locations.filter(location => location.active);
      setStockLocations(active);
      setLocationBalances(balances);
      setManualLocationId(current => active.some(location => location.id === current) ? current : active.find(location => location.is_default)?.id || active[0]?.id || '');
    }).catch(() => { if (session === manualSession.current) reportManualError('Não foi possível carregar os estoques. Feche e abra o lançamento para tentar novamente.'); })
      .finally(() => { if (session === manualSession.current) setManualLocationsLoading(false); });

    setManualOrder(newManualOrder());
    setManualOrderMode(startWithWhatsapp ? 'scheduled' : 'quick');
    if (startWithWhatsapp) {
      setManualOrder((current) => ({ ...current, customerName: '', source: 'whatsapp', status: 'received', received: false }));
      setManualPixChargeNow(false);
    } else {
      setManualPixChargeNow(true);
    }
    setManualItems([]);
    setManualProductId(manualProducts[0]?.id || '');
    setManualQuantityDraft(1);
    setManualFormError('');
    setManualWhatsappOpen(startWithWhatsapp);
    setManualMoreOptionsOpen(startWithWhatsapp);
    setManualOrderOpen(true);
  };

  const applyWhatsappOrder = (parsed: WhatsAppOrderImportApplyPayload) => {
    const deliveryRequestedWithoutConfig = parsed.fulfillment === 'delivery' && !settings.deliveryEnabled;
    const fulfillment: ManualOrderInput['fulfillment'] =
      parsed.fulfillment === 'delivery' && settings.deliveryEnabled ? 'delivery' : 'pickup';

    const consolidatedItems = new Map<string, ManualOrderItemInput>();
    for (const item of parsed.matchedItems) {
      if (!item.productId) continue;
      const existing = consolidatedItems.get(item.productId);
      if (existing) {
        existing.quantity = Math.min(99, existing.quantity + item.quantity);
      } else {
        consolidatedItems.set(item.productId, {
          productId: item.productId,
          quantity: Math.max(1, Math.min(99, item.quantity)),
          options: item.options,
        });
      }
    }

    const extraDeliveryNote = deliveryRequestedWithoutConfig
      ? 'Cliente pediu entrega, mas o delivery está desativado nas configurações.'
      : '';
    const finalNotes = [parsed.compiledNotes, extraDeliveryNote].filter(Boolean).join('\n').slice(0, 500);

    setManualOrderMode('scheduled');
    setManualPixChargeNow(false);
    setManualItems([...consolidatedItems.values()]);
    setManualOrder((current) => ({
      ...current,
      customerName: parsed.customerName?.trim() || 'Cliente WhatsApp',
      customerPhone: parsed.customerPhone || '',
      fulfillment,
      source: 'whatsapp',
      paymentMethod: parsed.paymentMethod || current.paymentMethod || 'pix',
      status: 'received',
      received: false,
      notes: finalNotes,
    }));
    setManualWhatsappOpen(false);
    setManualMoreOptionsOpen(true);
    setManualFormError(
      deliveryRequestedWithoutConfig
        ? 'O cliente pediu entrega, mas o delivery está desativado nesta loja. Selecionamos Retirada para você revisar.'
        : '',
    );
    showToast('Dados do WhatsApp preenchidos! Confira e toque em Registrar pedido.', 'success');
  };

  const changeManualOrderMode = (mode: ManualOrderMode) => {
    setManualOrderMode(mode);
    setManualFormError('');
    if (mode === 'quick') {
      setManualOrder((current) => ({ ...current, customerName: 'Venda anônima', customerPhone: '', fulfillment: 'pickup', scheduledFor: undefined, source: 'counter', status: 'delivered', received: false, notes: '' }));
      setManualPixChargeNow(manualOrder.paymentMethod === 'pix');
      return;
    }
    setManualOrder((current) => ({ ...current, customerName: current.customerName === 'Venda anônima' ? '' : current.customerName, status: 'received', received: false }));
    setManualPixChargeNow(false);
  };

  const addManualProduct = () => {
    if (!manualProductId || manualItems.some((item) => item.productId === manualProductId)) return;
    const quantity = Math.max(1, Math.min(99, Number(manualQuantityDraft) || 1));
    const product = manualProducts.find((current) => current.id === manualProductId);
    setManualItems((items) => [...items, { productId: manualProductId, quantity, options: [] }]);
    // A venda rápida mantém o status escolhido (Entregue por padrão).
    // A sugestão do produto só se aplica a encomendas, que ainda terão preparo.
    if (manualOrderMode === 'scheduled' && !manualItems.length && product?.defaultOrderStatus) {
      setManualOrder((current) => ({ ...current, status: product.defaultOrderStatus!, received: product.defaultOrderStatus === 'cancelled' ? false : current.received }));
    }
    setManualProductId('');
    setManualQuantityDraft(1);
  };

  const scheduleManualRestock = () => {
    setManualFormError('');
    setManualOrderMode('scheduled');
    setManualPixChargeNow(false);
    setManualOrder((current) => ({ ...current, customerName: current.customerName === 'Venda anônima' ? '' : current.customerName, status: 'received', received: false, scheduledFor: localDateTimeInputValue(current.fulfillment === 'delivery' ? nextDeliveryWindow(settings.deliveryStartTime) : tomorrowStart()) }));
  };

  const updateManualItem = (productId: string, patch: Partial<ManualOrderItemInput>) => {
    setManualItems((items) => items.map((item) => item.productId === productId ? { ...item, ...patch } : item));
  };

  const updateManualOptionGroup = (productId: string, groupId: string, itemIds: string[]) => {
    const group = products.find((product) => product.id === productId)?.optionGroups.find((current) => current.id === groupId);
    const selectedIds = [...new Set(itemIds)].slice(0, group?.maxChoices ?? itemIds.length);
    setManualItems((items) => items.map((item) => item.productId === productId ? {
      ...item,
      options: [
        ...item.options.filter((option) => option.groupId !== groupId),
        ...selectedIds.map((itemId) => ({ groupId, itemId, quantity: 1 })),
      ],
    } : item));
  };

  const saveManualOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (manualInFlight.current || manualLocationsLoading) return;
    const customerName = manualOrderMode === 'quick' ? 'Venda anônima' : manualOrder.customerName.trim();
    if (!customerName || !manualItems.length) return;
    if (!manualLocationId) { reportManualError('Selecione um estoque para registrar esta venda.'); return; }
    if (manualOrder.status === 'cancelled' && manualOrder.received) return;
    if (manualOrder.fulfillment === 'delivery' && !settings.deliveryEnabled) {
      reportManualError('O delivery está desativado nas configurações da loja. Selecione retirada ou ative o delivery.');
      return;
    }
    const scheduledAt = manualOrder.scheduledFor ? new Date(manualOrder.scheduledFor) : null;
    if (scheduledAt && (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) {
      reportManualError('Escolha um horário futuro para agendar o pedido.');
      return;
    }
    if (manualOrder.fulfillment === 'delivery' && settings.deliveryStartTime) {
      const [startHour, startMinute] = settings.deliveryStartTime.split(':').map(Number);
      const deliveryAt = scheduledAt ?? new Date();
      if (deliveryAt.getHours() * 60 + deliveryAt.getMinutes() < startHour * 60 + startMinute) {
        reportManualError(`As entregas começam às ${settings.deliveryStartTime}. Selecione retirada ou escolha um horário de entrega a partir desse horário.`);
        return;
      }
    }
    for (const item of manualItems) {
      const product = products.find((current) => current.id === item.productId);
      if (!product) continue;
      const missingGroup = product.optionGroups.find((group) => group.active
        && group.items.filter((choice) => choice.active && item.options.some(
          (option) => option.groupId === group.id && option.itemId === choice.id,
        )).length < group.minChoices);
      if (missingGroup) {
        const availableChoices = missingGroup.items.filter((choice) => choice.active).length;
        reportManualError(availableChoices < missingGroup.minChoices
          ? `${product.name}: ative pelo menos ${missingGroup.minChoices} opção(ões) em “${missingGroup.name}” no cadastro do produto.`
          : `${product.name}: selecione pelo menos ${missingGroup.minChoices} opção(ões) em “${missingGroup.name}”.`);
        return;
      }
    }
    if (manualOrder.paymentMethod === 'pix' && manualPixChargeNow && !manualPixPreviewPayload) {
      reportManualError(manualPixPreview.error || 'Configure o PIX da loja antes de cobrar agora.');
      return;
    }
    setManualFormError('');
    manualInFlight.current = true;
    setManualSaving(true);
    const session = manualSession.current;
    const storeId = settings.id;
    const input = { ...manualOrder, customerName, items: manualItems, stockLocationId: manualLocationId };
    const intent = JSON.stringify([storeId, input]);
    try {
      let requestId = manualAttempts.current.get(intent);
      // An identical retry must reach the RPC even when its first response was
      // lost after committing the sale. Rechecking its own debit would block it.
      if (!requestId) {
        const [locations, balances] = await stockLocationsApi.list(storeId);
        if (session !== manualSession.current || activeStore.current !== storeId) return;
        setStockLocations(locations.filter(location => location.active));
        setLocationBalances(balances);
        const location = locations.find(location => location.id === manualLocationId && location.active);
        if (!location) throw new Error('O ponto selecionado não está mais disponível. Selecione outro ponto.');
        const missing = manualItems.find(item => {
          const product = products.find(candidate => candidate.id === item.productId);
          return !product || productNeedsFutureScheduling(productAtLocation(product, balances), item.quantity);
        });
        if (missing && (!scheduledAt || manualOrder.received || ['delivered', 'picked_up'].includes(manualOrder.status))) {
          const product = products.find(candidate => candidate.id === missing.productId);
          const available = product ? availableStock(productAtLocation(product, balances)) : 0;
          throw new Error(`${product?.name || 'Produto'}: ${Number.isFinite(available) ? available : 0} disponíveis em ${location.name}; solicitado: ${missing.quantity}. Atualize o estoque, escolha outro ponto ou agende uma encomenda a receber.`);
        }
        requestId = crypto.randomUUID();
        manualAttempts.current.set(intent, requestId);
      }
      const result = await trackInteraction('manual_order_create', () => createManualOrder({ ...input, requestId }), { storeId });
      if (session !== manualSession.current || activeStore.current !== storeId) return;
      setLastUpdatedAt(new Date());
      setManualOrderOpen(false);
      if (manualOrder.paymentMethod === 'pix' && manualPixChargeNow) {
        let payload = '';
        let pixError = '';
        try {
          payload = buildPixPayloadWithAmount({
            receiptMode: settings.pixReceiptMode,
            copyPaste: settings.pixCopyPaste,
            key: settings.pixKey,
            receiver: settings.pixReceiver,
            city: settings.city || 'Linhares',
            amount: result.total,
            txid: `PED${result.orderNumber}`,
          });
        } catch (error) {
          pixError = error instanceof Error ? error.message : 'Não foi possível gerar o PIX com valor.';
        }
        setPaymentLink(''); setPaymentLinkError('');
        setManualPixView({ orderId: result.orderId, orderNumber: result.orderNumber, total: result.total, payload, error: pixError || undefined });
        setManualPixCopied(false);
      }
    } catch (manualOrderError) {
      if (session === manualSession.current && activeStore.current === storeId) reportManualError(manualOrderError instanceof Error ? manualOrderError.message : 'Não foi possível lançar o pedido avulso.');
    } finally {
      manualInFlight.current = false;
      setManualSaving(false);
    }
  };

  const openPaymentPix = (order: Order) => {
    setPaymentLink(''); setPaymentLinkError('');
    if (order.paymentMethod !== 'pix') return;
    let payload = '';
    let pixError = '';
    try {
      payload = buildPixPayloadWithAmount({
        receiptMode: settings.pixReceiptMode,
        copyPaste: settings.pixCopyPaste,
        key: settings.pixKey,
        receiver: settings.pixReceiver,
        city: settings.city || 'Linhares',
        amount: order.total,
        txid: `PED${order.orderNumber}`,
      });
    } catch (error) {
      pixError = error instanceof Error ? error.message : 'Não foi possível gerar o PIX com valor.';
    }
    setPaymentPixView({ orderId: order.id, orderNumber: order.orderNumber, total: order.total, payload, error: pixError || undefined });
  };

  const [paymentLink, setPaymentLink] = useState('');
  const [paymentLinkError, setPaymentLinkError] = useState('');
  const paymentLinkRequest = useRef(0);
  useEffect(() => {
    paymentLinkRequest.current += 1;
    setPaymentLink(''); setPaymentLinkError(''); setSharingPix(false);
  }, [settings.id, manualPixView?.orderId, paymentPixView?.orderId]);
  const sharePaymentLink = async (view: ManualPixView) => {
    if (sharingPix) return;
    const request = ++paymentLinkRequest.current;
    setSharingPix(true); setPaymentLink(''); setPaymentLinkError('');
    try {
      const url = await createOrderPaymentLink(settings.id, view.orderId);
      if (request !== paymentLinkRequest.current) return;
      setPaymentLink(url);
      const share = { title: 'Pagamento Pix · VendeWeb', text: 'Abra para conferir o pedido e copiar o código Pix.', url };
      if (navigator.share) {
        try { await navigator.share(share); }
        catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) await copyText(url); }
      } else await copyText(url);
      showToast('Link de pagamento pronto. Compartilhe somente com quem vai pagar.', 'success');
    } catch (error) { if (request === paymentLinkRequest.current) setPaymentLinkError(error instanceof Error ? error.message : 'Não foi possível gerar o link.'); }
    finally { if (request === paymentLinkRequest.current) setSharingPix(false); }
  };
  const sharePix = async (view: ManualPixView, qrCode: string) => {
    if (!qrCode || sharingPix) return;
    setSharingPix(true);
    const text = `Pagamento PIX do pedido #${formatOrderNumber(view.orderNumber)}\nValor: ${currency.format(view.total)}\n\nPIX Copia e Cola:\n${view.payload}`;
    try {
      const result = await sharePixQrImage({
        dataUrl: qrCode,
        title: `PIX do pedido #${formatOrderNumber(view.orderNumber)}`,
        text,
        fileName: `pix-pedido-${formatOrderNumber(view.orderNumber)}.png`,
      });
      if (result === 'image') showToast('QR Code e instruções prontos para compartilhar.', 'success');
      else if (result === 'text') showToast('Compartilhamento de texto aberto; este aparelho não aceita imagem.', 'success');
      else {
        await copyText(text);
        showToast('PIX Copia e Cola copiado. O navegador não oferece compartilhamento.', 'success');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      try {
        await copyText(text);
        showToast('Compartilhamento cancelado; PIX Copia e Cola copiado.', 'success');
      } catch {
        showToast('Não foi possível compartilhar o QR Code.', 'error');
      }
    } finally {
      setSharingPix(false);
    }
  };

  const saveOrderDetails = async (input: Parameters<typeof updateOrderDetails>[1]) => {
    if (!detailsOrderId) return;
    setDetailsSaving(true);
    try {
      await updateOrderDetails(detailsOrderId, input);
      setLastUpdatedAt(new Date());
      showToast('Dados do pedido atualizados.', 'success');
    } catch (detailsError) {
      showToast(detailsError instanceof Error ? detailsError.message : 'Não foi possível editar o pedido.', 'error');
      throw detailsError;
    } finally {
      setDetailsSaving(false);
    }
  };

  const cancelOrderFromDetails = async (orderId: string) => {
    const cancelled = await changeStatus(orderId, 'cancelled');
    if (cancelled) {
      setLastUpdatedAt(new Date());
      showToast('Pedido cancelado e estoque reservado liberado.', 'success');
    }
    return cancelled;
  };

  const cancelOrderFromPaymentCard = async (orderId: string) => {
    const order = orders.find((current) => current.id === orderId);
    if (!order || !window.confirm(`Cancelar o pedido #${formatOrderNumber(order.orderNumber)}? O estoque reservado será liberado.`)) return;
    await cancelOrderFromDetails(orderId);
  };

  const refreshOrders = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      await reloadOrders({ silent: true });
      setLastUpdatedAt(new Date());
      setRefreshError('');
    } catch (refreshError) {
      console.error('Não foi possível atualizar os pedidos em segundo plano:', refreshError);
      setRefreshError('Falha ao atualizar pedidos. Os dados exibidos podem estar desatualizados.');
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [reloadOrders]);

  const kitchenStatusLock = useRef(false);
  const changeStatus = async (orderId: string, status: OrderStatus) => {
    setUpdatingId(orderId);
    try {
      await trackInteraction('order_status_update', () => updateOrderStatus(orderId, status), { storeId: settings.id });
      setLastUpdatedAt(new Date());
      return true;
    } catch (statusError) {
      showToast(statusError instanceof Error ? statusError.message : 'Não foi possível atualizar o pedido.', 'error');
      return false;
    } finally {
      setUpdatingId(null);
    }
  };

  const toggleOrderSelection = (orderId: string) => {
    setSelectedOrderIds((current) => current.includes(orderId)
      ? current.filter((id) => id !== orderId)
      : [...current, orderId]);
  };

  const setOrderStatusDraft = (order: Order, status: OrderStatus) => {
    setStatusDrafts((current) => {
      const next = { ...current };
      if (status === order.status) delete next[order.id];
      else next[order.id] = status;
      return next;
    });
    setSelectedOrderIds((current) => current.includes(order.id) ? current : [...current, order.id]);
  };

  const pendingStatusChanges = useMemo(() => selectedOrderIds
    .map((orderId) => {
      const order = orders.find((current) => current.id === orderId);
      const status = order ? statusDrafts[order.id] : undefined;
      return order && status && status !== order.status ? { orderId: order.id, status } : null;
    })
    .filter((item): item is { orderId: string; status: OrderStatus } => Boolean(item)), [orders, selectedOrderIds, statusDrafts]);

  const discardStatusDrafts = () => {
    setStatusDrafts({});
    setSelectedOrderIds([]);
    setBatchFailures([]);
  };

  const saveStatusBatch = async () => {
    if (!pendingStatusChanges.length || batchSaving) return;
    setBatchSaving(true);
    setBatchFailures([]);
    try {
      await trackInteraction('order_status_batch_update', () => updateOrderStatuses(pendingStatusChanges), { storeId: settings.id });
      const count = pendingStatusChanges.length;
      setStatusDrafts({});
      setSelectedOrderIds([]);
      setLastUpdatedAt(new Date());
      showToast(`${count} ${count === 1 ? 'pedido atualizado' : 'pedidos atualizados'} com sucesso.`, 'success');
    } catch (batchError) {
      if (batchError instanceof BatchOrderStatusError) {
        const succeeded = new Set(batchError.succeededIds);
        setSelectedOrderIds((current) => current.filter((id) => !succeeded.has(id)));
        setStatusDrafts((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !succeeded.has(id))));
        setBatchFailures(batchError.failures.map((item) => {
          const order = orders.find((o) => o.id === item.orderId);
          return { ...item, orderNumber: order?.orderNumber, customerName: order?.customerName };
        }));
        void reloadOrders({ silent: true });
        showToast(
          batchError.succeededIds.length > 0
            ? `${batchError.succeededIds.length} pedido(s) válido(s) atualizado(s); ${batchError.failures.length} impedido(s) por regra.`
            : batchError.message,
          'error',
        );
      } else {
        void refreshOrders();
        showToast(batchError instanceof Error ? batchError.message : 'Não foi possível salvar os status selecionados.', 'error');
      }
    } finally {
      setBatchSaving(false);
    }
  };

  useEffect(() => {
    // Limpa seleções de pedidos que saíram do resultado ou já foram
    // atualizados por outra ação para não manter um rodapé obsoleto.
    const availableIds = new Set(orders.map((order) => order.id));
    setSelectedOrderIds((current) => current.filter((id) => availableIds.has(id)));
    setStatusDrafts((current) => Object.fromEntries(Object.entries(current).filter(([id]) => availableIds.has(id))));
  }, [orders]);

  const changeStatusWithCustomerDraft = async (order: Order, status: OrderStatus) => {
    if (order.status === status) return;
    const changed = await changeStatus(order.id, status);
    if (changed && notifyKitchenStatus && order.customerPhone) setNotifyOrderId(order.id);
  };

  const operationalStatuses = (order: Order) => statusOptions.filter((option) => order.deliveryType === 'delivery'
    ? option.value !== 'picked_up'
    : option.value !== 'out_for_delivery');

  const nextOperationalStatus = (order: Order): OrderStatus | undefined => {
    switch (order.status) {
      case 'received': return 'confirmed';
      case 'confirmed': return 'preparing';
      case 'preparing': return 'ready';
      case 'ready': return order.deliveryType === 'delivery' ? 'out_for_delivery' : 'picked_up';
      case 'out_for_delivery': return order.deliveryType === 'delivery' ? 'delivered' : undefined;
      default: return undefined;
    }
  };

  const changeKitchenStatus = async (order: Order, status: OrderStatus) => {
    if (prioritizeKitchen && kitchenStatusLock.current) return;
    if (prioritizeKitchen) kitchenStatusLock.current = true;
    try {
      if (status === 'cancelled') await changeStatus(order.id, status);
      else await changeStatusWithCustomerDraft(order, status);
    } finally {
      if (prioritizeKitchen) kitchenStatusLock.current = false;
    }
  };

  const returnReceipt=async(order:Order)=>{
    if(!window.confirm(`Voltar o pedido #${formatOrderNumber(order.orderNumber)} para A receber? O lançamento financeiro ficará pendente. A entrega e o estoque não serão alterados.`))return;
    try{await returnReceiptToReceivable(order.id);showToast('Pedido e lançamento financeiro voltaram para A receber.','success');}
    catch{showToast('Não foi possível confirmar a reversão. Atualize os pedidos antes de tentar novamente.','error');}
  };
  const confirmPayment = async (order: Order) => {
    if (confirmingPaymentId) return;
    const orderId = order.id;
    const alreadyDelivered = order.status === 'delivered' || order.status === 'picked_up';
    setConfirmingPaymentId(orderId);
    try {
      await trackInteraction('order_payment_confirm', () => confirmOrderPayment(orderId), { storeId: settings.id });
      setPaymentConfirmation(null);
      showToast(alreadyDelivered ? 'Recebimento confirmado. A entrega ou retirada permanece concluída.' : 'Recebimento confirmado. Entrega ou retirada deve ser concluída separadamente no pedido.', 'success');
      setLastUpdatedAt(new Date());
    } catch {
      setPaymentConfirmation(null);
      showToast('Não foi possível confirmar o resultado do recebimento. Atualize os pedidos antes de tentar novamente. O status operacional não foi alterado por esta ação.', 'error');
    } finally {
      setConfirmingPaymentId(null);
    }
  };

  const markDeliveredToPay = async (order: Order) => {
    if (!window.confirm(`Pedido #${formatOrderNumber(order.orderNumber)} · ${order.customerName}\n\nConfirmar que os produtos já foram entregues e que ${currency.format(order.total)} ainda está a pagar? A baixa física será feita no estoque do pedido. Nenhum recebimento será registrado.`)) return;
    const completed = await changeStatus(order.id, 'delivered');
    if (completed) showToast('Entregue · A pagar: estoque baixado e recebimento pendente.', 'success');
  };

  useEffect(() => { if (!loading && !lastUpdatedAt) setLastUpdatedAt(new Date()); }, [loading, lastUpdatedAt]);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(recoveryStorageKey);
      const parsed = stored ? JSON.parse(stored) : [];
      setDismissedRecoveryIds(Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : []);
    } catch {
      setDismissedRecoveryIds([]);
    }
  }, [recoveryStorageKey]);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(savedFiltersStorageKey);
      const parsed = stored ? JSON.parse(stored) : [];
      setSavedFilters(Array.isArray(parsed) ? parsed.filter((item): item is SavedOrderFilter => Boolean(item && typeof item.id === 'string' && typeof item.name === 'string')).slice(0, 8) : []);
    } catch {
      setSavedFilters([]);
    }
  }, [savedFiltersStorageKey]);
  useEffect(() => {
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshOrders(); }, 15000);
    const onFocus = () => void refreshOrders();
    const onVisibility = () => { if (document.visibilityState === 'visible') void refreshOrders(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisibility); };
  }, [refreshOrders]);
  useEffect(() => { const interval = window.setInterval(() => setNowTick(Date.now()), 60_000); return () => window.clearInterval(interval); }, []);

  const scheduledCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of orders) {
      // A agenda serve apenas a operação ativa; pedidos entregues/cancelados
      // continuam acessíveis no histórico, mas não poluem a contagem do dia.
      if (!order.scheduledFor || isHistoryOrder(order)) continue;
      const date = new Date(order.scheduledFor);
      if (!Number.isFinite(date.getTime())) continue;
      const key = dateKey(date);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [orders]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const gridStart = new Date(firstDay);
    gridStart.setDate(firstDay.getDate() - firstDay.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      return { date, key: dateKey(date), inMonth: date.getMonth() === calendarMonth.getMonth(), count: scheduledCounts.get(dateKey(date)) || 0 };
    });
  }, [calendarMonth, scheduledCounts]);

  const filtered = useMemo(() => {
    const term = query.toLowerCase().trim();
    const list = orders.filter((order) => {
      const searchable = `${order.customerName} ${order.customerPhone ?? ''} ${order.customerInstagram ?? ''} ${order.acquisitionSource ?? ''} ${order.id} ${order.orderNumber}`.toLowerCase();
      return (!term || searchable.includes(term))
        && (statusFilter === 'all' || order.status === statusFilter)
        && (paymentFilter === 'all' || order.paymentStatus === paymentFilter)
        && (!scheduledDateFilter || (!isHistoryOrder(order) && order.scheduledFor && dateKey(new Date(order.scheduledFor)) === scheduledDateFilter));
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (sortBy === 'total_desc') return b.total - a.total;
      if (sortBy === 'total_asc') return a.total - b.total;
      if (sortBy === 'customer_asc') return a.customerName.localeCompare(b.customerName, 'pt-BR');
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [orders, paymentFilter, query, scheduledDateFilter, statusFilter, sortBy]);

  const activeOrders = useMemo(() => filtered.filter((order) => !isHistoryOrder(order)), [filtered]);
  const pendingOrders = useMemo(() => activeOrders.filter((order) => order.paymentStatus !== 'paid'), [activeOrders]);
  const scheduleZone=settings.openingSchedule.timezone||'America/Sao_Paulo';
  const scheduleInfo=(order:Order)=>orderSchedulePresentation(order,nowTick,scheduleZone);
  const futureOrders=useMemo(()=>activeOrders.filter(order=>order.paymentStatus==='paid'&&orderSchedulePresentation(order,nowTick,scheduleZone)?.future).sort((a,b)=>new Date(a.scheduledFor!).getTime()-new Date(b.scheduledFor!).getTime()),[activeOrders,nowTick,scheduleZone]);
  const processingOrders = useMemo(() => activeOrders.filter((order) => order.paymentStatus === 'paid'&&!orderSchedulePresentation(order,nowTick,scheduleZone)?.future), [activeOrders,nowTick,scheduleZone]);
  const [futureOpen,setFutureOpen]=useState(false);
  useEffect(()=>{if(scheduledDateFilter||query.trim()||futureOrders.some(o=>o.id===highlightedOrderId))setFutureOpen(true);},[scheduledDateFilter,query,highlightedOrderId,futureOrders]);
  const workCounts = useMemo(() => ({
    payment: orders.filter(needsPaymentReview).length,
    fulfillment: orders.filter(order => !isHistoryOrder(order) && order.paymentStatus === 'paid' && !orderSchedulePresentation(order, nowTick, scheduleZone)?.future).length,
    scheduled: orders.filter(order => !isHistoryOrder(order) && order.paymentStatus === 'paid' && Boolean(order.scheduledFor) && orderSchedulePresentation(order, nowTick, scheduleZone)?.future).length,
  }), [orders, nowTick, scheduleZone]);
  const focusWorkQueue = (id: string) => {
    setQuery(''); setStatusFilter('all'); setPaymentFilter('all'); setScheduledDateFilter(null);
    if (id === 'orders-scheduled') setFutureOpen(true);
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
  useEffect(()=>{
    if (queue !== 'kitchen' || kitchenEnabled) return;
    const params=new URLSearchParams(searchParams);params.delete('queue');setSearchParams(params,{replace:true});
  },[queue,kitchenEnabled,searchParams,setSearchParams]);
  const selectQueue=(next:string|null)=>{
    const params=new URLSearchParams(searchParams);
    if(next)params.set('queue',next);else params.delete('queue');
    setSearchParams(params);
    setQuery('');setStatusFilter('all');setPaymentFilter('all');setScheduledDateFilter(null);
    if(next==='scheduled')setFutureOpen(true);
  };
  const historyOrders = useMemo(() => filtered.filter((order) => isHistoryOrder(order)), [filtered]);
  const overdueOrders = useMemo(() => orders.filter((order) => {
    if (isHistoryOrder(order) || !order.scheduledFor) return false;
    const scheduledAt = new Date(order.scheduledFor).getTime();
    return Number.isFinite(scheduledAt) && scheduledAt < nowTick;
  }).sort((a, b) => new Date(a.scheduledFor || 0).getTime() - new Date(b.scheduledFor || 0).getTime()), [nowTick, orders]);

  useEffect(() => {
    // Se o operador escolheu um status terminal, abrir o histórico torna o
    // resultado do filtro imediatamente visível, inclusive no celular.
    if (statusFilter !== 'all' && historyStatuses.has(statusFilter)) setHistoryOpen(true);
  }, [statusFilter]);

  useEffect(() => {
    // Uma busca que só encontra pedidos arquivados não deve parecer vazia.
    if (query.trim() && !activeOrders.length && historyOrders.length) setHistoryOpen(true);
  }, [activeOrders.length, historyOrders.length, query]);

  const awaitingPaymentOrders = useMemo(() => orders
    .filter((order) => needsPaymentReview(order) && (!scheduledDateFilter || (order.scheduledFor && dateKey(new Date(order.scheduledFor)) === scheduledDateFilter)))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()), [orders, scheduledDateFilter]);
  const detailsOrder = detailsOrderId ? orders.find((order) => order.id === detailsOrderId) || null : null;
  const scheduledFilterLabel = scheduledDateFilter ? formatCalendarDate(scheduledDateFilter) : '';

  const moveCalendarMonth = (offset: number) => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  const clearScheduledFilter = () => setScheduledDateFilter(null);

  const saveCurrentFilter = () => {
    const name = saveFilterName.trim();
    if (!name) {
      showToast('Dê um nome para salvar este filtro.', 'error');
      return;
    }
    const filter: SavedOrderFilter = { id: `${Date.now()}`, name, query, status: statusFilter, payment: paymentFilter, sort: sortBy, scheduledDate: scheduledDateFilter };
    setSavedFilters((current) => {
      const next = [filter, ...current.filter((item) => item.name.toLocaleLowerCase('pt-BR') !== name.toLocaleLowerCase('pt-BR'))].slice(0, 8);
      try { window.localStorage.setItem(savedFiltersStorageKey, JSON.stringify(next)); } catch { /* filtros continuam disponíveis nesta sessão */ }
      return next;
    });
    setSaveFilterName('');
    setShowSaveFilter(false);
    showToast('Filtro salvo neste aparelho.', 'success');
  };

  const applySavedFilter = (filter: SavedOrderFilter) => {
    setQuery(filter.query || '');
    setStatusFilter(filter.status || 'all');
    setPaymentFilter(filter.payment || 'all');
    setSortBy(filter.sort || 'newest');
    setScheduledDateFilter(filter.scheduledDate || null);
  };

  const removeSavedFilter = (id: string) => {
    setSavedFilters((current) => {
      const next = current.filter((item) => item.id !== id);
      try { window.localStorage.setItem(savedFiltersStorageKey, JSON.stringify(next)); } catch { /* armazenamento local pode estar bloqueado */ }
      return next;
    });
  };

  const exportFilteredOrders = () => {
    if (!filtered.length) {
      showToast('Não há pedidos neste filtro para exportar.', 'error');
      return;
    }
    downloadCsv(`pedidos-${dateKey(new Date())}`, ['Pedido', 'Criado em', 'Cliente', 'Telefone', 'Origem', 'Entrega', 'Agendamento', 'Pagamento', 'Status', 'Total', 'Produtos'], filtered.map((order) => [
      `#${formatOrderNumber(order.orderNumber)}`,
      formatDateTimeBR(order.createdAt),
      order.customerName,
      order.customerPhone || '',
      order.source ? orderSourceLabel[order.source] : 'Site',
      order.deliveryType === 'delivery' ? 'Delivery' : 'Retirada',
      order.scheduledFor ? formatDateTimeBR(order.scheduledFor) : '',
      paymentLabel[order.paymentMethod],
      statusLabel[order.status],
      currency.format(order.total),
      order.items?.map((item) => `${item.quantity}x ${item.productName}`).join(' | ') || '',
    ]));
    showToast(`${filtered.length} pedido${filtered.length === 1 ? '' : 's'} exportado${filtered.length === 1 ? '' : 's'}.`, 'success');
  };

  const recoveryOrders = useMemo(() => {
    const now = Date.now();
    return orders.filter((order) => {
      const age = now - new Date(order.createdAt).getTime();
      return settings.salesRecoveryEnabled && !dismissedRecoveryIds.includes(order.id) && Boolean(order.customerPhone) && order.status === 'received' && !order.whatsappClickedAt && age >= settings.salesRecoveryMinutes * 60_000 && age <= (settings.salesRecoveryWindowHours ?? 48) * 60 * 60_000;
    }).slice(0, 12);
  }, [dismissedRecoveryIds, orders, settings.salesRecoveryEnabled, settings.salesRecoveryMinutes, settings.salesRecoveryWindowHours]);

  const dismissRecoveryOrder = (orderId: string) => {
    setDismissedRecoveryIds((current) => {
      const next = [...new Set([...current, orderId])];
      try { window.localStorage.setItem(recoveryStorageKey, JSON.stringify(next)); } catch { /* armazenamento local pode estar bloqueado */ }
      return next;
    });
  };

  const customers = useMemo<CustomerSummary[]>(() => {
    const map = new Map<string, CustomerSummary>();
    for (const order of orders) {
      const key = normalizeWhatsappPhone(order.customerPhone);
      if (!key || order.status === 'cancelled') continue;
      const current = map.get(key);
      if (!current) {
        map.set(key, { key, name: order.customerName, phone: order.customerPhone || key, orders: 1, total: order.total, lastAt: order.createdAt });
      } else {
        current.orders += 1;
        current.total += order.total;
        if (new Date(order.createdAt).getTime() > new Date(current.lastAt).getTime()) { current.lastAt = order.createdAt; current.name = order.customerName; }
      }
    }
    return [...map.values()].sort((a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime()).slice(0, 20);
  }, [orders]);

  const comeBackCustomers = useMemo(() => customers.filter((customer) => (Date.now() - new Date(customer.lastAt).getTime()) >= (settings.crmComeBackDays ?? 21) * 86_400_000), [customers, settings.crmComeBackDays]);

  const kdsOrders = useMemo(() => {
    const current = orders.filter(order => kdsStatuses.includes(order.status));
    if (!prioritizeKitchen) return current;
    const deadlines = new Map(overdueOrders.map((order, index) => [order.id, index]));
    const rank = (order: Order) => deadlines.get(order.id) ?? overdueOrders.length;
    return current.sort((a, b) => rank(a) - rank(b));
  }, [orders, overdueOrders, prioritizeKitchen]);
  const overdueIds = new Set(overdueOrders.map(order => order.id));

  useEffect(() => {
    if (!highlightedOrderId) return;
    const highlightedOrder = orders.find((order) => order.id === highlightedOrderId);
    if (!highlightedOrder) return;
    setQuery(''); setStatusFilter('all');
    if (isHistoryOrder(highlightedOrder)) setHistoryOpen(true);
    const timer = window.setTimeout(() => {
      const visible = [rowsRef.current[highlightedOrderId], mobileRowsRef.current[highlightedOrderId]].find((node) => node && node.getClientRects().length > 0);
      visible?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [highlightedOrderId, orders]);

  const whatsappButton = (order: Order, kind: 'status' | 'recovery') => (
    <button type="button" className={`order-whatsapp-action-v061 ${kind === 'status' && notifyOrderId === order.id ? 'is-recommended-v063' : ''}`} disabled={!order.customerPhone} onClick={() => { openCustomerWhatsapp(order.customerPhone, kind === 'recovery' ? buildSalesRecoveryMessage(settings.name, order, settings.messageTemplates) : buildOrderStatusMessage(settings.name, order, settings.messageTemplates)); if (kind === 'status') setNotifyOrderId(null); }}>
      <MessageCircle size={15}/>{kind === 'recovery' ? 'Recuperar venda' : notifyOrderId === order.id ? 'Enviar atualização' : 'Avisar cliente'}
    </button>
  );

  const renderDesktopOrder = (order: Order) => {
    const highlighted = order.id === highlightedOrderId;
    const draftStatus = statusDrafts[order.id] || order.status;
    const selected = selectedOrderIds.includes(order.id);
    return <tr key={`desktop-${order.id}`} ref={(node) => { rowsRef.current[order.id] = node; }} className={highlighted ? 'order-row-highlighted' : ''}>
      <td><label className="order-select-checkbox"><input type="checkbox" checked={selected} onChange={() => toggleOrderSelection(order.id)} aria-label={`Selecionar pedido ${order.orderNumber || order.id}`} /><span><strong>#{order.orderNumber ? formatOrderNumber(order.orderNumber) : order.id.slice(0, 8)}</strong></span></label><small className="order-fee-note">{orderSourceLabel[order.source || 'site']}</small>{order.whatsappClickedAt ? <small className="order-fee-note">WhatsApp aberto</small> : null}{highlighted ? <small>Pedido vindo do Financeiro</small> : null}</td>
      <td><div className="order-customer"><strong>{order.customerName}</strong><span>{order.customerPhone || 'Sem telefone informado'}</span>{order.acquisitionSource ? <small>Origem: {({ instagram: 'Instagram', whatsapp: 'WhatsApp', google: 'Google', indicacao: 'Indicação', outro: 'Outro' } as const)[order.acquisitionSource]}</small> : null}{order.customerInstagram ? <small>{order.customerInstagram}</small> : null}</div></td>
      <td><div className="order-customer"><strong>{order.deliveryType === 'delivery' ? 'Delivery' : 'Retirada'}</strong>{order.deliveryType === 'delivery' && order.deliveryZoneName ? <span>{order.deliveryZoneName}{order.deliveryFee ? ` · ${currency.format(order.deliveryFee)}` : ''}</span> : null}{scheduleInfo(order)&&<span className={`order-schedule-label ${scheduleInfo(order)?.future?'is-future':''}`}>{scheduleInfo(order)?.label}<small>Horário da loja · {scheduleInfo(order)?.timezone}</small></span>}{order.preparationEstimateMinutes ? <span>Estimativa: até {order.preparationEstimateMinutes} min</span> : null}</div></td>
      <td><div className="order-customer"><strong>{paymentLabel[order.paymentMethod]}</strong>{order.paymentMethod === 'cash' && order.needsChange && order.changeFor ? <span>Troco para {currency.format(order.changeFor)}</span> : null}</div></td>
      <td><strong>{currency.format(order.total)}</strong>{order.deliveryFee ? <small className="order-fee-note">inclui {currency.format(order.deliveryFee)} de entrega</small> : null}</td>
       <td>{order.paymentStatus === 'paid' ? <span className="order-payment-received"><CheckCircle2 size={15}/><span><strong>{order.paymentReportedByCustomer?'Pago informado pelo cliente':'Recebido'}</strong>{order.paymentReceivedAt ? <small>{formatDateTimeBR(order.paymentReceivedAt)}</small> : null}</span></span> : order.status === 'cancelled' ? <span className="order-payment-cancelled">Pedido cancelado</span> : <><span className="order-payment-pending"><CircleDollarSign size={15}/><strong>{order.status === 'delivered' || order.status === 'picked_up' ? 'Entregue · A pagar' : 'A receber do cliente'}</strong></span><small className={`order-inventory-note order-inventory-note--${order.inventoryStatus || 'not_tracked'}`}>{order.inventoryStatus === 'awaiting_restock' ? 'Aguardando reposição' : order.inventoryStatus === 'reserved' ? 'Estoque reservado' : order.inventoryStatus === 'committed' ? 'Estoque baixado' : 'A confirmação fica na área Financeiro acima.'}</small></>}</td>
       <td><div className="order-status-actions-v061"><label className={`order-status-control order-status-control--${draftStatus} ${statusDrafts[order.id] ? 'is-draft' : ''}`}><span>{statusDrafts[order.id] ? 'Alteração pendente' : statusLabel[order.status]}</span><select value={draftStatus} disabled={batchSaving || updatingId === order.id} onChange={(event) => setOrderStatusDraft(order, event.target.value as OrderStatus)} aria-label={`Status do pedido ${order.orderNumber || order.id}`}>{operationalStatuses(order).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>{notifyKitchenStatus && order.customerPhone && whatsappButton(order, 'status')}</div></td>
      <td>{formatDateTimeBR(order.createdAt)}</td>
       <td><button type="button" className="order-inline-action" onClick={() => setDetailsOrderId(order.id)}><Eye size={14}/>Detalhes</button></td>
    </tr>;
  };

  const renderMobileOrder = (order: Order) => {
    const highlighted = order.id === highlightedOrderId;
    const awaitingPayment = order.paymentStatus !== 'paid' && order.status !== 'cancelled';
    const draftStatus = statusDrafts[order.id] || order.status;
    const selected = selectedOrderIds.includes(order.id);
    const firstItem = order.items?.[0];
    const firstProduct = firstItem && products.find(product => product.id === firstItem.productId);
    const nextStatus = nextOperationalStatus(order);
    const next = nextStatus && operationalStatuses(order).find(option => option.value === nextStatus);
    return <article key={`mobile-${order.id}`} className={`orders-mobile-card ${highlighted ? 'order-row-highlighted' : ''}`} ref={(node) => { mobileRowsRef.current[order.id] = node; }}>
      <div className="orders-mobile-card__top"><label className="order-select-checkbox"><input type="checkbox" checked={selected} onChange={() => toggleOrderSelection(order.id)} aria-label={`Selecionar pedido ${order.orderNumber || order.id}`} /><strong>#{order.orderNumber ? formatOrderNumber(order.orderNumber) : order.id.slice(0, 8)}</strong></label><span>{formatDateTimeBR(order.createdAt)}</span></div>
      <div className="orders-mobile-card__customer"><strong>{order.customerName}</strong><span>{order.customerPhone || 'Sem telefone informado'}</span>{order.customerInstagram ? <small>{order.customerInstagram}</small> : null}</div>
      {firstItem&&<div className="vw-order-preview">{firstProduct?<ProductMedia src={firstProduct.imageUrl} emoji={firstProduct.visualEmoji} imageCount={firstProduct.images.length} alt={firstProduct.name} loading="lazy" decoding="async"/>:<ShoppingBag aria-hidden="true"/>}<span><strong>{firstItem.quantity} × {firstItem.productName}</strong>{(order.items?.length||0)>1&&<small>+ {(order.items?.length||0)-1} outro(s) item(ns)</small>}</span></div>}
      <div className="orders-mobile-card__facts"><span><small>Recebimento</small><strong>{order.deliveryType === 'delivery' ? 'Delivery' : 'Retirada'}</strong>{scheduleInfo(order)&&<em className={`order-schedule-label ${scheduleInfo(order)?.future?'is-future':''}`}>{scheduleInfo(order)?.label}<small>Horário da loja · {scheduleInfo(order)?.timezone}</small></em>}</span><span><small>Pagamento</small><strong>{paymentLabel[order.paymentMethod]}</strong><strong className="orders-mobile-card__total">{currency.format(order.total)}</strong></span></div>
       <div className="orders-mobile-card__status"><label><small>{statusDrafts[order.id] ? 'Alteração pendente' : 'Status do pedido'}</small><select className={statusDrafts[order.id] ? 'is-draft' : ''} value={draftStatus} disabled={batchSaving || updatingId === order.id} onChange={(event) => setOrderStatusDraft(order, event.target.value as OrderStatus)} aria-label={`Status do pedido ${order.orderNumber || order.id}`}>{operationalStatuses(order).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>{awaitingPayment ? <span className="orders-mobile-card__payment-pending"><CircleDollarSign size={15}/>{order.status === 'delivered' || order.status === 'picked_up' ? 'Entregue · A pagar' : 'A confirmar no Financeiro'}</span> : <span className="orders-mobile-card__received"><CheckCircle2 size={15}/>{order.status === 'cancelled' ? 'Pedido cancelado' : order.paymentReportedByCustomer?'Pago informado pelo cliente':'Pagamento recebido'}</span>}</div>
       <div className="orders-mobile-card__actions">{next&&!statusDrafts[order.id]&&<button type="button" className="secondary-button" disabled={batchSaving || updatingId === order.id} onClick={()=>setOrderStatusDraft(order,next.value)}><ChevronRight size={16} aria-hidden="true"/>Selecionar: {next.label}</button>}{statusDrafts[order.id]&&<small role="status">Salve a alteração no botão de confirmação.</small>}<button type="button" className="order-inline-action" onClick={() => setDetailsOrderId(order.id)}><Eye size={14}/>Ver detalhes e editar</button></div>
    </article>;
  };

  const renderOrderCollection = (collection: Order[], label: string) => <div className="orders-collection" aria-label={label}>
    <div className="responsive-table orders-desktop-table"><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Entrega / retirada</th><th>Pagamento</th><th>Total</th><th>Recebimento</th><th>Status</th><th>Criado em</th><th>Ações</th></tr></thead><tbody>{collection.map(renderDesktopOrder)}</tbody></table></div>
    <div className="orders-mobile-list" aria-label={`${label} em formato compacto`}>{collection.map(renderMobileOrder)}</div>
  </div>;

  if (loading) return <LoadingState label="Carregando pedidos..." />;
  if (error) return <ErrorState message={error} onRetry={() => void reloadAdmin()} />;

  return <>
    <div className="admin-page-title"><div><span className="eyebrow">OPERAÇÃO</span><h1>Pedidos</h1><InfoHint label="Sobre Pedidos">Comece pelos pagamentos a conferir, acompanhe as entregas e prepare os agendados.</InfoHint></div><div className="wa-page-title-actions"><button type="button" className="secondary-button" onClick={() => openManualOrder(true)} disabled={!manualProducts.length}><MessageCircle size={17}/>Colar WhatsApp / Print</button><button type="button" className="primary-button" onClick={() => openManualOrder(false)} disabled={!manualProducts.length}><Plus size={17}/>Lançar pedido avulso</button></div></div>

    <nav className="orders-priority-nav" aria-label="Filtros de pedidos">
      <button type="button" aria-pressed={!queue} onClick={() => selectQueue(null)}><ShoppingBag size={22}/><span><strong>Todos os pedidos</strong></span></button>
      <button type="button" aria-pressed={queue==='payment'} onClick={() => selectQueue('payment')}><CircleDollarSign size={22}/><span><strong>Conferir pagamentos</strong></span><b>{workCounts.payment}</b></button>
      <button type="button" aria-pressed={queue==='fulfillment'} onClick={() => selectQueue('fulfillment')}><ShoppingBag size={22}/><span><strong>Entregas pendentes</strong></span><b>{workCounts.fulfillment}</b></button>
      <button type="button" aria-pressed={queue==='scheduled'} onClick={() => selectQueue('scheduled')}><CalendarDays size={22}/><span><strong>Agendados</strong></span><b>{workCounts.scheduled}</b></button>
      {kitchenEnabled && <button type="button" aria-pressed={queue==='kitchen'} onClick={() => selectQueue('kitchen')}><ChefHat size={22}/><span><strong>Cozinha</strong></span><b>{kdsOrders.length}</b></button>}
    </nav>

    {['food','confectionery'].includes(getBusinessSegment(settings.visualTheme).id)&&<PartyPreparationPanel/>}
    {floristOperator && (!queue || queue === 'fulfillment') && <FloristDispatch
      key={`florist-dispatch:${settings.id}`}
      storeId={settings.id}
      timezone={scheduleZone}
      now={new Date(nowTick)}
      orders={orders}
      canWrite={mode === 'supabase'}
      onOpenOrder={setDetailsOrderId}
      onComplete={(id) => changeStatus(id, 'delivered')}
      onRefresh={() => reloadOrders({ silent: true })}
    />}

    {(!queue||queue==='payment')&&<section id="orders-payment" className="admin-card orders-payment-inbox" aria-labelledby="orders-payment-inbox-title">
      <div className="orders-payment-inbox__heading"><div><span className="eyebrow">FINANCEIRO</span><h2 id="orders-payment-inbox-title">Recebimentos a conferir</h2><InfoHint>Confirme recebimento somente depois de conferir o pagamento. Para uma entrega fiada, use “Entregue · A pagar”: a saída física é registrada e o valor permanece pendente.</InfoHint></div><strong>{awaitingPaymentOrders.length}</strong></div>
      {awaitingPaymentOrders.length ? <div className="orders-payment-inbox__list">{awaitingPaymentOrders.map((order) => {
        return <article key={order.id} className={scheduleInfo(order)?.future?'order-payment-future':''}><div>{order.paymentReportedByCustomer&&<strong>Pago informado pelo cliente · conferir</strong>}<strong>#{formatOrderNumber(order.orderNumber)} · {order.customerName}</strong><span>{paymentLabel[order.paymentMethod]} · {currency.format(order.total)} · {formatDateTimeBR(order.createdAt)}</span><small>{order.paymentReportedByCustomer ? (order.status === 'delivered' || order.status === 'picked_up' ? 'Entregue · pagamento informado · confira o recebimento' : 'Pagamento informado · confira o recebimento') : (order.status === 'delivered' || order.status === 'picked_up' ? 'Entregue · A pagar · estoque baixado' : scheduleInfo(order)?.label || 'Pedido aguardando conferência do recebimento')}</small></div><div className="orders-payment-inbox__actions"><button type="button" className="secondary-button compact-button" onClick={() => setDetailsOrderId(order.id)}><Eye size={15}/>Ver pedido</button><button type="button" className="order-payment-confirm-button order-payment-confirm-button--prominent" disabled={confirmingPaymentId === order.id || updatingId === order.id} onClick={() => setPaymentConfirmation(order)}><CircleDollarSign size={16}/>{confirmingPaymentId === order.id ? 'Confirmando...' : 'Confirmar recebimento'}</button><SmoothCollapse className="orders-payment-more" variant="bare" title="Mais ações"><div>{order.paymentReportedByCustomer&&<button type="button" className="secondary-button compact-button" onClick={()=>void returnReceipt(order)}>Voltar para A receber</button>}{order.paymentMethod === 'pix' && <button type="button" className="secondary-button compact-button" onClick={() => openPaymentPix(order)}><QrCode size={15}/>Mostrar QR Code</button>}<button type="button" className="orders-payment-cancel-button" onClick={() => void cancelOrderFromPaymentCard(order.id)}><Ban size={15}/>Cancelar pedido</button>{!order.paymentReportedByCustomer && !['delivered', 'picked_up'].includes(order.status) && <button type="button" className="secondary-button compact-button" disabled={updatingId === order.id || confirmingPaymentId === order.id} onClick={() => void markDeliveredToPay(order)}><ShoppingBag size={16}/>Entregue · A pagar</button>}</div></SmoothCollapse></div></article>;
      })}</div> : <div className="orders-payment-inbox__empty"><CheckCircle2 size={18}/>Nenhum pedido pendente de recebimento.</div>}
    </section>}

    {overdueOrders.length > 0 && <section className="orders-overdue-banner" role="alert" aria-live="assertive"><div className="orders-overdue-banner__title"><AlertTriangle size={19}/><strong>{overdueOrders.length} pedido{overdueOrders.length === 1 ? '' : 's'} atrasado{overdueOrders.length === 1 ? '' : 's'}</strong><span>Priorize a produção ou entre em contato com o cliente.</span></div><div className="orders-overdue-banner__list">{overdueOrders.slice(0, 4).map((order) => <button type="button" key={order.id} onClick={() => setDetailsOrderId(order.id)}><strong>#{formatOrderNumber(order.orderNumber)} · {order.customerName}</strong><span>Agendado para {formatDateTimeBR(order.scheduledFor!)}</span></button>)}{overdueOrders.length > 4 && <small>+ {overdueOrders.length - 4} pedido(s)</small>}</div></section>}
    {queue!=='kitchen'&&<section className="admin-card no-padding orders-workspace">
      <div className="table-toolbar orders-toolbar orders-toolbar--filters">
        <div className="admin-search"><Search size={18}/><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar pedido, cliente ou telefone" placeholder="Pedido, cliente ou telefone"/></div>
        <SmoothCollapse
          className="orders-compact-filters"
          variant="bare"
          keepMounted
          title={<span className="vw-inline-icon"><SlidersHorizontal size={17}/> Filtros e data</span>}
          badge={statusFilter !== 'all' || paymentFilter !== 'all' || scheduledDateFilter || sortBy !== 'newest' ? 'Ativos' : undefined}
        ><div className="toolbar-selects vw-reveal"><label><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | OrderStatus)}><option value="all">Todos</option>{statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label><span>Recebimento</span><select value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value as 'all' | 'pending' | 'paid')}><option value="all">Todos</option><option value="pending">A receber do cliente</option><option value="paid">Recebido</option></select></label><label><span>Ordenar por</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortMode)}>{sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label></div>
        <div className="orders-filter-actions" aria-label="Ações dos filtros">
          <button type="button" className="secondary-button compact-button" onClick={() => setShowSaveFilter((current) => !current)}>{showSaveFilter ? <X size={14}/> : <Plus size={14}/>}Salvar filtro</button>
          <button type="button" className="secondary-button compact-button" onClick={exportFilteredOrders}><Download size={14}/>Exportar CSV</button>
        </div>
        {showSaveFilter && <form className="orders-save-filter" onSubmit={(event) => { event.preventDefault(); saveCurrentFilter(); }}><input value={saveFilterName} onChange={(event) => setSaveFilterName(event.target.value)} placeholder="Ex.: Pendentes de hoje" aria-label="Nome do filtro" autoFocus/><button type="submit" className="primary-button compact-button">Salvar</button></form>}
        {savedFilters.length > 0 && <div className="orders-saved-filters" aria-label="Filtros salvos">{savedFilters.map((filter) => <span key={filter.id}><button type="button" onClick={() => applySavedFilter(filter)}>{filter.name}</button><button type="button" className="orders-saved-filters__remove" onClick={() => removeSavedFilter(filter.id)} aria-label={`Remover filtro ${filter.name}`}><X size={12}/></button></span>)}</div>}
    {(!queue||queue==='scheduled')&&<section className="admin-card orders-calendar-card" aria-labelledby="orders-calendar-title">
      <div className="orders-calendar-card__header">
        <div><span className="eyebrow">AGENDA</span><h2 id="orders-calendar-title"><CalendarDays size={19}/>Pedidos agendados</h2><InfoHint>Escolha um dia para filtrar somente as encomendas programadas.</InfoHint></div>
        <div className="orders-calendar-card__actions"><button type="button" className="icon-button" onClick={() => moveCalendarMonth(-1)} aria-label="Mês anterior"><ChevronLeft size={17}/></button><strong>{calendarMonth.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</strong><button type="button" className="icon-button" onClick={() => moveCalendarMonth(1)} aria-label="Próximo mês"><ChevronRight size={17}/></button></div>
      </div>
      <div className="orders-calendar-weekdays" aria-hidden="true">{['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day) => <span key={day}>{day}</span>)}</div>
      <div className="orders-calendar-grid" role="group" aria-label="Calendário de pedidos agendados">{calendarDays.map(({ date, key, inMonth, count }) => <button type="button" key={key} className={`orders-calendar-day ${inMonth ? '' : 'is-outside'} ${scheduledDateFilter === key ? 'is-selected' : ''}`} onClick={() => count ? setScheduledDateFilter(key) : undefined} disabled={!count} aria-label={`${date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}${count ? `, ${count} pedido${count === 1 ? '' : 's'} agendado${count === 1 ? '' : 's'}` : ', sem pedidos agendados'}`}><span>{date.getDate()}</span>{count ? <b>{count}</b> : null}</button>)}</div>
      {scheduledDateFilter && <div className="orders-calendar-filter-chip"><span><CalendarDays size={15}/>Filtrando: <strong>{scheduledFilterLabel}</strong></span><button type="button" onClick={clearScheduledFilter} aria-label="Limpar filtro de pedidos agendados" title="Limpar filtro"><Slash size={15}/></button></div>}
    </section>}

        </SmoothCollapse>
        <div className="orders-toolbar__sync" aria-live="polite"><span>{pendingOrders.length} no Financeiro · {processingOrders.length} na operação · {futureOrders.length} agendados futuros nesta lista · {historyOrders.length} no histórico</span>{scheduledDateFilter && <button type="button" className="orders-active-filter" onClick={clearScheduledFilter}><CalendarDays size={14}/>Agendados: {scheduledFilterLabel}<Slash size={14}/></button>}{refreshError ? <strong className="orders-refresh-error" role="status">{refreshError}</strong> : <small>{lastUpdatedAt ? `Atualizado às ${lastUpdatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Atualização automática ativa'}</small>}<button type="button" className="secondary-button compact-button" onClick={() => void refreshOrders()} disabled={refreshing} aria-busy={refreshing}><RefreshCw size={15} className={refreshing ? 'spin' : ''}/>{refreshing ? 'Atualizando...' : refreshError ? 'Tentar novamente' : 'Atualizar'}</button></div>
      </div>
      {highlightedOrderId && <div className="highlight-order-banner">O pedido selecionado foi destacado abaixo.</div>}
       {filtered.length === 0 && <div className="admin-empty"><ShoppingBag size={32}/><strong>Nenhum pedido encontrado</strong><span>Ajuste os filtros ou aguarde o próximo pedido.</span></div>}
        {(!queue||queue==='fulfillment')&&<section id="orders-fulfillment" className="orders-collection-section orders-collection-section--processing" aria-labelledby="processing-orders-title">
          <header className="orders-collection-heading"><div><span className="eyebrow">OPERAÇÃO</span><h2 id="processing-orders-title">Recebidos · hoje e em andamento</h2><InfoHint>Pedidos sem agendamento futuro ou com prazo até hoje. Entregas dos próximos dias ficam no grupo separado abaixo.</InfoHint></div><strong>{processingOrders.length}</strong></header>
          {processingOrders.length ? renderOrderCollection(processingOrders, 'Pedidos recebidos em processamento') : <div className="orders-collection-empty"><CheckCircle2 size={18}/>Nenhum pedido recebido em processamento.</div>}
        </section>}
        {(!queue||queue==='scheduled')&&<SmoothCollapse id="orders-scheduled" className="orders-future-panel" variant="bare" open={futureOpen} onOpenChange={setFutureOpen} keepMounted title={<span className="vw-inline-icon"><CalendarDays size={20}/><strong>Agendados · próximos dias</strong></span>} summary="Pagamento recebido. Entrega ou retirada programada para outra data; não está atrasada." badge={`${futureOrders.length} nesta lista`}>{futureOrders.length > 0 && <p>Próximo prazo: {scheduleInfo(futureOrders[0])?.label}. Horário da loja: {scheduleZone}. Abra para conferir ou editar; o status e as reservas continuam iguais.</p>}{futureOrders.length ? renderOrderCollection(futureOrders,'Pedidos agendados para próximos dias') : <div className="orders-collection-empty">Nenhum pedido futuro com os filtros atuais.</div>}</SmoothCollapse>}
        {!queue&&<SmoothCollapse
          className="orders-history-panel"
          variant="bare"
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          keepMounted
          title={<span className="vw-inline-icon"><ShoppingBag size={18}/><strong>Histórico de pedidos</strong></span>}
          summary="Entregues e cancelados ficam aqui para não disputar espaço com a operação."
          badge={historyOrders.length}
        >
          {historyOrders.length ? renderOrderCollection(historyOrders, 'Histórico de pedidos') : <div className="orders-collection-empty"><CheckCircle2 size={18}/>Nenhum pedido finalizado com estes filtros.</div>}
        </SmoothCollapse>}

        {hasMoreOrders && (
          <div className="orders-load-more">
            <button
              type="button"
              className="secondary-button"
              disabled={loadingMoreOrders}
              aria-busy={loadingMoreOrders}
              onClick={() => void loadMoreOrders()}
            >
              <RefreshCw size={15} className={loadingMoreOrders ? 'spin' : ''} aria-hidden="true" />
              <span>{loadingMoreOrders ? 'Carregando mais pedidos...' : 'Mais pedidos'}</span>
            </button>
            <small>{orders.length} pedidos carregados</small>
          </div>
        )}

    </section>}
    {queue!=='kitchen'&&<PickupPointOrderSummary key={settings.id} storeId={settings.id} orders={orders} products={products} onOpenOrder={setDetailsOrderId}/>}

    {queue!=='kitchen'&&<div className="sales-ops-grid-v061">
      <SmoothCollapse
        className="sales-ops-panel-v061"
        variant="bare"
        open={recoveryOpen}
        onOpenChange={setRecoveryOpen}
        title={<span className="vw-inline-icon"><RotateCcw size={18}/><strong>Recuperação de vendas</strong></span>}
        badge={recoveryOrders.length}
      >
        <p>Há {recoveryOrders.length} oportunidade{recoveryOrders.length === 1 ? '' : 's'} pendente{recoveryOrders.length === 1 ? '' : 's'}. Expiram após {settings.salesRecoveryWindowHours ?? 48} h. Abra para enviar ou dispensar um teste.</p>
        {recoveryOrders.length ? <div className="sales-ops-list-v061">{recoveryOrders.map((order) => <article key={order.id}><div>{order.paymentReportedByCustomer&&<strong>Pago informado pelo cliente · conferir</strong>}<strong>#{formatOrderNumber(order.orderNumber)} · {order.customerName}</strong><span>{currency.format(order.total)} · {formatDateTimeBR(order.createdAt)}</span></div><div className="sales-ops-list-v061__actions">{whatsappButton(order, 'recovery')}<button type="button" className="sales-recovery-dismiss" onClick={() => dismissRecoveryOrder(order.id)} aria-label={`Dispensar recuperação do pedido ${formatOrderNumber(order.orderNumber)}`}><X size={14}/>Dispensar</button></div></article>)}</div> : <div className="sales-ops-empty-v061">Nenhuma oportunidade pendente agora.</div>}
      </SmoothCollapse>

      {settings.crmEnabled && <SmoothCollapse
        className="sales-ops-panel-v061"
        variant="bare"
        title={<span className="vw-inline-icon"><Users size={18}/><strong>CRM simples de clientes</strong></span>}
        badge={comeBackCustomers.length}
      >
        <p>Clientes sem comprar há pelo menos {settings.crmComeBackDays ?? 21} dias, com frequência, valor acumulado e última compra.</p>
        {comeBackCustomers.length ? <div className="sales-ops-list-v061">{comeBackCustomers.map((customer) => <article key={customer.key}><div><strong>{customer.name}</strong><span>{customer.orders} pedido{customer.orders === 1 ? '' : 's'} · {currency.format(customer.total)} · último {new Date(customer.lastAt).toLocaleDateString('pt-BR')}</span></div><button type="button" className="order-whatsapp-action-v061" onClick={() => openCustomerWhatsapp(customer.phone, buildComeBackMessage(settings.name, customer.name, settings.messageTemplates))}><MessageCircle size={15}/>Mensagem de recompra</button></article>)}</div> : <div className="sales-ops-empty-v061">Os clientes aparecerão aqui conforme os pedidos forem chegando.</div>}
      </SmoothCollapse>}
    </div>}

    {kitchenEnabled && queue==='kitchen' && <section className="kds-board-v061">
      <div className="kds-board-v061__heading">
        <div><span className="eyebrow">COZINHA / KDS</span><h2><ChefHat size={21}/>Fila da cozinha</h2><InfoHint>O quadro é opcional e usa os mesmos pedidos da operação, sem uma nova tela ou permissão.</InfoHint></div>
        <span>{kdsOrders.length} em andamento</span>
      </div>
      <div className="kds-columns-v061">{kdsStatuses.map((status) => {
        const stageOrders = kdsOrders.filter(order => order.status === status);
        return <section key={status}><header><strong>{statusLabel[status]}</strong><span>{stageOrders.length}</span></header>
          <div>{stageOrders.map(order => {
            const next = nextOperationalStatus(order);
            const busy = prioritizeKitchen ? Boolean(updatingId) || batchSaving : updatingId === order.id;
            const actions = <div className="kds-status-buttons-v062">
              {operationalStatuses(order).filter(option => option.value !== 'cancelled' && (!prioritizeKitchen || (option.value !== next && option.value !== order.status))).map(option =>
                <button type="button" key={option.value} className={order.status===option.value?'active':''} disabled={busy || order.status===option.value} onClick={() => void changeKitchenStatus(order, option.value)}>{option.label}</button>
              )}
            </div>;
            const cancel = <button type="button" className="kds-cancel-v062" disabled={busy} onClick={() => void changeKitchenStatus(order, 'cancelled')}>Cancelar</button>;
            return <article key={order.id}>
              <strong>#{formatOrderNumber(order.orderNumber)} · {order.customerName}</strong>
              <span>{currency.format(order.total)} · {order.deliveryType === 'delivery' ? 'Delivery' : 'Retirada'}</span>
              {prioritizeKitchen && order.scheduledFor && <span>{overdueIds.has(order.id) ? 'Atrasado' : 'Agendado'} · {formatDateTimeBR(order.scheduledFor)}</span>}
              {prioritizeKitchen && Number.isFinite(Date.parse(order.createdAt)) && <span>Recebido há {Math.max(0,Math.floor((nowTick-Date.parse(order.createdAt))/60000))} min</span>}
              {prioritizeKitchen && <KitchenItems key={JSON.stringify([order.status,order.items])} order={order}/>}
              <button type="button" className="secondary-button" onClick={() => setDetailsOrderId(order.id)}>Ver pedido</button>
              {prioritizeKitchen && next && <button type="button" className="primary-button" disabled={busy} onClick={() => void changeKitchenStatus(order, next)}>Avançar para {statusLabel[next]}</button>}
              {prioritizeKitchen ? <SmoothCollapse variant="bare" title="Outras ações">{actions}{cancel}</SmoothCollapse> : <>{actions}{cancel}</>}
              {notifyKitchenStatus && whatsappButton(order, 'status')}
            </article>;
          })}</div>
        </section>;
      })}</div>
    </section>}

    {batchFailures.length > 0 && (
      <div className="admin-card" role="alert" style={{ borderColor: '#f04438', background: '#fef3f2', marginBottom: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
          <div>
            <strong>{batchFailures.length === 1 ? '1 pedido impediu a atualização:' : `${batchFailures.length} pedidos impedidos na atualização:`}</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: '18px' }}>
              {batchFailures.map((f) => (
                <li key={f.orderId}>
                  <strong>Pedido #{f.orderNumber ? formatOrderNumber(f.orderNumber) : f.orderId.slice(0, 6)}</strong>
                  {f.customerName ? ` (${f.customerName})` : ''}: {f.message}
                  {' '}
                  <button type="button" className="text-link" onClick={() => setDetailsOrderId(f.orderId)}>Abrir pedido</button>
                </li>
              ))}
            </ul>
          </div>
          <button type="button" className="secondary-button compact-button" onClick={() => setBatchFailures([])}>Fechar aviso</button>
        </div>
      </div>
    )}
    {selectedOrderIds.length > 0 && !detailsOrder && <aside className="orders-batch-status-bar" aria-live="polite">
      <div><strong>{selectedOrderIds.length} {selectedOrderIds.length === 1 ? 'pedido selecionado' : 'pedidos selecionados'}</strong><span>{pendingStatusChanges.length ? `${pendingStatusChanges.length} alteração${pendingStatusChanges.length === 1 ? '' : 'ões'} de status pendente${pendingStatusChanges.length === 1 ? '' : 's'}.` : 'Escolha o novo status nos pedidos selecionados.'}</span></div>
      <DeliveryRoute key={settings.id} storeId={settings.id} orders={selectedOrderIds.map(id => orders.find(order => order.id === id && order.storeId === settings.id)).filter((order): order is Order => Boolean(order))}/>
      <div className="orders-batch-status-bar__actions"><button type="button" className="secondary-button compact-button" onClick={discardStatusDrafts} disabled={batchSaving}>Descartar</button><button type="button" className="primary-button compact-button" onClick={() => void saveStatusBatch()} disabled={!pendingStatusChanges.length || batchSaving}>{batchSaving ? 'Salvando...' : `Salvar ${pendingStatusChanges.length || ''} status`}</button></div>
    </aside>}
    <AnimatePresence>
      {detailsOrder && <OrderDetailsModal key={`${detailsOrder.storeId}:${detailsOrder.id}`} order={detailsOrder} products={products} settings={settings} onClose={() => setDetailsOrderId(null)} onSave={saveOrderDetails} onCancelOrder={cancelOrderFromDetails} saving={detailsSaving} />}
    </AnimatePresence>
    <AnimatePresence>
      {paymentConfirmation && <motion.div className="modal-overlay" role="presentation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
        <motion.section ref={paymentConfirmationRef} tabIndex={-1} className="master-modal" role="dialog" aria-modal="true" aria-labelledby="payment-confirmation-title" initial={{ opacity: 0, y: 10, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.985 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
          <h2 id="payment-confirmation-title">Confirmar recebimento</h2>
          <p>{paymentConfirmation.paymentMethod === 'pix' ? 'Confira no extrato do banco se o Pix entrou. Compare o valor e o pagador com este pedido antes de confirmar.' : 'Confirme somente após conferir o pagamento.'}</p>
          <p>Pedido #{formatOrderNumber(paymentConfirmation.orderNumber)} · {paymentConfirmation.customerName || 'cliente'}<br/>Valor: {currency.format(paymentConfirmation.total)} · Forma: {paymentLabel[paymentConfirmation.paymentMethod]}</p>
          <p>Esta ação confirma somente o recebimento financeiro. O status operacional permanece igual. {paymentConfirmation.status === 'delivered' || paymentConfirmation.status === 'picked_up' ? 'A entrega ou retirada já foi concluída e o estoque já foi baixado.' : 'A baixa de estoque ocorre ao concluir entrega ou retirada, após validar o saldo.'}</p>
          <p>A entrada será lançada automaticamente no Financeiro.</p>
          <div className="master-modal-actions"><button type="button" className="secondary-button" disabled={Boolean(confirmingPaymentId)} onClick={() => setPaymentConfirmation(null)}>Cancelar</button><button type="button" className="primary-button" disabled={Boolean(confirmingPaymentId)} onClick={() => void confirmPayment(paymentConfirmation)}>{confirmingPaymentId ? 'Confirmando...' : 'Confirmar recebimento'}</button></div>
        </motion.section>
      </motion.div>}
    </AnimatePresence>
    <AnimatePresence>
      {manualOrderOpen && <motion.div className="modal-overlay" role="presentation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
        <motion.form ref={manualDialogRef} tabIndex={-1} className="master-modal master-modal--wide manual-order-modal" data-order-mode={manualOrderMode} role="dialog" aria-modal="true" aria-labelledby="manual-order-title" onSubmit={saveManualOrder} initial={{ opacity: 0, y: 12, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.985 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}>
        <button type="button" className="modal-close" aria-label="Fechar lançamento de pedido avulso" onClick={() => setManualOrderOpen(false)} disabled={manualSaving}><X/></button>
        <span className="eyebrow">LANÇAMENTO OPERACIONAL</span>
        <h2 id="manual-order-title">Pedido avulso</h2>
         <InfoHint>Registre uma venda feita fora do site. Escolha o fluxo mais rápido para o atendimento.</InfoHint>
         <fieldset className="manual-order-fields" disabled={manualSaving}>
         {manualWhatsappOpen ? (
           <WhatsAppOrderImportPanel
             products={manualProducts}
             knownCustomers={knownWhatsappCustomers}
             productLabel={getBusinessSegment(settings.visualTheme).productLabel.toLocaleLowerCase('pt-BR')}
             deliverySupported={settings.deliveryEnabled}
             onApply={applyWhatsappOrder}
             onClose={() => setManualWhatsappOpen(false)}
             compact
           />
         ) : (
           <div className="wa-modal-import-trigger">
             <div>
               <strong>Veio pelo WhatsApp? Cole a mensagem ou um Print</strong>
               <small>Preenche cliente, itens, entrega e pagamento automaticamente em segundos.</small>
             </div>
             <button
               type="button"
               className="secondary-button compact-button"
               onClick={() => setManualWhatsappOpen(true)}
             >
               <MessageCircle size={15} />
               Colar WhatsApp / Print
             </button>
           </div>
         )}
         <div className="manual-order-mode-switch" role="tablist" aria-label="Tipo de lançamento">
           <button type="button" role="tab" aria-selected={manualOrderMode === 'quick'} className={manualOrderMode === 'quick' ? 'is-active' : ''} onClick={() => changeManualOrderMode('quick')}>Venda rápida <small>anônima</small></button>
           <button type="button" role="tab" aria-selected={manualOrderMode === 'scheduled'} className={manualOrderMode === 'scheduled' ? 'is-active' : ''} onClick={() => changeManualOrderMode('scheduled')}>Agendar pedido <small>cliente e data</small></button>
         </div>
         <p className="manual-order-mode-hint">{manualOrderMode === 'quick' ? 'Escolha o ponto, o pagamento e os produtos.' : 'Use este fluxo para identificar o cliente, delivery/retirada e pedidos sob encomenda.'}</p>
        {manualFormError && <div className="manual-order-feedback manual-order-feedback--error" role="alert"><AlertCircle size={17}/><span>{manualFormError}</span></div>}
        <div className="form-grid">
           {manualOrderMode === 'scheduled' && <>
             <label>Cliente<input required value={manualOrder.customerName} onChange={(event) => setManualOrder((current) => ({ ...current, customerName: event.target.value }))} placeholder="Nome do cliente"/></label>
             <label>Como será recebido?<select value={manualOrder.fulfillment || 'pickup'} onChange={(event) => { const fulfillment = event.target.value as ManualOrderInput['fulfillment']; setManualOrder((current) => ({ ...current, fulfillment })); setManualFormError(''); }}><option value="pickup">Retirada</option><option value="delivery" disabled={!settings.deliveryEnabled}>Delivery{settings.deliveryEnabled ? '' : ' (desativado)'}</option></select><small>Delivery respeita o início configurado; retirada não.</small></label>
             <label>Agendar pedido <span className="optional-label">opcional</span><input type="datetime-local" min={localDateTimeInputValue(new Date())} value={manualOrder.scheduledFor || ''} onChange={(event) => { setManualFormError(''); setManualOrder((current) => ({ ...current, scheduledFor: event.target.value || undefined })); }}/><span className="manual-order-schedule-actions"><button type="button" className="text-button" onClick={scheduleManualRestock}>Amanhã{manualOrder.fulfillment === 'delivery' ? ` às ${settings.deliveryStartTime || '18:00'}` : ''}</button><small>Pode agendar para hoje, desde que o horário ainda não tenha passado{manualOrder.fulfillment === 'delivery' && settings.deliveryStartTime ? ` e a entrega seja a partir das ${settings.deliveryStartTime}` : ''}.</small></span></label>
             <SmoothCollapse className="manual-order-more-options" variant="bare" open={manualMoreOptionsOpen} onOpenChange={setManualMoreOptionsOpen} keepMounted title="Mais opções" summary="telefone, origem e recebimento"><div className="form-grid manual-order-more-options__grid"><label>Telefone <span className="optional-label">opcional</span><input value={manualOrder.customerPhone || ''} onChange={(event) => setManualOrder((current) => ({ ...current, customerPhone: event.target.value }))} placeholder="(27) 99999-9999"/></label><label>Origem<select value={manualOrder.source} onChange={(event) => setManualOrder((current) => ({ ...current, source: event.target.value as ManualOrderSource }))}>{manualSourceOptions.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}</select></label><label>Status inicial<select value={manualOrder.status} onChange={(event) => { const status = event.target.value as OrderStatus; setManualOrder((current) => ({ ...current, status, received: status === 'cancelled' ? false : current.received })); }}>{statusOptions.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label><label>Recebimento<select value={manualOrder.received ? 'paid' : 'pending'} disabled={manualOrder.status === 'cancelled'} onChange={(event) => setManualOrder((current) => ({ ...current, received: event.target.value === 'paid' }))}><option value="pending">A receber do cliente</option><option value="paid">Recebido</option></select><small>Use “A receber” para confirmar depois no painel.</small></label></div></SmoothCollapse>
           </>}
           <div className="manual-location-field"><div className="manual-location-field__heading"><label htmlFor="manual-stock-location">Estoque de saída</label><InfoHint label="Como funciona o estoque de saída">A venda usa somente o saldo disponível do ponto selecionado. Entregue ou retirado faz a baixa física; os demais status mantêm a reserva.</InfoHint></div><select id="manual-stock-location" required disabled={manualLocationsLoading} value={manualLocationId} onChange={(event) => { setManualLocationId(event.target.value); setManualFormError(''); }}><option value="">Selecione o ponto</option>{stockLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></div>
           <label>Pagamento<select value={manualOrder.paymentMethod} onChange={(event) => { const paymentMethod = event.target.value as PaymentMethod; setManualOrder((current) => ({ ...current, paymentMethod })); if (paymentMethod !== 'pix') setManualPixChargeNow(false); else if (manualOrderMode === 'quick') setManualPixChargeNow(true); }}>{Object.entries(paymentLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
           {manualOrderMode === 'quick' && <label>Recebimento<select value={manualOrder.received ? 'paid' : 'pending'} onChange={(event) => { const paid = event.target.value === 'paid'; setManualOrder((current) => ({ ...current, received: paid })); if (paid) setManualPixChargeNow(false); }}><option value="pending">A receber</option><option value="paid">Recebido e conferido</option></select></label>}
           {manualOrderMode === 'quick' && <label>Status inicial<select value={manualOrder.status} onChange={(event) => { const status = event.target.value as OrderStatus; setManualOrder((current) => ({ ...current, status, received: status === 'cancelled' ? false : current.received })); }}>{quickManualStatusOptions.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select><small>{['delivered', 'picked_up'].includes(manualOrder.status) ? 'Baixa física ao registrar.' : 'Reserva até a entrega ou retirada.'} Pagamento conferido separadamente.</small></label>}
        </div>

        <section>
          <h3>Produtos</h3>
          {manualUnavailableItem && <div className={`manual-stock-schedule-card ${manualOrder.scheduledFor ? 'is-scheduled' : ''}`} role="status" aria-live="polite"><AlertCircle size={18}/><div><strong>{manualUnavailableItem.product.name}: saldo insuficiente em {stockLocations.find(location => location.id === manualLocationId)?.name || 'este ponto'}</strong><span>Solicitado: {manualUnavailableItem.item.quantity} · disponível: {availableStock(productAtLocation(manualUnavailableItem.product))}. {manualOrder.scheduledFor ? `Agendado para ${new Date(manualOrder.scheduledFor).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}; a reserva aparecerá no saldo do ponto.` : 'Escolha um estoque com saldo para todos os itens ou agende no ponto selecionado.'}</span>{alternateStocks.length > 0 && !manualOrder.scheduledFor && <div className="manual-stock-alternatives">{alternateStocks.map(location => <button type="button" className="secondary-button compact-button" key={location.id} disabled={manualSaving} onClick={() => { setManualLocationId(location.id); setManualFormError(''); }}>Usar estoque de {location.name}</button>)}</div>}</div>{!manualOrder.scheduledFor && <button type="button" className="secondary-button" onClick={scheduleManualRestock}>Agendar encomenda</button>}</div>}
          <div className="manual-product-gallery" role="group" aria-label="Escolha visual de produto">{manualProducts.filter(product => !manualItems.some(item => item.productId === product.id)).slice(0, 12).map(product => <button type="button" key={product.id} className="manual-product-card" aria-pressed={manualProductId === product.id} onClick={() => setManualProductId(product.id)}><ProductMedia className="manual-product-card__media" src={product.imageUrl} emoji={product.visualEmoji} imageCount={product.images.length} alt=""/><span><strong>{product.name}</strong><small>{currency.format(product.promotionalPrice ?? product.price)}</small><small>{manualStockLabel(product)}{product.availabilityStatus !== 'available' || product.stockStatus === 'unavailable' ? ' · encomenda' : ''}</small></span></button>)}</div>
          {manualProducts.filter(product => !manualItems.some(item => item.productId === product.id)).length > 12 && <p className="manual-product-gallery-note">Mais produtos estão disponíveis na lista abaixo.</p>}
          <div className="manual-product-quick-add">
            <label className="manual-product-quick-add__product">Adicionar produto<select value={manualProductId} onChange={(event) => setManualProductId(event.target.value)}><option value="">Selecione</option>{manualProducts.filter((product) => !manualItems.some((item) => item.productId === product.id)).map((product) => <option key={product.id} value={product.id}>{product.name} · {currency.format(product.promotionalPrice ?? product.price)} · {manualStockLabel(product)}{product.availabilityStatus !== 'available' || product.stockStatus === 'unavailable' ? ' · encomenda' : ''}</option>)}</select></label>
            <div className="manual-product-quick-add__quantity"><span>Qtd.</span><QuantityControl value={manualQuantityDraft} onChange={setManualQuantityDraft}/></div>
            <button className="secondary-button" type="button" onClick={addManualProduct} disabled={!manualProductId || manualLocationsLoading || !manualLocationId}><Plus size={15}/>Adicionar</button>
          </div>
          <InfoHint label="Como adicionar produtos">Escolha o produto e a quantidade. Depois, ajuste as opções e quantidades nos itens abaixo.</InfoHint>
          {!manualItems.length ? <p>Nenhum produto selecionado.</p> : manualItems.map((item) => {
            const product = products.find((current) => current.id === item.productId);
            if (!product) return null;
            return <fieldset key={item.productId}>
              <legend>{product.name}</legend>
              <div className="form-grid">
                <p className="manual-item-stock">{stockLocations.find(location => location.id === manualLocationId)?.name}: {manualStockLabel(product)}</p><div className="manual-quantity-field"><span>Quantidade</span><QuantityControl value={item.quantity} onChange={(quantity) => updateManualItem(item.productId, { quantity })}/></div>
                <div><strong>{currency.format(roundMoney(((product.promotionalPrice ?? product.price) + item.options.reduce((sum, option) => { const group = product.optionGroups.find((current) => current.id === option.groupId); const choice = group?.items.find((current) => current.id === option.itemId); return sum + (choice?.priceDelta || 0) * option.quantity; }, 0)) * item.quantity))}</strong><br/><button type="button" className="secondary-button" onClick={() => setManualItems((items) => items.filter((current) => current.productId !== item.productId))}>Remover item</button></div>
                {product.optionGroups.filter((group) => group.active).map((group) => {
                  const choices = group.items.filter((choice) => choice.active);
                  const selectedIds = choices.filter((choice) => item.options.some(
                    (option) => option.groupId === group.id && option.itemId === choice.id,
                  )).map((choice) => choice.id);
                  const choiceLabel = (choice: typeof choices[number]) => choice.priceDelta
                    ? `${choice.name} · ${choice.priceDelta > 0 ? '+' : ''}${currency.format(choice.priceDelta)}`
                    : choice.name;
                  const label = `${group.name} (${group.minChoices > 0 ? 'obrigatório' : 'opcional'})`;

                  if (choices.length < group.minChoices) {
                    return <div key={group.id} className="full">
                      <strong>{label}</strong>
                      <p>Ative pelo menos {group.minChoices} opção(ões) no cadastro de {product.name}.</p>
                    </div>;
                  }
                  if (!choices.length) return null;

                  if (group.maxChoices <= 1) {
                    return <label key={group.id} className="full">{label}
                      <select value={selectedIds[0] || ''}
                        onChange={(event) => updateManualOptionGroup(item.productId, group.id, event.target.value ? [event.target.value] : [])}>
                        <option value="" disabled={group.minChoices > 0}>{group.minChoices > 0 ? 'Selecione uma opção' : 'Sem seleção'}</option>
                        {choices.map((choice) => <option key={choice.id} value={choice.id}>{choiceLabel(choice)}</option>)}
                      </select>
                    </label>;
                  }

                  return <fieldset key={group.id} className="full">
                    <legend>{label}</legend>
                    <small>{group.minChoices > 0 ? `Selecione de ${group.minChoices} a ${group.maxChoices} opções.` : `Selecione até ${group.maxChoices} opções.`}</small>
                    {choices.map((choice) => {
                      const checked = selectedIds.includes(choice.id);
                      return <label key={choice.id} className="manual-option-choice">
                        <input type="checkbox" checked={checked}
                          disabled={!checked && selectedIds.length >= group.maxChoices}
                          onChange={(event) => updateManualOptionGroup(item.productId, group.id, event.target.checked
                            ? [...selectedIds, choice.id]
                            : selectedIds.filter((id) => id !== choice.id))}/>
                        {choiceLabel(choice)}
                      </label>;
                    })}
                  </fieldset>;
                })}
              </div>
            </fieldset>;
          })}
        </section>
         {manualOrderMode === 'scheduled' && <label>Observação<textarea rows={3} maxLength={500} value={manualOrder.notes || ''} onChange={(event) => setManualOrder((current) => ({ ...current, notes: event.target.value }))} placeholder="Ex.: venda registrada depois do atendimento presencial."/></label>}
        <p><strong>Resumo: {manualItems.reduce((sum, item) => sum + item.quantity, 0)} item(ns) · {currency.format(manualSubtotal)}</strong></p>
        {manualOrder.paymentMethod === 'pix' && <section className="manual-pix-charge-section" aria-label="Cobrança por PIX">
           {manualOrderMode === 'scheduled' && <label className="manual-pix-charge-toggle"><input type="checkbox" checked={manualPixChargeNow} disabled={manualOrder.status === 'cancelled'} onChange={(event) => { const checked = event.target.checked; setManualPixChargeNow(checked); if (checked) setManualOrder((current) => ({ ...current, received: false })); }}/><span><strong>Cobrar agora via PIX</strong><small>Gera o QR Code e o PIX Copia e Cola com o valor final. O recebimento continua “A receber” até a conferência.</small></span></label>}
          {manualPixChargeNow && <div className="manual-pix-live-preview"><div><QrCode size={18}/><span><strong>Cobrança via PIX</strong><small>O QR Code e o PIX Copia e Cola usam o valor atualizado do pedido.</small></span></div>{manualPixPreviewPayload ? <div className="manual-pix-live-preview__content">{manualPixPreviewQrCode ? <img src={manualPixPreviewQrCode} alt={`QR Code PIX no valor de ${currency.format(manualSubtotal)}`} /> : manualPixPreviewQrCodeError ? <span className="manual-pix-live-preview__error">{manualPixPreviewQrCodeError}</span> : <span className="manual-pix-result-loading">Gerando QR Code…</span>}<div><strong>{currency.format(manualSubtotal)}</strong><button type="button" className="text-button" onClick={() => void copyText(manualPixPreviewPayload).then(() => { setManualPixCopied(true); window.setTimeout(() => setManualPixCopied(false), 1800); }).catch(() => showToast('Não foi possível copiar o código PIX.', 'error'))}><Copy size={14}/>{manualPixCopied ? 'Copiado' : 'Copiar PIX'}</button></div></div> : <div className="manual-pix-live-preview__error">{manualPixPreview.error}</div>}</div>}
        </section>}
         </fieldset>
         <div className="master-modal-actions"><button type="button" className="secondary-button" onClick={() => setManualOrderOpen(false)} disabled={manualSaving}>Cancelar</button><button className="primary-button" type="submit" disabled={manualSaving || manualLocationsLoading || !stockLocations.length || !manualLocationId || !manualItems.length || (manualOrderMode === 'scheduled' && !manualOrder.customerName.trim())}>{manualSaving ? 'Salvando...' : `Registrar ${manualOrderMode === 'quick' ? 'venda' : 'pedido'} · ${currency.format(manualSubtotal)}`}</button></div>
        </motion.form>
      </motion.div>}
    </AnimatePresence>
    <AnimatePresence>
      {manualPixView && <motion.div className="modal-overlay" role="presentation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
        <motion.section ref={manualPixRef} tabIndex={-1} className="master-modal manual-pix-result-modal" role="dialog" aria-modal="true" aria-labelledby="manual-pix-result-title" initial={{ opacity: 0, y: 10, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.985 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
          <button type="button" className="modal-close" aria-label="Fechar PIX do pedido avulso" onClick={() => setManualPixView(null)}><X/></button>
          <span className="eyebrow">PAGAMENTO DO PEDIDO AVULSO</span>
          <h2 id="manual-pix-result-title">PIX do pedido #{formatOrderNumber(manualPixView.orderNumber)}</h2>
          <InfoHint>Use este QR Code ou o PIX Copia e Cola para enviar a cobrança ao cliente. O recebimento ainda deve ser conferido no painel.</InfoHint>
          {manualPixView.payload ? <>
            {manualPixQrCode ? <img className="manual-pix-result-qr" src={manualPixQrCode} alt={`QR Code PIX no valor de ${currency.format(manualPixView.total)}`} /> : manualPixQrCodeError ? <div className="manual-pix-live-preview__error">{manualPixQrCodeError}</div> : <div className="manual-pix-result-loading"><QrCode size={18}/>Gerando QR Code…</div>}
            <strong>Total: {currency.format(manualPixView.total)}</strong>
            <PixCopyButton key={manualPixView.orderId} value={manualPixView.payload}/>
            {paymentLinksEnabled && <button type="button" className="primary-button" disabled={sharingPix} onClick={() => void sharePaymentLink(manualPixView)}><Share2 size={16}/>{sharingPix ? 'Preparando link…' : 'Compartilhar link de pagamento'}</button>}
            {paymentLinkError && <p role="alert">{paymentLinkError} Use o QR ou o código acima enquanto isso.</p>}
            {paymentLink && <CopyableText key={paymentLink} value={paymentLink} label="Link de pagamento" copyLabel="Copiar link de pagamento" instructions="Envie este link ao cliente. Ele poderá conferir o valor e copiar o Pix em um toque." copiedMessage="Link copiado. Cole na conversa com o cliente."/>}
            {manualPixQrCode && <button type="button" className="secondary-button pix-share-button" disabled={sharingPix} onClick={() => void sharePix(manualPixView, manualPixQrCode)}><Share2 size={16}/>{sharingPix ? 'Preparando...' : 'Compartilhar QR Code + texto'}</button>}
          </> : <div className="form-error">{manualPixView.error || 'Configure uma chave PIX ou um PIX Copia e Cola válido nas configurações da loja para gerar a cobrança com valor.'}</div>}
          <div className="master-modal-actions"><button type="button" className="primary-button" onClick={() => setManualPixView(null)}>Concluir</button></div>
        </motion.section>
      </motion.div>}
    </AnimatePresence>
    <AnimatePresence>
      {paymentPixView && <motion.div className="modal-overlay" role="presentation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
        <motion.section ref={paymentPixRef} tabIndex={-1} className="master-modal manual-pix-result-modal" role="dialog" aria-modal="true" aria-labelledby="payment-pix-result-title" initial={{ opacity: 0, y: 10, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.985 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
          <button type="button" className="modal-close" aria-label="Fechar PIX do pedido" onClick={() => setPaymentPixView(null)}><X/></button>
          <span className="eyebrow">CONFERÊNCIA FINANCEIRA</span>
          <h2 id="payment-pix-result-title">PIX do pedido #{formatOrderNumber(paymentPixView.orderNumber)}</h2>
          <InfoHint>Confira este valor com o comprovante recebido antes de confirmar o pagamento do cliente.</InfoHint>
          {paymentPixView.payload ? <>
            {paymentPixQrCode ? <img className="manual-pix-result-qr" src={paymentPixQrCode} alt={`QR Code PIX no valor de ${currency.format(paymentPixView.total)}`} /> : paymentPixQrCodeError ? <div className="manual-pix-live-preview__error">{paymentPixQrCodeError}</div> : <div className="manual-pix-result-loading"><QrCode size={18}/>Gerando QR Code…</div>}
            <strong>Total: {currency.format(paymentPixView.total)}</strong>
            <PixCopyButton key={paymentPixView.orderId} value={paymentPixView.payload}/>
            {paymentLinksEnabled && <button type="button" className="primary-button" disabled={sharingPix} onClick={() => void sharePaymentLink(paymentPixView)}><Share2 size={16}/>{sharingPix ? 'Preparando link…' : 'Compartilhar link de pagamento'}</button>}
            {paymentLinkError && <p role="alert">{paymentLinkError} Use o QR ou o código acima enquanto isso.</p>}
            {paymentLink && <CopyableText key={paymentLink} value={paymentLink} label="Link de pagamento" copyLabel="Copiar link de pagamento" instructions="Envie este link ao cliente. Ele poderá conferir o valor e copiar o Pix em um toque." copiedMessage="Link copiado. Cole na conversa com o cliente."/>}
            {paymentPixQrCode && <button type="button" className="secondary-button pix-share-button" disabled={sharingPix} onClick={() => void sharePix(paymentPixView, paymentPixQrCode)}><Share2 size={16}/>{sharingPix ? 'Preparando...' : 'Compartilhar QR Code + texto'}</button>}
          </> : <div className="form-error">{paymentPixView.error || 'Configure uma chave PIX ou um PIX Copia e Cola válido nas configurações da loja para gerar a cobrança com valor.'}</div>}
          <div className="master-modal-actions"><button type="button" className="primary-button" onClick={() => setPaymentPixView(null)}>Concluir</button></div>
        </motion.section>
      </motion.div>}
    </AnimatePresence>
  </>;
}

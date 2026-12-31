import CartOptionSummary from '../../components/CartOptionSummary';
import { receiptContactsEnabled } from '../../services/receiptContactsApi';
import { AlertCircle, ArrowLeft, Banknote, CheckCircle2, CreditCard, LocateFixed, LockKeyhole, LoaderCircle, MapPin, QrCode, ShieldCheck, ShoppingBag, Store, Truck, UserRound } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { QuantityControl } from '../../components/QuantityControl';
import { cartLineLimit, availableStock, canScheduleStockShortage, isEventLine, isProductAvailable } from '../../utils/cartAvailability';
import './checkout-simple.css';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { calculateCartSubtotal, cartItemUnitTotal, useCart } from '../../contexts/CartContext';
import { useStore } from '../../contexts/StoreContext';
import { PLATFORM_BRAND } from '../../lib/brand';
import { useToast } from '../../contexts/ToastContext';
import { appConfig } from '../../lib/config';
import { getAnalyticsSessionId, trackPublicEvent } from '../../services/analyticsApi';
import { lookupCep } from '../../services/cepApi';
import { lookupCurrentLocationAddress } from '../../services/geolocationApi';
import type { CheckoutData, OptionGroup, OrderConfirmation, PartyOrderConfig, PaymentMethod } from '../../types';
import { currency, formatProductName, roundMoney } from '../../utils/format';
import { saveOrderConfirmation } from '../../utils/orderConfirmation';
import { buildPixCopyPasteWithAmount, buildStaticPixCopyPaste } from '../../utils/pix';
import { buildWhatsAppMessage } from '../../utils/whatsapp';
import { storefrontPath } from '../../utils/storefrontRoute';
import { normalizeText } from '../../utils/text';
import { getStoreOpenStatus } from '../../utils/storeHours';
import { clearCustomerCheckoutProfile, clearRecentOrder, loadCustomerCheckoutProfile, saveCustomerCheckoutProfile, saveRecentOrder } from '../../utils/customerSales';
import { loadFulfillmentPreference } from '../../utils/fulfillmentPreference';
import { PickupPointSelector } from './PickupPointSelector';
import { pointStock, usePickupAvailability } from './usePickupAvailability';
import '../../components/checkout/checkout-refinements.css';
import '../../styles/operational-summary.css';
import { catalogNavigationLabels, getBusinessSegment } from '../../segments/businessSegments';
import { buildPresencialPitch, canFastTrackExpressStep, isExpressPickupMode } from '../../utils/presencialFlow';
import { getActiveTable } from '../../utils/tableSession';

const initial: CheckoutData = {
  customerName: '', customerPhone: '', customerEmail: '', fulfillment: 'delivery', zipCode: '', street: '', addressNumber: '', complement: '',
  neighborhood: '', deliveryZoneId: '', deliveryFee: 0, deliveryCity: '', deliveryState: '', referencePoint: '', notes: '', paymentMethod: 'pix',
  needsChange: false, changeFor: null, scheduledFor: '', flexibleTimingConfirmed: false, scheduledForExplicit: false, reviewConfirmed: false, customerInstagram: '', acquisitionSource: undefined,
};

const REQUEST_KEY_PREFIX = 'foodservice_checkout_request_v1';
const requestKey = (storeId: string) => `${REQUEST_KEY_PREFIX}:${storeId}`;
const DRAFT_KEY_PREFIX = 'foodweb_checkout_draft_v1';
const draftKey = (storeId: string) => `${DRAFT_KEY_PREFIX}:${storeId}`;
const rememberKey = (storeId: string) => `foodweb_checkout_remember_v1:${storeId}`;
const newRequestId = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
const localDateTimeInputValue = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const PARTY_CONFIG_GROUP = '__foodweb_party_order_config__';
const readPartyConfig = (groups: OptionGroup[]): PartyOrderConfig | undefined => {
  const raw = groups.find((group) => group.name === PARTY_CONFIG_GROUP)?.description;
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<PartyOrderConfig>;
    if (!parsed.enabled) return undefined;
    return {
      enabled: true,
      pricePerGram: Math.max(0, Number(parsed.pricePerGram) || 0),
      packageWeightGrams: Math.max(1, Math.trunc(Number(parsed.packageWeightGrams) || 100)),
      minimumPackages: Math.max(1, Math.trunc(Number(parsed.minimumPackages) || 1)),
      leadTimeDays: Math.max(0, Math.trunc(Number(parsed.leadTimeDays) || 0)),
      artworkInstructions: String(parsed.artworkInstructions || ''),
    };
  } catch {
    return undefined;
  }
};

export default function Checkout({ embedded = false, sharedPickup }: { embedded?: boolean; sharedPickup?: ReturnType<typeof usePickupAvailability> } = {}) {
  const { items: allItems, clear, removeItem, updateQuantity,receiptSourceCode } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();
  const quickId = embedded ? null : searchParams.get('quick');
  const quickQuantity = Math.max(1, Math.min(99, Number(searchParams.get('qty')) || 1));
  const items = quickId ? allItems.filter((item) => item.id === quickId).map((item) => ({ ...item, quantity: Math.min(item.quantity, quickQuantity) })) : allItems;
  const subtotal = calculateCartSubtotal(items);
  const { settings, products, deliveryZones, registerOrder, loading, storeBasePath } = useStore();
  const segment = getBusinessSegment(settings.visualTheme).id;
  const isPrinting3d = segment === 'printing3d';
  const isFlorist = segment === 'florist';
  const catalogLabels = catalogNavigationLabels(settings.visualTheme);
  const checkoutRequestKey = `${requestKey(settings.id)}:${quickId || 'cart'}`;
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState<CheckoutData>(initial);
  const [fulfillmentChosen, setFulfillmentChosen] = useState(false);
  const localPickup = usePickupAvailability(!sharedPickup);
  const pickup = sharedPickup ?? localPickup;
  const [saving, setSaving] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationHint, setLocationHint] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [requestId, setRequestId] = useState('');
  const [rememberCustomer, setRememberCustomer] = useState(true);
  const [draftReadyForStore, setDraftReadyForStore] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [step, setStep] = useState(0);
  const [summaryOpen, setSummaryOpen] = useState(false);
  useEffect(() => { if (step === 1) setSummaryOpen(true); }, [step]);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const trackedCheckout = useRef(false);
  const appliedQr = useRef('');
  useEffect(() => {
    const key = `${settings.id}:${searchParams.get('ponto') || ''}`;
    if (settings.pickupEnabled && pickup.identifiedByQr && appliedQr.current !== key) {
      appliedQr.current = key;
      setForm(current => ({ ...current, fulfillment: 'pickup' }));
    } else if (settings.pickupEnabled && getActiveTable(settings.id)) {
      setForm(current => (current.fulfillment === 'pickup' ? current : { ...current, fulfillment: 'pickup' }));
      setFulfillmentChosen(true);
    }
  }, [settings.id, settings.pickupEnabled, pickup.identifiedByQr, searchParams]);

  const update = <K extends keyof CheckoutData>(key: K, value: CheckoutData[K]) => {
    setSubmitError('');
    setForm((current) => ({ ...current, [key]: value }));
  };
  useEffect(() => {
    setForm((current) => current.pickupLocationId === pickup.pickupLocationId ? current : { ...current, pickupLocationId: pickup.pickupLocationId });
  }, [pickup.pickupLocationId]);

  const onTurnstileToken = useCallback((token: string) => setTurnstileToken(token), []);

  useEffect(() => {
    if (!settings.id) return;
    const profile = loadCustomerCheckoutProfile(settings.id);
    let draft: Partial<CheckoutData> = {};
    try {
      const stored = sessionStorage.getItem(draftKey(settings.id)) || localStorage.getItem(draftKey(settings.id));
      localStorage.removeItem(draftKey(settings.id));
      if (stored) draft = JSON.parse(stored) as Partial<CheckoutData>;
    } catch { /* storage indisponível ou rascunho antigo inválido */ }
    const preferredFulfillment = loadFulfillmentPreference(settings.id);
    const normalizedDraft = { ...draft };
    // Versões anteriores preenchiam automaticamente o horário quando a loja
    // estava fechada. Não reutilize esse valor como se tivesse sido escolhido
    // pelo cliente, pois ele pode estar fora da janela real da loja.
    if (normalizedDraft.scheduledFor && normalizedDraft.scheduledForExplicit !== true) {
      normalizedDraft.scheduledFor = '';
      normalizedDraft.scheduledForExplicit = false;
      normalizedDraft.flexibleTimingConfirmed = false;
    } else if (normalizedDraft.scheduledFor && new Date(normalizedDraft.scheduledFor).getTime() <= Date.now()) {
      normalizedDraft.scheduledFor = '';
      normalizedDraft.scheduledForExplicit = false;
      normalizedDraft.flexibleTimingConfirmed = false;
    }
    if (!pickup.pickupLocationId && normalizedDraft.pickupLocationId && !searchParams.get('ponto')) pickup.setPickupLocationId(normalizedDraft.pickupLocationId);
    setDraftReadyForStore('');
    setForm({ ...initial, ...(profile || {}), ...normalizedDraft, pickupLocationId: pickup.pickupLocationId, ...(preferredFulfillment ? { fulfillment: preferredFulfillment } : {}), deliveryFee: 0 });
    try { setRememberCustomer(sessionStorage.getItem(rememberKey(settings.id)) !== 'false'); }
    catch { setRememberCustomer(true); }
    setDraftReadyForStore(settings.id);
    try {
      const key = checkoutRequestKey;
      const existing = sessionStorage.getItem(key);
      const value = existing || newRequestId();
      if (!existing) sessionStorage.setItem(key, value);
      setRequestId(value);
    } catch { setRequestId(newRequestId()); }
  }, [settings.id, checkoutRequestKey]);

  useEffect(() => {
    if (!settings.id || draftReadyForStore !== settings.id) return;
    const timer = window.setTimeout(() => {
      try {
        // O rascunho não contém token antifraude nem qualquer dado de pagamento.
        sessionStorage.setItem(draftKey(settings.id), JSON.stringify(form));
      } catch { /* modo privado ou cota do navegador esgotada */ }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draftReadyForStore, form, settings.id]);

  useEffect(() => {
    if (!loading && items.length && settings.id && (!embedded || fulfillmentChosen) && !trackedCheckout.current) {
      trackedCheckout.current = true;
      void trackPublicEvent(settings.id, 'checkout_started');
    }
  }, [loading, items.length, settings.id, embedded, fulfillmentChosen]);

  useEffect(() => {
    if (form.fulfillment === 'delivery' && !settings.deliveryEnabled && settings.pickupEnabled) update('fulfillment', 'pickup');
    if (form.fulfillment === 'pickup' && !settings.pickupEnabled && settings.deliveryEnabled) update('fulfillment', 'delivery');
  }, [settings.deliveryEnabled, settings.pickupEnabled]);

  const enabledPayments = useMemo(() => {
    const available = new Set<PaymentMethod>();
    if (settings.pixEnabled && settings.showPixBeforeConfirmation) available.add('pix');
    if (settings.cardPaymentEnabled && settings.showWhatsApp !== false && Boolean(settings.whatsapp?.trim())) available.add('card');
    if (settings.cashPaymentEnabled) available.add('cash');
    if (settings.confirmationPaymentEnabled) available.add('confirm');
    return settings.paymentMethodOrder.filter((method) => available.has(method));
  }, [settings]);

  useEffect(() => {
    if (enabledPayments.length && !enabledPayments.includes(form.paymentMethod)) update('paymentMethod', enabledPayments[0]);
  }, [enabledPayments, form.paymentMethod]);

  const selectedZone = deliveryZones.find((zone) => zone.id === form.deliveryZoneId && zone.active);
  const deliveryFeePending = form.fulfillment === 'delivery' && !selectedZone;
  const deliveryFee = form.fulfillment === 'delivery' ? selectedZone?.fee ?? 0 : 0;
  const total = roundMoney(subtotal + deliveryFee);
  const changeAmount = form.paymentMethod === 'cash' && form.needsChange && form.changeFor ? roundMoney(form.changeFor - total) : 0;
  const isDoceLuaPilot = settings.slug === 'doce-lua' || normalizeText(settings.name) === 'docelua';
  const whatsappAvailable = settings.showWhatsApp !== false && Boolean(settings.whatsapp?.trim());
  const openStatus = getStoreOpenStatus(settings.openingSchedule, new Date(), { start: settings.pickupStartTime || '07:00', end: settings.pickupEndTime || '22:00' });
  const additionalPrep = items.reduce((max, item) => Math.max(max, products.find((product) => product.id === item.productId)?.preparationTimeMinutes || 0), 0);
  const stockFor = (product: typeof products[number]) => availableStock(product, form.fulfillment === 'pickup' && pickup.selectedPoint ? pickup.availability === null ? null : Number(pointStock(pickup.availability,product.id)?.available ?? 0) : undefined);
  const stockShortages = items.flatMap(item => {
    const product=products.find(candidate=>candidate.id===item.productId);
    if(!product?.trackStock) return [];
    const stock=stockFor(product);
    const requested=items.filter(candidate=>candidate.productId===item.productId&&isEventLine(candidate)===isEventLine(item)).reduce((sum,candidate)=>sum+candidate.quantity,0);
    return stock!==null&&stock<requested ? [{product,stock,eventMode:isEventLine(item)}] : [];
  });
  const pointInsufficientItems=stockShortages.filter(({product,stock,eventMode})=>!canScheduleStockShortage(product,stock,eventMode));
  const stockUnavailableItems=stockShortages.filter(({product,stock,eventMode})=>canScheduleStockShortage(product,stock,eventMode));
  const stockSchedulingRequired=stockUnavailableItems.length>0;
  const stockLeadDays=stockUnavailableItems.reduce((max,{product,eventMode})=>Math.max(max,eventMode?(product.partyOrderConfig?.leadTimeDays??1):product.productionDays??1),1);
  const partyOrderItems = items.map((item) => {
    const product = products.find((candidate) => candidate.id === item.productId);
    return { item, config: isEventLine(item) ? (product?.partyOrderConfig?.enabled ? product.partyOrderConfig : readPartyConfig(product?.optionGroups || [])) : undefined };
  }).filter((entry): entry is { item: typeof items[number]; config: PartyOrderConfig } => Boolean(entry.config));
  const partySchedulingRequired = partyOrderItems.length > 0;
  const partyLeadTimeDays = partyOrderItems.reduce((max, entry) => Math.max(max, entry.config.leadTimeDays), 0);
  const parseTimeMinutes = (value: string | undefined, fallback: number | null = null) => {
    if (!value || !/^\d{2}:\d{2}$/.test(value)) return fallback;
    const minutes = Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
    return minutes >= 0 && minutes < 1440 ? minutes : fallback;
  };
  const deliveryStartMinutes = parseTimeMinutes(settings.deliveryStartTime);
  const pickupStartMinutes = parseTimeMinutes(settings.pickupStartTime, 7 * 60);
  const pickupEndMinutes = parseTimeMinutes(settings.pickupEndTime, 22 * 60);
  const isWithinWindow = (minutes: number | null, start: number | null, end: number | null) => {
    if (minutes == null || start == null || end == null) return true;
    return end > start ? minutes >= start && minutes < end : minutes >= start || minutes < end;
  };
  const nowTimeParts = (() => {
    try {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: settings.openingSchedule.timezone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
      const hour = Number(parts.find((part) => part.type === 'hour')?.value || 0) % 24;
      return hour * 60 + Number(parts.find((part) => part.type === 'minute')?.value || 0);
    } catch { return new Date().getHours() * 60 + new Date().getMinutes(); }
  })();
  const scheduledTimeMinutes = form.scheduledFor ? (() => { const date = new Date(form.scheduledFor); return Number.isNaN(date.getTime()) ? null : date.getHours() * 60 + date.getMinutes(); })() : null;
  const currentBeforeDeliveryStart = form.fulfillment === 'delivery' && deliveryStartMinutes != null && nowTimeParts < deliveryStartMinutes;
  const scheduledDeliveryBeforeStart = form.fulfillment === 'delivery' && Boolean(form.scheduledFor) && deliveryStartMinutes != null && (scheduledTimeMinutes == null || scheduledTimeMinutes < deliveryStartMinutes);
  const currentOutsidePickupWindow = form.fulfillment === 'pickup' && !isWithinWindow(nowTimeParts, pickupStartMinutes, pickupEndMinutes);
  const scheduledOutsidePickupWindow = form.fulfillment === 'pickup' && Boolean(form.scheduledFor) && !isWithinWindow(scheduledTimeMinutes, pickupStartMinutes, pickupEndMinutes);
  const outsideHours = form.fulfillment === 'pickup' ? currentOutsidePickupWindow : !openStatus.open;
  const flexibleTimingAvailable = settings.allowScheduledOrders && form.fulfillment === 'delivery' && (outsideHours || currentBeforeDeliveryStart);
  const flexibleTimingRequired = flexibleTimingAvailable && !form.scheduledFor && !stockSchedulingRequired && !partySchedulingRequired;
  const timingConfirmationLabel = form.fulfillment === 'delivery'
    ? settings.deliveryStartTime
      ? `Sem agendar, a entrega será feita quando possível a partir das ${settings.deliveryStartTime}.`
      : 'Sem agendar, a entrega será feita quando a loja puder atender.'
    : `Sem agendar, a retirada ficará disponível das ${settings.pickupStartTime || '07:00'} às ${settings.pickupEndTime || '22:00'}. ${settings.hidePublicAddress ? (settings.pickupInstructions || '') : ''}`;
  const tomorrowStart = new Date();
  tomorrowStart.setHours(0, 0, 0, 0);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const estimatedMin = settings.averagePreparationMin + additionalPrep;
  const estimatedMax = settings.averagePreparationMax + additionalPrep;
  const scheduleMinimum = (() => {
    const base = stockSchedulingRequired || (form.fulfillment === 'pickup' && nowTimeParts >= (pickupEndMinutes ?? 22 * 60)) ? new Date(tomorrowStart) : new Date(Date.now() + 30 * 60 * 1000);
    if (form.fulfillment === 'pickup' && pickupStartMinutes != null && nowTimeParts < pickupStartMinutes) {
      const pickupStart = new Date();
      pickupStart.setHours(Math.floor(pickupStartMinutes / 60), pickupStartMinutes % 60, 0, 0);
      if (pickupStart > base) base.setTime(pickupStart.getTime());
    }
    if ((partySchedulingRequired || stockSchedulingRequired) && Math.max(partyLeadTimeDays, stockSchedulingRequired?stockLeadDays:0) > 0) {
      const partyMinimum = new Date();
      partyMinimum.setHours(0, 0, 0, 0);
      partyMinimum.setDate(partyMinimum.getDate() + Math.max(partyLeadTimeDays,stockSchedulingRequired?stockLeadDays:0));
      if (partyMinimum > base) base.setTime(partyMinimum.getTime());
    }
    if (form.fulfillment !== 'delivery' || deliveryStartMinutes == null) return base;
    const deliveryStart = new Date(base);
    deliveryStart.setHours(Math.floor(deliveryStartMinutes / 60), deliveryStartMinutes % 60, 0, 0);
    return deliveryStart > base ? deliveryStart : base;
  })();
  const scheduleRequired = stockSchedulingRequired || partySchedulingRequired || (form.fulfillment === 'pickup' && outsideHours);
  const showScheduleField = scheduleRequired || (settings.allowScheduledOrders && (outsideHours || currentBeforeDeliveryStart || Boolean(form.scheduledFor)));
  const scheduleNoticeVisible = scheduleRequired || outsideHours || currentBeforeDeliveryStart || Boolean(form.scheduledFor);
  const expressPickup = isExpressPickupMode({
    identifiedByQr: pickup.identifiedByQr,
    fulfillment: form.fulfillment,
    hasSelectedPoint: Boolean(pickup.selectedPoint),
  });
  const expressReady = canFastTrackExpressStep({
    expressMode: expressPickup,
    customerName: form.customerName,
    customerPhone: form.customerPhone,
    scheduleRequired,
    flexibleTimingRequired,
    pointInsufficientCount: pointInsufficientItems.length,
  });
  const expressPitch = buildPresencialPitch({
    pointName: pickup.selectedPoint?.name,
    pixEnabled: settings.pixEnabled && settings.showPixBeforeConfirmation,
  });

  const selectFulfillment = (fulfillment: CheckoutData['fulfillment']) => {
    setFulfillmentChosen(true);
    setSubmitError('');
    setForm((current) => ({
      ...current,
      fulfillment,
      // A confirmação depende da modalidade escolhida. O cliente pode informar
      // um novo horário, mas nunca carregamos automaticamente um horário inválido.
      scheduledFor: embedded && current.fulfillment === fulfillment ? current.scheduledFor : '',
      scheduledForExplicit: embedded && current.fulfillment === fulfillment ? current.scheduledForExplicit : false,
      flexibleTimingConfirmed: embedded && current.fulfillment === fulfillment ? current.flexibleTimingConfirmed : false,
    }));
  };

  const findZoneByNeighborhood = (name: string) => {
    const normalized = normalizeText(name);
    return deliveryZones.find((zone) => zone.active && [zone.name, ...zone.aliases].some((alias) => normalizeText(alias) === normalized));
  };

  const searchCep = async () => {
    if (form.zipCode.replace(/\D/g, '').length !== 8) { showToast('Informe um CEP com 8 dígitos.', 'error'); return; }
    setCepLoading(true);
    try {
      const address = await lookupCep(form.zipCode);
      const matched = findZoneByNeighborhood(address.neighborhood);
      setForm((current) => ({ ...current, zipCode: address.cep, street: address.street, complement: current.complement || address.complement, neighborhood: matched?.name || address.neighborhood, deliveryZoneId: matched?.id || '', deliveryFee: matched?.fee || 0, deliveryCity: address.city, deliveryState: address.state }));
      if (!matched && address.neighborhood) showToast('CEP localizado. Selecione uma área de entrega disponível.', 'info');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Falha ao consultar CEP.', 'error'); }
    finally { setCepLoading(false); }
  };

  const useCurrentLocation = async () => {
    setLocationLoading(true);
    setLocationHint('');
    try {
      const suggestion = await lookupCurrentLocationAddress();
      let normalized = suggestion;
      if (suggestion.zipCode.length === 8) {
        try {
          const byCep = await lookupCep(suggestion.zipCode);
          normalized = { ...suggestion, zipCode: byCep.cep, street: byCep.street || suggestion.street, neighborhood: byCep.neighborhood || suggestion.neighborhood, city: byCep.city || suggestion.city, state: byCep.state || suggestion.state };
        } catch {
          // A sugestão de GPS ainda pode ajudar quando o CEP não responder.
        }
      }
      const matched = normalized.neighborhood ? findZoneByNeighborhood(normalized.neighborhood) : undefined;
      setForm((current) => ({
        ...current,
        zipCode: normalized.zipCode || current.zipCode,
        street: normalized.street || current.street,
        neighborhood: normalized.neighborhood || current.neighborhood,
        deliveryZoneId: matched?.id || current.deliveryZoneId,
        deliveryFee: matched?.fee ?? current.deliveryFee,
        deliveryCity: normalized.city || current.deliveryCity,
        deliveryState: normalized.state || current.deliveryState,
      }));
      setLocationHint(matched ? 'Endereço sugerido pela sua localização. Confira rua, número e área de entrega.' : 'Endereço sugerido pela sua localização. Confira os dados e selecione a área de entrega.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível usar sua localização. Informe o CEP manualmente.';
      setLocationHint(message);
      showToast(message, 'error');
    } finally {
      setLocationLoading(false);
    }
  };

  const validateStep = (currentStep: number) => {
    if (currentStep === 0) {
      if (embedded && !fulfillmentChosen) return 'Escolha entrega ou retirada.';
      if (!items.length) return 'Seu carrinho está vazio.';
      if (receiptContactsEnabled && receiptSourceCode) {
        if (pickup.pointsLoading) return 'Aguarde a consulta do ponto de origem do comprovante.';
        if (pickup.pointsError) return pickup.pointsError;
        if (!pickup.points.some(p => p.short_code.toUpperCase() === receiptSourceCode)) return 'O ponto do link está indisponível. Abra o link geral da loja ou confira outro link antes de confirmar.';
      }
      if (form.fulfillment === 'pickup' && pickup.pointsLoading) return 'Aguarde a consulta dos pontos de retirada.';
      if (form.fulfillment === 'pickup' && pickup.pointsError) return pickup.pointsError;
      if (items.some(item=>{const product=products.find(p=>p.id===item.productId);return !product||!isProductAvailable(product,isEventLine(item));})) return 'Um produto não está disponível para a modalidade escolhida. Revise o carrinho.';
      if (partyOrderItems.some(({item,config})=>item.quantity<config.minimumPackages)) return 'Confira a quantidade mínima de pacotes de cada encomenda para evento.';
      if (pointInsufficientItems.length) return `Estoque insuficiente${pickup.selectedPoint&&form.fulfillment==='pickup'?` em ${pickup.selectedPoint.name}`:''}. Ajuste as quantidades ou escolha outro ponto.`;
      if (form.customerName.trim().length < 2) return 'Informe seu nome.';
      const phoneDigits = form.customerPhone.replace(/\D/g, '');
      if (phoneDigits.length < 10 || phoneDigits.length > 15) return 'Informe um telefone válido.';
      if (form.customerEmail && !/^\S+@\S+\.\S+$/.test(form.customerEmail.trim())) return 'Confira o e-mail informado ou deixe esse campo em branco.';
      if (outsideHours && !settings.allowScheduledOrders) return form.fulfillment === 'pickup' ? `A retirada funciona das ${settings.pickupStartTime || '07:00'} às ${settings.pickupEndTime || '22:00'}.` : `${settings.name} está fechada agora. ${openStatus.detail}.`;
      if (form.scheduledFor && new Date(form.scheduledFor).getTime() <= Date.now()) return 'O agendamento precisa estar no futuro.';
      if (stockSchedulingRequired && (!form.scheduledFor || new Date(form.scheduledFor).getTime() < scheduleMinimum.getTime())) return 'Há item sob encomenda. Escolha uma data a partir do prazo mínimo informado.';
      if (partySchedulingRequired && (!form.scheduledFor || new Date(form.scheduledFor).getTime() < scheduleMinimum.getTime())) return partyLeadTimeDays > 0 ? `Esta encomenda para festa precisa ser agendada com pelo menos ${partyLeadTimeDays} dia${partyLeadTimeDays === 1 ? '' : 's'} de antecedência.` : 'Escolha um horário futuro para esta encomenda para festa.';
      if (scheduleRequired && !form.scheduledFor) return form.fulfillment === 'pickup' ? `A retirada funciona das ${settings.pickupStartTime || '07:00'} às ${settings.pickupEndTime || '22:00'}. Escolha um horário para agendar.` : 'Escolha um horário para agendar este pedido.';
      if (scheduledDeliveryBeforeStart) return `As entregas começam às ${settings.deliveryStartTime}. Escolha um horário de entrega a partir desse horário.`;
      if (scheduledOutsidePickupWindow) return `A retirada funciona das ${settings.pickupStartTime || '07:00'} às ${settings.pickupEndTime || '22:00'}. Escolha um horário dentro dessa janela.`;
      if ((outsideHours || currentBeforeDeliveryStart) && !settings.allowScheduledOrders) return currentBeforeDeliveryStart ? `As entregas começam às ${settings.deliveryStartTime}. Se não quiser aguardar, selecione retirada.` : form.fulfillment === 'pickup' ? `A retirada funciona das ${settings.pickupStartTime || '07:00'} às ${settings.pickupEndTime || '22:00'}.` : `${settings.name} está fechada agora. ${openStatus.detail}.`;
      if (flexibleTimingRequired && !form.flexibleTimingConfirmed) return `Confirme que aceita o atendimento conforme a próxima janela disponível. ${timingConfirmationLabel}`;
      if (form.fulfillment === 'delivery') {
        if (!settings.deliveryEnabled) return 'Delivery está desativado nesta loja.';
        if (!form.deliveryZoneId || !selectedZone) return 'Selecione uma área de entrega disponível.';
        if (!form.street.trim() || !form.addressNumber.trim()) return 'Informe rua e número da entrega.';
      } else if (!settings.pickupEnabled) return 'Retirada está desativada nesta loja.';
      return '';
    }
    if (!enabledPayments.includes(form.paymentMethod)) return 'Selecione uma forma de pagamento disponível.';
    if (form.paymentMethod === 'cash' && form.needsChange && (!form.changeFor || form.changeFor <= total)) return 'O valor para troco deve ser maior que o total do pedido.';
    if (settings.minimumOrder > 0 && subtotal < settings.minimumOrder) return `O pedido mínimo é ${currency.format(settings.minimumOrder)}.`;
    if (!isDoceLuaPilot && !form.reviewConfirmed) return 'Confirme que revisou o pedido antes de finalizar.';
    if (appConfig.turnstileSiteKey && !turnstileToken) return 'Conclua a verificação anti-spam.';
    return '';
  };

  const changeStep = (next: number) => {
    if (next > step) {
      const error = validateStep(0);
      if (error) {
        setSubmitError(error);
        window.requestAnimationFrame(() => document.querySelector<HTMLElement>('.checkout-inline-error')?.focus());
        return;
      }
    }
    setSubmitError('');
    setStep(next);
    window.requestAnimationFrame(() => {
      stepHeading.current?.focus();
      stepHeading.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (step === 0) { changeStep(1); return; }
    const invalidStep = [0, 1].find((index) => Boolean(validateStep(index)));
    const error = invalidStep === undefined ? '' : validateStep(invalidStep);
    if (error) {
      if (invalidStep !== undefined) setStep(invalidStep);
      setSubmitError(error);
      showToast(error, 'error');
      window.requestAnimationFrame(() => { const alert=document.querySelector<HTMLElement>('.checkout-inline-error'); alert?.focus(); alert?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); });
      return;
    }
    setSubmitError('');
    setSaving(true);
    try {
      if (form.fulfillment === 'pickup' && pickup.selectedPoint) {
        const fresh = await pickup.revalidate(pickup.selectedPoint.id);
        const unavailable = items.find((item) => {
          const product = products.find((candidate) => candidate.id === item.productId);
          if (!product?.trackStock) return false;
          const row = pointStock(fresh, item.productId);
          const requested = items.filter((candidate) => candidate.productId === item.productId && isEventLine(candidate)===isEventLine(item)).reduce((sum, candidate) => sum + candidate.quantity, 0);
          return row && Number(row.available) < requested && (!canScheduleStockShortage(product,Number(row.available),isEventLine(item)) || !form.scheduledFor || new Date(form.scheduledFor).getTime()<scheduleMinimum.getTime());
        });
        if (unavailable) throw new Error(`${unavailable.productName} está sem quantidade suficiente em ${pickup.selectedPoint.name}. Ajuste o carrinho ou escolha outro ponto.`);
      }
      // A Doce Lua não exibe o checkbox de revisão no piloto, mas o registro
      // continua marcado como revisado para manter compatibilidade com o demo.
      const activeTable = getActiveTable(settings.id);
      const notesWithTable = activeTable && !/^\[Mesa\s+/i.test(form.notes || '')
        ? `[Mesa ${activeTable}]${form.notes?.trim() ? ` ${form.notes.trim()}` : ''}`
        : form.notes;
      const payloadForm: CheckoutData = { ...form, notes: notesWithTable, receiptPickupLocationId: receiptContactsEnabled ? pickup.points.find(p=>p.short_code.toUpperCase()===receiptSourceCode)?.id : undefined, pickupLocationId: form.fulfillment === 'pickup' ? pickup.selectedPoint?.id : undefined, deliveryFee, reviewConfirmed: form.reviewConfirmed || isDoceLuaPilot };
      const result = await registerOrder(settings, items, payloadForm, subtotal, {
        turnstileToken,
        analyticsSessionId: getAnalyticsSessionId(settings.id),
        requestId,
      });
      const orderMessage = buildWhatsAppMessage(items, payloadForm, settings, result.orderNumber);
      let pixPayload = '';
      let pixGenerationError = '';
      let pixReceiptMode = settings.pixReceiptMode;
      let pixCopyPaste = settings.pixCopyPaste;
      if (form.paymentMethod === 'pix') {
        try {
          pixPayload = settings.pixReceiptMode === 'copy_paste'
            ? buildPixCopyPasteWithAmount(settings.pixCopyPaste, result.total)
            : buildStaticPixCopyPaste({
              key: settings.pixKey,
              receiver: settings.pixReceiver,
              city: settings.city || 'Linhares',
              amount: result.total,
              txid: `PED${result.orderNumber}`,
            });
        } catch (pixError) {
          // Um PIX Copia e Cola base pode estar inválido ou desatualizado.
          // Tenta gerar um payload estático pela chave antes de informar o cliente.
          if (settings.pixReceiptMode === 'copy_paste' && settings.pixKey.trim()) {
            try {
              pixPayload = buildStaticPixCopyPaste({
                key: settings.pixKey,
                receiver: settings.pixReceiver,
                city: settings.city || 'Linhares',
                amount: result.total,
                txid: `PED${result.orderNumber}`,
              });
              pixReceiptMode = 'copy_paste';
              pixCopyPaste = pixPayload;
            } catch (fallbackError) {
              pixGenerationError = fallbackError instanceof Error ? fallbackError.message : pixError instanceof Error ? pixError.message : 'Não foi possível gerar o PIX com valor.';
            }
          } else {
            pixGenerationError = pixError instanceof Error ? pixError.message : 'Não foi possível gerar o PIX com valor.';
          }
        }
      }
      const confirmation: OrderConfirmation = {
        storeId: settings.id, receiptToken:result.receiptToken, receiptPickupLocationId: receiptContactsEnabled ? result.receiptPickupLocationId || undefined : undefined,
        orderId: result.orderId, orderNumber: result.orderNumber, total: result.total, paymentMethod: form.paymentMethod, customerName: form.customerName,
        fulfillment: form.fulfillment, storeName: settings.name, storeWhatsapp: settings.whatsapp, pixEnabled: settings.pixEnabled,
        pickupPointName: form.fulfillment === 'pickup' ? pickup.selectedPoint?.name : undefined,
        pickupPointAddress: form.fulfillment === 'pickup' ? pickup.selectedPoint?.address : undefined,
        pixReceiptMode, pixKeyType: settings.pixKeyType, pixKey: settings.pixKey, pixCopyPaste, pixPayload: pixPayload || undefined, pixGenerationError: pixGenerationError || undefined,
        pixReceiver: settings.pixReceiver, orderMessage, changeAmount: form.paymentMethod === 'cash' && form.needsChange && form.changeFor ? roundMoney(form.changeFor - result.total) : undefined,
        createdAt: new Date().toISOString(),
      };
      saveOrderConfirmation(confirmation);
      if (rememberCustomer) saveRecentOrder(settings.id, items, form.customerName, form.customerPhone);
      if (rememberCustomer) saveCustomerCheckoutProfile(settings.id, {
        customerName: form.customerName, customerPhone: form.customerPhone, customerEmail: form.customerEmail, fulfillment: form.fulfillment,
        zipCode: form.zipCode, street: form.street, addressNumber: form.addressNumber, complement: form.complement, neighborhood: form.neighborhood,
        deliveryZoneId: form.deliveryZoneId, deliveryCity: form.deliveryCity, deliveryState: form.deliveryState, referencePoint: form.referencePoint,
        customerInstagram: form.customerInstagram, acquisitionSource: form.acquisitionSource,
      });
      if (quickId) {
        const original = allItems.find((item) => item.id === quickId);
        if (original && original.quantity > items[0].quantity) updateQuantity(quickId, original.quantity - items[0].quantity);
        else removeItem(quickId);
      } else clear();
      try { sessionStorage.removeItem(draftKey(settings.id)); localStorage.removeItem(draftKey(settings.id)); } catch { /* sem storage */ }
      try { sessionStorage.removeItem(checkoutRequestKey); } catch { /* sem storage */ }
      navigate(storefrontPath(storeBasePath, `/pedido/${result.orderId}`), { state: confirmation });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível registrar o pedido.';
      setSubmitError(message);
      showToast(message, 'error');
      window.requestAnimationFrame(() => { const alert=document.querySelector<HTMLElement>('.checkout-inline-error'); alert?.focus(); alert?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); });
      setTurnstileReset((value) => value + 1);
    } finally { setSaving(false); }
  };

  if (loading) return <div className="page-center"><LoaderCircle className="spin"/>Carregando checkout...</div>;
  if (!items.length) return <div className="simple-page"><header className="simple-topbar container"><Link to={storefrontPath(storeBasePath)}><ArrowLeft size={19}/>{catalogLabels.back}</Link></header><div className="cart-empty"><ShoppingBag size={48}/><h1>Seu carrinho está vazio</h1><Link className="primary-button" to={storefrontPath(storeBasePath)}>{catalogLabels.browse}</Link></div></div>;

  return <div className={`simple-page checkout-page checkout-page-v44${embedded ? ' checkout-embedded' : ''}`}>
    {!embedded && <header className="simple-topbar checkout-topbar-v44 container"><Link to={storefrontPath(storeBasePath, '/carrinho')}><ArrowLeft size={19}/>Voltar ao carrinho</Link><strong>{PLATFORM_BRAND}</strong><span>{settings.name}</span></header>}
    {!embedded && <SmoothCollapse className="checkout-trust-details container" variant="bare" title="Pedido protegido · saiba como seus dados são usados"><div className="checkout-trustbar-v44"><span><ShieldCheck size={17}/><b>Pedido protegido</b><small>Turnstile e validação no servidor</small></span><span><LockKeyhole size={17}/><b>Dados usados só no pedido</b><small>Sem exposição do suporte interno</small></span><span><CheckCircle2 size={17}/><b>{whatsappAvailable ? 'Pedido salvo primeiro' : 'WhatsApp opcional'}</b><small>{whatsappAvailable ? 'Essencial para agilizar confirmação e suporte' : 'Essencial para agilizar confirmação e suporte'}</small></span></div></SmoothCollapse>}
    <form className="container checkout-layout checkout-layout--premium" onSubmit={submit} noValidate>
      <section className="checkout-main">
        <div className="page-title checkout-flow-title"><span className="eyebrow">SEU PEDIDO</span><h1>{embedded ? 'Continue seu pedido' : 'Finalizar pedido'}</h1><p>Informe seus dados e escolha como pagar. É rápido e sem cadastro.</p></div>
        <ol className="checkout-flow-progress" aria-label="Etapas da finalização">{['Dados e entrega', 'Finalizar'].map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} className={step === index ? 'is-active' : index < step ? 'is-complete' : ''}><span>{index < step ? '✓' : index + 1}</span><b>{label}</b></li>)}</ol>
        <h2 className="checkout-flow-heading" ref={stepHeading} tabIndex={-1}><span key={step} className="vw-checkout-step-label">{['Seus dados e entrega', 'Pagamento e revisão'][step]}</span></h2>
        {submitError && <div className="checkout-inline-error" role="alert" tabIndex={-1}><AlertCircle size={19}/><div><strong>Não foi possível finalizar ainda</strong><span>{submitError}</span></div></div>}
        {form.fulfillment === 'delivery' && pickup.pointsError && submitError === pickup.pointsError &&
          <button type="button" className="secondary-button" onClick={() => { setSubmitError(''); pickup.retry(); }}>Consultar pontos novamente</button>}

        <div className="checkout-step" hidden={step !== 0}>
        {expressPickup && (
          <div className="ops-summary-banner" role="status">
            <strong>{expressPitch.headline}</strong>
            <span>{expressPitch.subline}</span>
            {expressReady && (
              <div style={{ marginTop: '6px' }}>
                <button type="button" className="primary-button compact-button" onClick={() => changeStep(1)}>
                  Ir direto para o {settings.pixEnabled && settings.showPixBeforeConfirmation ? 'Pix' : 'pagamento'} · {currency.format(total)}
                </button>
              </div>
            )}
          </div>
        )}
        {!expressPickup && !embedded && rememberCustomer && form.customerName.trim().length >= 2 && form.customerPhone.replace(/\D/g, '').length >= 10 && (form.fulfillment === 'pickup' || (Boolean(form.deliveryZoneId) && Boolean(form.street.trim()) && Boolean(form.addressNumber.trim()))) && (
          <div className="ops-summary-banner" role="status">
            <strong>Recompra rápida com dados salvos</strong>
            <span>{form.customerName} · {form.fulfillment === 'pickup' ? 'Retirada' : `${form.street}, ${form.addressNumber}`}</span>
            <div style={{ marginTop: '6px' }}>
              <button type="button" className="primary-button compact-button" onClick={() => changeStep(1)}>
                Ir direto para pagamento · {currency.format(total)}
              </button>
            </div>
          </div>
        )}
        <section className="checkout-card"><div className="checkout-card__title"><Truck size={20}/><div><strong>Como quer receber?</strong><span>{settings.deliveryEnabled && settings.pickupEnabled ? 'Escolha entrega ou retirada.' : settings.deliveryEnabled ? 'Receba no endereço informado.' : settings.pickupEnabled ? 'Escolha onde retirar seu pedido.' : 'Consulte a loja sobre as opções disponíveis.'}</span></div></div><div className="fulfillment-options">{settings.deliveryEnabled && <button type="button" aria-pressed={(!embedded || fulfillmentChosen) && form.fulfillment === 'delivery'} className={(!embedded || fulfillmentChosen) && form.fulfillment === 'delivery' ? 'selected' : ''} onClick={() => selectFulfillment('delivery')}><Truck size={20}/><span><strong>Delivery</strong><small>Receber no endereço</small></span></button>}{settings.pickupEnabled && <button type="button" aria-pressed={(!embedded || fulfillmentChosen) && form.fulfillment === 'pickup'} className={(!embedded || fulfillmentChosen) && form.fulfillment === 'pickup' ? 'selected' : ''} onClick={() => selectFulfillment('pickup')}><Store size={20}/><span><strong>Retirada</strong><small>Buscar na loja</small></span></button>}</div>
           {(!embedded || fulfillmentChosen) && form.fulfillment === 'delivery' && <><div className="checkout-location-action"><div><strong>Preencher com minha localização</strong><small>Opcional. Usaremos sua localização uma única vez para sugerir o endereço; número e área continuam sob sua conferência.</small></div><button type="button" className="secondary-button" onClick={() => void useCurrentLocation()} disabled={locationLoading}>{locationLoading ? <LoaderCircle className="spin" size={16}/> : <LocateFixed size={16}/>}Usar localização</button></div>{locationHint && <div className="checkout-location-hint" role="status"><MapPin size={16}/><span>{locationHint} <small>Dados de endereço sugeridos por <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>.</small></span></div>}<div className="form-grid address-grid"><label>CEP<div className="field-with-button"><input inputMode="numeric" autoComplete="postal-code" value={form.zipCode} onChange={(event) => update('zipCode', event.target.value)} placeholder="00000-000"/><button type="button" onClick={() => void searchCep()} disabled={cepLoading}>{cepLoading ? <LoaderCircle className="spin" size={16}/> : <MapPin size={16}/>}Buscar</button></div></label><label>Bairro / área<select required value={form.deliveryZoneId} onChange={(event) => { const zone = deliveryZones.find((item) => item.id === event.target.value); setForm((current) => ({ ...current, deliveryZoneId: zone?.id || '', neighborhood: zone?.name || '', deliveryFee: zone?.fee || 0, deliveryCity: zone?.city || current.deliveryCity, deliveryState: zone?.state || current.deliveryState })); }}><option value="">Selecione</option>{deliveryZones.filter((zone) => zone.active).map((zone) => <option key={zone.id} value={zone.id}>{zone.name} · {zone.fee === 0 ? 'Grátis' : currency.format(zone.fee)}</option>)}</select></label><label className="full">Rua<input required autoComplete="address-line1" value={form.street} onChange={(event) => update('street', event.target.value)}/></label><label>Número<input required value={form.addressNumber} onChange={(event) => update('addressNumber', event.target.value)}/></label><SmoothCollapse className="checkout-extra-fields checkout-address-extra" variant="bare" keepMounted title="Complemento e referência (opcionais)"><div className="form-grid"><label>Complemento<input value={form.complement} onChange={(event) => update('complement', event.target.value)}/></label><label>Ponto de referência<input value={form.referencePoint} onChange={(event) => update('referencePoint', event.target.value)}/></label></div></SmoothCollapse></div></>}
          {(!embedded || fulfillmentChosen) && form.fulfillment === 'pickup' && <PickupPointSelector showChange points={pickup.points} value={pickup.pickupLocationId} onChange={(id) => { pickup.setPickupLocationId(id); update('pickupLocationId', id); if (searchParams.has('ponto')) { const params = new URLSearchParams(searchParams); params.delete('ponto'); setSearchParams(params, { replace: true }); } }} loading={pickup.pointsLoading} error={pickup.pointsError} stockError={pickup.availabilityError} onRetry={() => { setSubmitError(''); pickup.retry(); }} invalidQr={pickup.invalidQr} identifiedByQr={pickup.identifiedByQr}/>}
          {(!embedded || fulfillmentChosen) && form.fulfillment === 'pickup' && !pickup.points.length && !pickup.pointsLoading && !pickup.pointsError && <div className="pickup-info"><MapPin size={18}/><div><strong>{settings.hidePublicAddress ? 'Local de retirada combinado com a loja' : settings.address || settings.name}</strong><span>{settings.hidePublicAddress ? settings.pickupInstructions || 'Após registrar o pedido, confirme o local diretamente com a loja.' : `${settings.city}${settings.state ? `/${settings.state}` : ''}`}</span></div></div>}
          {(!embedded || fulfillmentChosen) && form.fulfillment === 'pickup' && pickup.selectedPoint && !pickup.availabilityError && <p className="store-point-stock" role="status">{pickup.availabilityLoading ? 'Consultando estoque deste ponto…' : (pointInsufficientItems.length ? `Há itens sem saldo suficiente em ${pickup.selectedPoint.name}. Ajuste o carrinho ou escolha outro ponto.` : 'O estoque deste ponto será consultado novamente antes de registrar o pedido.')}</p>}
        </section>

        {(!embedded || fulfillmentChosen) && isFlorist && form.fulfillment === 'delivery' && <SmoothCollapse className="checkout-card" variant="bare" keepMounted title="É um presente?">
          <div className="form-grid">
            <label>Nome de quem recebe<input maxLength={120} value={form.recipientName ?? ''} onChange={(event) => update('recipientName', event.target.value)} /></label>
            <label>Telefone de quem recebe<input type="tel" maxLength={30} value={form.recipientPhone ?? ''} onChange={(event) => update('recipientPhone', event.target.value)} /></label>
            <label className="full">Mensagem do cartão<textarea maxLength={500} value={form.cardMessage ?? ''} onChange={(event) => update('cardMessage', event.target.value)} /></label>
            {!form.anonymousSender && <label>Assinatura do cartão<input maxLength={120} value={form.cardSignature ?? ''} onChange={(event) => update('cardSignature', event.target.value)} /></label>}
            <label className="switch-row"><input type="checkbox" checked={Boolean(form.anonymousSender)} onChange={(event) => update('anonymousSender', event.target.checked)} /> Não identificar o remetente no cartão</label>
          </div>
        </SmoothCollapse>}
        {(!embedded || fulfillmentChosen) && <>
        {scheduleNoticeVisible && <div className="checkout-alert" role="status"><AlertCircle size={19}/><div><strong>{partySchedulingRequired ? 'Agendamento da encomenda de festa' : stockSchedulingRequired ? 'Agendamento necessário para este pedido' : flexibleTimingAvailable ? 'Pedido sem horário fixo' : currentBeforeDeliveryStart ? 'Entregas começam mais tarde' : form.fulfillment === 'pickup' ? 'Retirada fora da janela' : 'Loja fechada agora'}</strong><span>{partySchedulingRequired ? `Este produto é preparado sob encomenda. ${partyLeadTimeDays > 0 ? `Escolha a data com pelo menos ${partyLeadTimeDays} dia${partyLeadTimeDays === 1 ? '' : 's'} de antecedência` : 'Escolha um horário futuro'} e confirme os detalhes da arte pelo Instagram.` : stockSchedulingRequired ? 'Um ou mais itens serão produzidos sob encomenda. Escolha uma data disponível.' : flexibleTimingAvailable ? timingConfirmationLabel : currentBeforeDeliveryStart ? `A janela de entrega começa às ${settings.deliveryStartTime}. Se não quiser aguardar, selecione retirada.` : form.fulfillment === 'pickup' ? `A retirada funciona das ${settings.pickupStartTime || '07:00'} às ${settings.pickupEndTime || '22:00'}.` : `${openStatus.detail}. ${settings.allowScheduledOrders ? 'Você pode continuar sem agendar, confirmando a próxima janela, ou escolher um horário.' : 'Novos pedidos ficam bloqueados fora do horário.'}`}</span>{showScheduleField && <label className="scheduled-order-field">Agendar para <span className="scheduled-order-field__optional">{scheduleRequired ? 'obrigatório para este pedido' : 'opcional'}</span><input type="datetime-local" value={form.scheduledFor} min={localDateTimeInputValue(scheduleMinimum)} onChange={(event)=>{ const value=event.target.value; setForm((current)=>({...current,scheduledFor:value,scheduledForExplicit:Boolean(value),flexibleTimingConfirmed:false})); setSubmitError(''); }}/><small>{partySchedulingRequired ? `Disponível a partir de ${localDateTimeInputValue(scheduleMinimum).replace('T', ', ')}` : stockSchedulingRequired ? `Disponível a partir de ${localDateTimeInputValue(scheduleMinimum).replace('T', ', ')}` : form.fulfillment === 'delivery' && settings.deliveryStartTime ? `Escolha ${settings.deliveryStartTime} ou mais tarde para delivery.` : `Escolha um horário entre ${settings.pickupStartTime || '07:00'} e ${settings.pickupEndTime || '22:00'}.`}</small></label>}{flexibleTimingRequired && <label className="schedule-flexible-confirmation"><input type="checkbox" checked={Boolean(form.flexibleTimingConfirmed)} onChange={(event)=>update('flexibleTimingConfirmed',event.target.checked)}/><span><strong>Confirmo que posso aguardar</strong><small>{timingConfirmationLabel}</small></span></label>}</div></div>}

        <section className="checkout-card"><div className="checkout-card__title"><UserRound size={20}/><div><strong>Seus dados</strong><span>Somente o essencial para registrar o pedido.</span></div></div><div className="form-grid checkout-essential-fields"><label>Nome<input required autoComplete="name" value={form.customerName} onChange={(event) => update('customerName', event.target.value)} placeholder="Seu nome"/></label><label>WhatsApp / telefone<input required type="tel" inputMode="tel" autoComplete="tel" value={form.customerPhone} onChange={(event) => update('customerPhone', event.target.value)} placeholder="(27) 99999-9999"/></label></div><SmoothCollapse className="checkout-extra-fields" variant="bare" keepMounted title="Mais informações (opcionais)"><div className="form-grid"><label className="full">E-mail<input type="email" autoComplete="email" value={form.customerEmail} onChange={(event) => update('customerEmail', event.target.value)} placeholder="voce@email.com"/></label><label>Como conheceu a loja?<select value={form.acquisitionSource || ''} onChange={(event) => update('acquisitionSource', (event.target.value || undefined) as CheckoutData['acquisitionSource'])}><option value="">Selecione</option><option value="instagram">Instagram</option><option value="whatsapp">WhatsApp</option><option value="google">Google</option><option value="indicacao">Indicação</option><option value="outro">Outro</option></select></label><label>@ do Instagram<input value={form.customerInstagram || ''} onChange={(event) => update('customerInstagram', event.target.value)} placeholder="@seuusuario"/></label></div></SmoothCollapse><label className="switch-row full checkout-remember-row"><span><strong>Salvar meus dados neste navegador</strong><small>Nome, contato e endereço ficam salvos por até 180 dias neste navegador. Desmarque para não guardar. Nenhum dado de pagamento é salvo.</small></span><input type="checkbox" checked={rememberCustomer} onChange={(event) => { const checked = event.target.checked; setRememberCustomer(checked); try { sessionStorage.setItem(rememberKey(settings.id), String(checked)); } catch { /* armazenamento indisponível */ } if (!checked) { clearCustomerCheckoutProfile(settings.id); clearRecentOrder(settings.id); } }}/></label></section>

        </>}
        </div>
        <div className="checkout-step" hidden={step !== 1}>
        {(!embedded || fulfillmentChosen) && <>
        <section className="checkout-card"><div className="checkout-card__title"><CreditCard size={20}/><div><strong>Pagamento</strong><span>Escolha como deseja pagar.</span></div></div><div className="payment-options" role="group" aria-label="Forma de pagamento">{enabledPayments.map((method) => <button type="button" key={method} aria-pressed={form.paymentMethod === method} className={form.paymentMethod === method ? 'selected' : ''} onClick={() => update('paymentMethod', method)}>{method === 'pix' ? <QrCode size={20}/> : method === 'cash' ? <Banknote size={20}/> : <CreditCard size={20}/>}<span><strong>{method === 'pix' ? 'PIX' : method === 'cash' ? 'Dinheiro' : method === 'card' ? (form.fulfillment === 'delivery' ? 'Cartão na entrega' : 'Cartão na retirada') : 'Confirmar com a loja'}</strong><small>{method === 'pix' ? (expressPickup ? 'Valor exato pronto — sem digitar chave nem valor' : 'Dados para pagar na confirmação') : method === 'cash' ? 'Informe se precisa de troco' : method === 'card' ? 'Pagamento presencial com a loja' : 'Combine o pagamento no atendimento'}</small></span>{form.paymentMethod === method && <CheckCircle2 size={17} className="payment-option-check" aria-hidden="true"/>}</button>)}</div>
          {form.paymentMethod === 'card' && <div className="cash-change-box"><strong>Cartão por aproximação (NFC)</strong><small>A cobrança será feita presencialmente pela loja. O WhatsApp fica disponível para confirmar o atendimento e eventuais orientações.</small></div>}
          {form.paymentMethod === 'cash' && <div className="cash-change-box"><label className="switch-row"><span><strong>Precisa de troco?</strong><small>Informe o valor que será entregue.</small></span><input type="checkbox" checked={form.needsChange} onChange={(event) => { update('needsChange', event.target.checked); if (!event.target.checked) update('changeFor', null); }}/></label>{form.needsChange && <label>Troco para<input type="number" min="0" step="0.01" value={form.changeFor ?? ''} onChange={(event) => update('changeFor', event.target.value ? Number(event.target.value) : null)} placeholder="Ex.: 100,00"/></label>}{form.needsChange && form.changeFor != null && changeAmount > 0 && <div className="change-result"><span>Troco calculado</span><strong>{currency.format(changeAmount)}</strong></div>}</div>}
        </section>

        <SmoothCollapse className="checkout-card checkout-order-notes" variant="bare" keepMounted title="Observações do pedido (opcionais)"><label>Instruções para a loja<textarea rows={3} maxLength={500} value={form.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Preferência de embalagem ou instruções para atender ao pedido"/></label></SmoothCollapse>

        <section className="checkout-card checkout-review-details" aria-label="Dados para conferência">
          <div className="checkout-card__title"><CheckCircle2 size={20}/><div><strong>Confira os dados do pedido</strong><span>Você pode corrigir antes de registrar.</span></div></div>
          <p><strong>Cliente:</strong> {form.customerName} · {form.customerPhone}</p>
          <p><strong>{form.fulfillment === 'delivery' ? 'Entrega:' : 'Retirada:'}</strong> {form.fulfillment === 'delivery' ? [form.street, form.addressNumber, form.complement, selectedZone?.name].filter(Boolean).join(', ') : pickup.selectedPoint?.name || 'A combinar com a loja'}</p>
          {form.scheduledFor && <p><strong>Agendamento:</strong> {Number.isNaN(new Date(form.scheduledFor).getTime()) ? form.scheduledFor : new Date(form.scheduledFor).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>}
          {isFlorist && form.fulfillment === 'delivery' && <>
            {form.recipientName && <p><strong>Destinatário:</strong> {form.recipientName}</p>}
            {form.cardMessage && <p><strong>Cartão:</strong> {form.cardMessage}{form.anonymousSender ? ' · Sem identificação do remetente' : form.cardSignature ? ` · Assinatura: ${form.cardSignature}` : ''}</p>}
          </>}
          <p><strong>Pagamento:</strong> {form.paymentMethod === 'pix' ? 'Pix' : form.paymentMethod === 'cash' ? 'Dinheiro' : form.paymentMethod === 'card' ? 'Cartão presencial' : 'Confirmar com a loja'}</p>
          <button type="button" className="secondary-button" onClick={() => changeStep(0)}>Alterar dados ou entrega</button>
        </section>

        <section className="checkout-card checkout-security-panel-v44"><div className="checkout-card__title"><ShieldCheck size={20}/><div><strong>Verificação de segurança</strong><span>Conclua a verificação para registrar seu pedido.</span></div></div><div className="checkout-security-check">{appConfig.turnstileSiteKey?<TurnstileWidget siteKey={appConfig.turnstileSiteKey} action="checkout" onToken={onTurnstileToken} resetSignal={turnstileReset}/>:<div className="checkout-security-missing"><AlertCircle size={17}/><span>Verificação indisponível. Tente novamente mais tarde ou entre em contato com a loja.</span></div>}</div><SmoothCollapse className="checkout-security-help" variant="bare" title="Por que essa verificação?"><p>Ela ajuda a proteger a loja de pedidos automáticos. O serviço Turnstile devolve uma confirmação de segurança; os dados do pedido não são enviados a ele por este formulário.</p></SmoothCollapse></section>
        </>}
        </div>
        {step === 0 && (!embedded || fulfillmentChosen) && <div className="checkout-step-actions">
          <button className="primary-button" type="button" onClick={() => changeStep(1)}>Continuar <span aria-hidden="true">→</span></button>
        </div>}
      </section>

      {(!embedded || fulfillmentChosen) && <aside className={`order-summary checkout-summary ${step === 1 ? 'checkout-summary--review' : ''}`}>
        <span className="eyebrow">RESUMO</span>
        <div className="store-checkout-context"><strong>{settings.name}</strong><span>{form.fulfillment === 'pickup' ? pickup.selectedPoint ? `Retirada em ${pickup.selectedPoint.name} · validação no pedido` : pickup.pointsLoading ? 'Consultando ponto de retirada…' : pickup.pointsError ? 'Ponto de retirada não confirmado' : 'Estoque principal · retirada a combinar com a loja' : 'Entrega no endereço informado'}</span></div>
        <SmoothCollapse className="checkout-summary-products" variant="bare" open={summaryOpen} onOpenChange={setSummaryOpen} keepMounted title={`Produtos (${items.reduce((count, item) => count + item.quantity, 0)})`}>
         <div className="checkout-items-mini">{items.map((item) => { const product = products.find((candidate) => candidate.id === item.productId); const config = isEventLine(item) ? (product?.partyOrderConfig?.enabled ? product.partyOrderConfig : readPartyConfig(product?.optionGroups || [])) : undefined; return <div key={item.id}><span><strong className="store-product-name">{item.quantity}× {formatProductName(item.productName)}</strong>{config && <small>{item.partyPackageWeightGrams || config.packageWeightGrams} g por pacote · encomenda para festa</small>}<CartOptionSummary options={item.options}/></span><strong>{currency.format(cartItemUnitTotal(item) * item.quantity)}</strong></div>; })}</div>
        {!quickId && <SmoothCollapse className="checkout-quantity-editor" variant="bare" title="Editar quantidades">{items.map(item => {
          const product=products.find(candidate=>candidate.id===item.productId);
          const limit=product ? cartLineLimit(product,items,item.id,form.fulfillment==='pickup' && pickup.selectedPoint ? pickup.availability===null ? null : Number(pointStock(pickup.availability,item.productId)?.available || 0) : undefined) : 0;
          return <div className="checkout-quantity-line" key={item.id}><span><strong className="store-product-name">{formatProductName(item.productName)}</strong><CartOptionSummary options={item.options}/></span><QuantityControl label={`Quantidade de ${formatProductName(item.productName)}`} value={item.quantity} max={limit} onChange={value=>updateQuantity(item.id,value)}/></div>;
        })}<Link to={storefrontPath(storeBasePath,'/carrinho')}>Remover ou personalizar itens</Link></SmoothCollapse>}
        {quickId && <Link to={storefrontPath(storeBasePath,'/carrinho')}>Editar itens no carrinho</Link>}
        </SmoothCollapse>
        <div className="summary-line"><span>Subtotal</span><strong>{currency.format(subtotal)}</strong></div>
        {form.fulfillment === 'delivery' && <div className="summary-line"><span>Entrega</span><strong>{deliveryFeePending ? 'Informe a área de entrega' : deliveryFee === 0 ? 'Grátis' : currency.format(deliveryFee)}</strong></div>}
        <div className="summary-total"><span>{deliveryFeePending ? 'Subtotal dos produtos' : 'Total'}</span><strong>{currency.format(total)}</strong></div>
        {deliveryFeePending && <p role="status">O total será atualizado após a escolha da área de entrega.</p>}
        {(partySchedulingRequired || stockSchedulingRequired || items.some(item => products.find(product => product.id === item.productId)?.madeToOrder)) && !isPrinting3d && estimatedMax > 0 && <div className="preparation-summary"><CheckCircle2 size={18}/><div><strong>Previsão atual:</strong><span>{estimatedMin}–{estimatedMax} minutos</span></div></div>}
        <div hidden={step !== 1} className="checkout-review-actions">
        {!isDoceLuaPilot && <label className="checkout-review-check checkout-review-check-v44"><input type="checkbox" checked={form.reviewConfirmed} onChange={(event) => update('reviewConfirmed', event.target.checked)}/><span><strong>Confirmo que revisei o pedido.</strong><small>Confira itens, telefone, endereço e pagamento antes de registrar.</small></span></label>}
        {isDoceLuaPilot && <div className="checkout-pilot-note"><CheckCircle2 size={17}/><span>O pedido será conferido pela loja no painel após o envio. Guarde o número exibido na confirmação.</span></div>}
        <div className="checkout-step-actions checkout-confirm-actions">
          <button className="primary-button checkout-submit" disabled={saving} type="submit">
            {saving ? <><LoaderCircle aria-hidden="true" className="spin" size={18}/>Registrando...</> : <><CheckCircle2 aria-hidden="true" size={18}/>Registrar pedido · {currency.format(total)}</>}
          </button>
        </div>
        </div>
      </aside>}
    </form>
  </div>;
}


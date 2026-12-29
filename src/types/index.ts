export type Role = 'owner' | 'admin' | 'manager' | 'attendant' | 'kitchen' | 'finance' | 'employee';
export type StoreAccessStatus = 'online' | 'suspended';
export type StoreCredentialMode = 'invite' | 'temporary_password';

export type PlatformAdmin = {
  id: string;
  userId: string;
  name: string;
  active: boolean;
};

export type Category = {
  id: string;
  storeId: string;
  name: string;
  slug: string;
  description?: string;
  active: boolean;
  sortOrder: number;
};

export type ProductVariation = {
  id: string;
  productId?: string;
  name: string;
  priceDelta: number;
  active: boolean;
  sortOrder: number;
};

export type OptionGroupKind = 'variant' | 'choice' | 'addon' | 'removal';

export type OptionItem = {
  id: string;
  groupId: string;
  storeId: string;
  name: string;
  description?: string;
  priceDelta: number;
  active: boolean;
  sortOrder: number;
};

export type OptionGroup = {
  id: string;
  storeId: string;
  name: string;
  description?: string;
  kind: OptionGroupKind;
  minChoices: number;
  maxChoices: number;
  active: boolean;
  sortOrder: number;
  items: OptionItem[];
};

export type SelectedOption = {
  groupId: string;
  groupName: string;
  groupKind: OptionGroupKind;
  itemId: string;
  itemName: string;
  priceDelta: number;
  quantity: number;
};

export type DeliveryZone = {
  id: string;
  storeId: string;
  name: string;
  aliases: string[];
  city: string;
  state: string;
  fee: number;
  active: boolean;
  sortOrder: number;
};

export type PaymentMethod = 'confirm' | 'pix' | 'card' | 'cash';

export type Addon = {
  id: string;
  storeId: string;
  name: string;
  description?: string;
  price: number;
  active: boolean;
  imageUrl?: string;
  imageStoragePath?: string;
};

export type ProductImage = {
  id: string;
  productId: string;
  url: string;
  storagePath?: string;
  altText?: string;
  sortOrder: number;
  isPrimary: boolean;
};

/**
 * Dados operacionais de uma encomenda para festa.
 *
 * A configuração é opcional para manter compatibilidade com produtos comuns.
 * Os campos são opcionais para que produtos normais permaneçam inalterados;
 * a persistência dedicada é habilitada pela migration de configuração de
 * produtos sob encomenda.
 */
export type PartyOrderConfig = {
  enabled: boolean;
  pricePerGram: number;
  packageWeightGrams: number;
  minimumPackages: number;
  leadTimeDays: number;
  artworkInstructions: string;
};

export type Product = {
  printingColorItemIds?: string[] | null;
  id: string;
  storeId: string;
  slug: string;
  name: string;
  description: string;
  categoryId: string;
  price: number;
  promotionalPrice?: number;
  imageUrl: string;
  visualEmoji?: string;
  gallery: string[];
  images: ProductImage[];
  featured: boolean;
  active: boolean;
  madeToOrder: boolean;
  productionDays: number;
  stockStatus: 'available' | 'low_stock' | 'unavailable';
  stockLabel?: string;
  internalCode?: string;
  availabilityStatus: 'available' | 'unavailable' | 'sold_out';
  trackStock: boolean;
  stockQuantity?: number;
  stockReservedQuantity?: number;
  preparationTimeMinutes: number;
  sortOrder: number;
  optionGroups: OptionGroup[];
  /** Compatibilidade temporária com a estrutura FloriWeb anterior. */
  variations: ProductVariation[];
  /** Compatibilidade temporária com a estrutura FloriWeb anterior. */
  addons: Addon[];
  partyOrderConfig?: PartyOrderConfig;
  /** Status operacional usado ao iniciar um pedido deste produto. */
  defaultOrderStatus?: OrderStatus;
};

export type OpeningDayConfig = {
  day: number;
  enabled: boolean;
  open: string;
  close: string;
  breakStart?: string;
  breakEnd?: string;
};

export type OpeningSchedule = {
  timezone: string;
  days: OpeningDayConfig[];
};


export type CustomerMessageTemplates = {
  received: string;
  confirmed: string;
  preparing: string;
  ready: string;
  outForDelivery: string;
  delivered: string;
  pickedUp: string;
  cancelled: string;
  salesRecovery: string;
  comeBack: string;
};

export type StoreVisualThemePreset = 'foodweb' | 'doce_lua' | 'custom';

export type StoreVisualTheme = {
  businessSegment?: import('../segments/businessSegments').BusinessSegment;
  preset: StoreVisualThemePreset;
  primaryColor: string;
  accentColor: string;
  highlightColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  radius: number;
};

export type StoreSettings = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description?: string;
  city: string;
  state: string;
  zipCode?: string;
  whatsapp: string;
  showWhatsApp: boolean;
  instagram: string;
  address: string;
  logoUrl: string;
  logoStoragePath?: string;
  heroUrl: string;
  heroStoragePath?: string;
  visualTheme: StoreVisualTheme;
  storefrontNotice?: string;
  pickupInstructions?: string;
  hidePublicAddress: boolean;
  pixEnabled: boolean;
  pixReceiptMode: 'copy_paste' | 'key';
  pixKeyType: string;
  pixKey: string;
  pixCopyPaste: string;
  pixReceiver: string;
  showPixBeforeConfirmation: boolean;
  confirmationPaymentEnabled: boolean;
  cardPaymentEnabled: boolean;
  cashPaymentEnabled: boolean;
  paymentMethodOrder: PaymentMethod[];
  /** Como a loja opera a entrega. A 99 permanece manual enquanto não houver credenciais válidas. */
  deliveryMode?: 'own' | 'ninety_nine' | 'none';
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  /** Horário a partir do qual pedidos para entrega podem ser registrados. Retirada não é afetada. */
  deliveryStartTime?: string;
  /** Janela própria para retirada, independente do início do delivery. */
  pickupStartTime?: string;
  pickupEndTime?: string;
  minimumOrder: number;
  averagePreparationMin: number;
  averagePreparationMax: number;
  allowScheduledOrders: boolean;
  kdsEnabled: boolean;
  kdsNotifyCustomer: boolean;
  /** Alertas operacionais exibidos dentro do painel e, quando permitido, pelo navegador. */
  notificationsNewOrderEnabled: boolean;
  notificationsScheduledEnabled: boolean;
  notificationsScheduledLeadMinutes: number;
  notificationsDesktopEnabled: boolean;
  notificationsSoundEnabled: boolean;
  salesRecoveryEnabled: boolean;
  salesRecoveryMinutes: number;
  salesRecoveryWindowHours?: number;
  crmEnabled: boolean;
  crmComeBackDays?: number;
  repeatOrderEnabled: boolean;
  repeatOrderMaxAgeDays?: number;
  upsellEnabled: boolean;
  upsellLimit: number;
  messageTemplates?: CustomerMessageTemplates;
  openingHours: string;
  openingSchedule: OpeningSchedule;
  active: boolean;
  accessStatus?: StoreAccessStatus;
  billingDocument?: string;
  billingPhone?: string;
};

export type Plan = {
  id: string;
  code: string;
  name: string;
  productLimit: number | null;
  imageLimitPerProduct: number | null;
  customDomain: boolean;
  reports: boolean;
  prioritySupport: boolean;
  monthlyPrice?: number;
  setupPrice?: number;
  categoryLimit?: number | null;
  addonLimit?: number | null;
  adminUserLimit?: number | null;
  sortOrder?: number;
  active: boolean;
  featureCodes: string[];
  featureLimits?: Record<string, number | null>;
  marketingBenefits?: string[];
};

export type BillingProvider = 'manual' | 'asaas';
export type SubscriptionBillingMode = 'standard' | 'negotiated' | 'complimentary' | 'introductory';

export type PlatformSettings = {
  demoEnabled: boolean;
  demoDurationDays: number;
  demoWarningDays: number;
  billingProvider: BillingProvider;
  billingPixKeyType: string;
  billingPixKey: string;
  billingPixHolderName: string;
  billingPixCity: string;
  billingPixCopyPaste: string;
  billingWhatsapp: string;
  billingProofRequired: boolean;
  billingAutoRenew: boolean;
  billingGraceDays: number;
  marketingWhatsapp: string;
  supportWhatsapp: string;
};

export type PublicLandingStore = {
  id: string;
  slug: string;
  name: string;
  description?: string;
  logoUrl?: string;
  coverUrl?: string;
  city?: string;
  state?: string;
  minimumOrder: number;
  averagePreparationMin: number;
  averagePreparationMax: number;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
};

export type PublicLandingPlan = {
  id: string;
  code: string;
  name: string;
  monthlyPrice: number;
  productLimit: number | null;
  imageLimitPerProduct: number | null;
  reports: boolean;
  prioritySupport: boolean;
  sortOrder: number;
  featureCodes: string[];
};

export type PublicLandingSnapshot = {
  demoEnabled: boolean;
  demoDurationDays: number;
  marketingWhatsapp: string;
  supportWhatsapp: string;
  stores: PublicLandingStore[];
  plans: PublicLandingPlan[];
};

export type StoreSubscription = {
  id: string;
  storeId: string;
  planId: string;
  status: 'trial' | 'active' | 'suspended' | 'cancelled';
  startedAt: string;
  expiresAt?: string;
  plan: Plan;
};

export type PlanUsage = {
  plan: Plan;
  productCount: number;
  activeProductCount: number;
  canCreateProduct: boolean;
  canActivateProduct: boolean;
  subscriptionStatus?: 'trial' | 'active' | 'suspended' | 'cancelled';
  expiresAt?: string;
};

export type StoreUser = {
  id: string;
  storeId: string;
  userId: string;
  role: Role;
  active: boolean;
  mustChangePassword?: boolean;
};

export type AuthUser = {
  id: string;
  email: string;
};

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
};

export type CartItem = {
  id: string;
  productId: string;
  productName: string;
  imageUrl: string;
  visualEmoji?: string;
  unitPrice: number;
  quantity: number;
  options: SelectedOption[];
  /** Gramatura escolhida pelo cliente em produtos de encomenda para festa. */
  partyPackageWeightGrams?: number;
};

export type CheckoutData = {
  recipientName?: string;
  recipientPhone?: string;
  cardMessage?: string;
  cardSignature?: string;
  anonymousSender?: boolean;
  receiptPickupLocationId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  fulfillment: 'delivery' | 'pickup';
  pickupLocationId?: string;
  zipCode: string;
  street: string;
  addressNumber: string;
  complement: string;
  neighborhood: string;
  deliveryZoneId: string;
  deliveryFee: number;
  deliveryCity: string;
  deliveryState: string;
  referencePoint: string;
  notes: string;
  paymentMethod: PaymentMethod;
  needsChange: boolean;
  changeFor: number | null;
  scheduledFor: string;
  /** Confirma que aceita receber/retirar sem horário fixo quando a loja estiver fora da janela. */
  flexibleTimingConfirmed: boolean;
  /** Marca que o horário foi escolhido manualmente, evitando reaproveitar rascunhos automáticos antigos. */
  scheduledForExplicit?: boolean;
  reviewConfirmed: boolean;
  /** Dados opcionais de atribuição informados pelo cliente no checkout. */
  customerInstagram?: string;
  acquisitionSource?: 'instagram' | 'whatsapp' | 'google' | 'indicacao' | 'outro';
};

export type OrderStatus = 'received' | 'confirmed' | 'preparing' | 'ready' | 'out_for_delivery' | 'delivered' | 'picked_up' | 'cancelled';
export type OrderPaymentStatus = 'pending' | 'paid';


export type CreateOrderResult = {
  receiptToken?: string;
  receiptPickupLocationId?: string | null;
  orderId: string;
  orderNumber: number;
  total: number;
};

/** Origem disponível apenas para lançamentos feitos pela equipe da loja. */
export type ManualOrderSource = 'counter' | 'whatsapp' | 'phone' | 'ifood' | 'other';

export type ManualOrderItemInput = {
  productId: string;
  quantity: number;
  options: Array<{
    groupId: string;
    itemId: string;
    quantity: number;
  }>;
};

export type ManualOrderInput = {
  customerName: string;
  customerPhone?: string;
  /** Forma operacional combinada com o cliente. Mantém retirada como padrão. */
  fulfillment?: 'delivery' | 'pickup';
  source: ManualOrderSource;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  received: boolean;
  /** Quando informado, o pedido fica programado para um horário futuro. */
  scheduledFor?: string;
  /** Permite registrar um pedido em aberto com reposição pendente, com ou sem prazo. */
  allowBackorder?: boolean;
  notes?: string;
  items: ManualOrderItemInput[];
  stockLocationId?: string;
  requestId?: string;
};

export type OrderConfirmation = {
  receiptToken?: string;
  storeId?: string;
  /** Origem de comunicação validada no servidor; não define retirada/estoque. */
  receiptPickupLocationId?: string;
  orderId: string;
  orderNumber: number;
  total: number;
  paymentMethod: PaymentMethod;
  customerName: string;
  fulfillment: 'delivery' | 'pickup';
  storeName: string;
  /** Nome público do ponto escolhido, exibido apenas após o pedido ser aceito. */
  pickupPointName?: string;
  pickupPointAddress?: string;
  storeWhatsapp: string;
  pixEnabled: boolean;
  pixReceiptMode: 'copy_paste' | 'key';
  pixKeyType: string;
  pixKey: string;
  pixCopyPaste: string;
  /** Payload PIX dinâmico com o valor do pedido, usado também para gerar o QR Code. */
  pixPayload?: string;
  /** Explicação exibida ao cliente quando a configuração do PIX não permitiu gerar o valor. */
  pixGenerationError?: string;
  pixReceiver: string;
  orderMessage: string;
  changeAmount?: number;
  createdAt: string;
};

export type OrderItemOption = {
  id: string;
  orderItemId: string;
  groupName: string;
  optionName: string;
  optionKind: 'variant' | 'choice' | 'addon' | 'removal';
  priceDelta: number;
  quantity: number;
};

export type OrderItem = {
  id: string;
  orderId: string;
  productId?: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  variantName?: string;
  variantPriceDelta: number;
  itemTotal: number;
  options: OrderItemOption[];
  partyPackageWeightGrams?: number;
};

export type Order = {
  paymentReportedByCustomer?: boolean;
  pickupLocationId?: string;
  stockLocationId?: string;
  id: string;
  orderNumber: number;
  storeId: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  deliveryType: 'delivery' | 'pickup';
  desiredDate?: string;
  desiredPeriod?: string;
  recipientName?: string;
  recipientPhone?: string;
  deliveryAddress?: string;
  deliveryZipCode?: string;
  deliveryStreet?: string;
  deliveryNumber?: string;
  deliveryComplement?: string;
  deliveryNeighborhood?: string;
  deliveryZoneId?: string;
  deliveryZoneName?: string;
  deliveryFee?: number;
  deliveryCity?: string;
  deliveryState?: string;
  referencePoint?: string;
  cardMessage?: string;
  cardSignature?: string;
  anonymousSender?: boolean;
  floristDeliveryAttempts?: Array<{ id: string; at: string; reason: string }>;
  notes?: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  total: number;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  inventoryStatus?: 'not_tracked' | 'reserved' | 'awaiting_restock' | 'committed' | 'released';
  paymentReceivedAt?: string;
  paymentConfirmedBy?: string;
  needsChange?: boolean;
  changeFor?: number;
  changeAmount?: number;
  scheduledFor?: string;
  preparationEstimateMinutes?: number;
  source?: 'site' | 'whatsapp' | 'counter' | 'phone' | 'ifood' | 'other';
  customerInstagram?: string;
  acquisitionSource?: 'instagram' | 'whatsapp' | 'google' | 'indicacao' | 'outro';
  whatsappClickedAt?: string;
  createdAt: string;
  printedByPartnerId?: string;
  printedByPartnerIds?: string[];
  printedByPartnerName?: string;
  printedAt?: string;
  partnerSplitSnapshot?: OrderPartnerSplitSnapshot;
  items?: OrderItem[];
};

export type OrderPartnerSplitLine = {
  partner_id: string;
  name: string;
  share_bps: number;
  base_cents: number;
  filament_cents: number;
  total_cents: number;
  printed: boolean;
};

export type OrderPartnerSplitSnapshot = {
  mode: 'monthly_profit' | 'order_revenue';
  total_cents: number;
  printed_by_partner_id: string;
  printed_by_partner_ids?: string[];
  printed_by_partner_name: string;
  company_reserve_bps: number;
  company_cents: number;
  filament_allowance_bps: number;
  filament_allowance_cents: number;
  partners: OrderPartnerSplitLine[];
};

export type OrderDetailsUpdate = {
  pickupLocationId?: string;
  expectedPickupLocationId?: string;
  customerName: string;
  customerPhone?: string;
  scheduledFor?: string;
  notes?: string;
  /** A troca cria uma nova linha; a RPC libera a reserva antiga e reserva o novo produto no local do pedido. */
  items?: Array<{ itemId: string; productId?: never; quantity: number } | { itemId?: never; productId: string; quantity: number }>;
};
export type SaveProductInput = Omit<Product, 'imageUrl' | 'gallery' | 'images'> & {
  images?: ProductImage[];
};


export type PlatformStoreSummary = {
  businessSegment?: import('../segments/businessSegments').BusinessSegment;
  id: string;
  name: string;
  slug: string;
  city: string;
  state: string;
  ownerName?: string;
  ownerEmail?: string;
  active: boolean;
  accessStatus: StoreAccessStatus;
  productCount: number;
  activeProductCount: number;
  adminUserCount: number;
  subscriptionId?: string;
  subscriptionStatus?: 'trial' | 'active' | 'suspended' | 'cancelled';
  planId?: string;
  planName?: string;
  planCode?: string;
  billingAmount?: number;
  billingMode?: SubscriptionBillingMode;
  introFreeMonths?: number;
  introFirstChargeOn?: string;
  dueDay?: number;
  nextDueDate?: string;
  customDomain?: string;
  suspendedAt?: string;
  suspensionReason?: string;
  expiresAt?: string;
};

export type PlatformSystemCheck = {
  version: string;
  platformAdmin: boolean;
  stores: number;
  storesOnline: number;
  storesSuspended: number;
  plans: number;
  subscriptions: number;
  users: number;
  products: number;
  orders: number;
  deliveryZones: number;
  domains: number;
  analyticsEvents?: number;
  analyticsReady?: boolean;
  demoEnabled?: boolean;
  demoTrials?: number;
  demoTrialsExpiringSoon?: number;
  demoDurationDays?: number;
  demoWarningDays?: number;
  demoCronScheduled?: boolean;
  demoCronExists?: boolean;
  demoCronActive?: boolean;
  demoCronSchedule?: string | null;
};

export type PlatformDashboardStats = {
  storesTotal: number;
  storesOnline: number;
  storesSuspended: number;
  storesTrial: number;
  trialsExpiringSoon: number;
  monthlyRecurringRevenue: number;
};
export type PublicAnalyticsEventName = 'storefront_view' | 'product_view' | 'add_to_cart' | 'checkout_started';

export type CheckoutSecurityContext = {
  turnstileToken?: string;
  analyticsSessionId?: string;
  requestId?: string;
};

export type AnalyticsProductStat = {
  productId: string;
  name: string;
  views: number;
  addToCartSessions: number;
  soldUnits: number;
};

export type AnalyticsReport = {
  from: string;
  to: string;
  storefrontSessions: number;
  productViews: number;
  productViewSessions: number;
  addToCartSessions: number;
  checkoutSessions: number;
  orderSessions: number;
  orders: number;
  whatsappClicks: number;
  conversionRate: number;
  cartAbandonmentRate: number;
  checkoutAbandonmentRate: number;
  whatsappRate: number;
  revenue: number;
  averageTicket: number;
  topProducts: AnalyticsProductStat[];
  viewedNotSold: AnalyticsProductStat[];
};



export type SubscriptionPaymentStatus = 'pending' | 'proof_sent' | 'paid' | 'expired' | 'cancelled' | 'refunded' | 'rejected';
export type SubscriptionPaymentProvider = 'manual' | 'asaas';

export type SubscriptionPayment = {
  id: string;
  storeId: string;
  subscriptionId?: string;
  planId: string;
  amount: number;
  dueDate: string;
  provider: SubscriptionPaymentProvider;
  providerPaymentId?: string;
  status: SubscriptionPaymentStatus;
  pixPayload?: string;
  pixQrBase64?: string;
  providerExpirationAt?: string;
  proofRequired: boolean;
  proofSentAt?: string;
  paidAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  paymentIntent?: 'renewal' | 'plan_change';
  previousPlanId?: string;
  storeName?: string;
  planName?: string;
  previousPlanName?: string;
  dueDay?: number;
  nextDueDate?: string;
  billingState?: 'current' | 'overdue' | 'trial' | 'suspended' | 'cancelled' | 'complimentary' | 'none';
};

export type SubscriptionCharge = {
  payment: SubscriptionPayment;
  plan: { id: string; code: string; name: string; monthlyPrice: number };
  billing?: {
    provider: BillingProvider;
    pixKeyType: string;
    pixKey: string;
    pixHolderName: string;
    pixCity: string;
    pixCopyPaste: string;
    whatsapp: string;
    proofRequired: boolean;
    autoRenew: boolean;
  };
  autoRenew?: boolean;
  environment?: string;
};

export type FinancialDirection = 'income' | 'expense';
export type FinancialEntryStatus = 'pending' | 'paid' | 'cancelled';
export type FinancialDocumentType = 'nfe' | 'nfce' | 'nfse' | 'receipt' | 'boleto' | 'coupon' | 'other' | 'none';

export type FinancialCategory = {
  id: string;
  storeId: string;
  name: string;
  direction: FinancialDirection | 'both';
  active: boolean;
  sortOrder: number;
};

export type FinancialEntry = {
  id: string;
  storeId: string;
  direction: FinancialDirection;
  source: 'manual' | 'order' | 'adjustment' | 'purchase';
  orderId?: string;
  purchaseId?: string;
  categoryId?: string;
  description: string;
  amount: number;
  occurredOn: string;
  dueOn?: string;
  paidAt?: string;
  status: FinancialEntryStatus;
  paymentMethod?: string;
  counterparty?: string;
  documentType: FinancialDocumentType;
  documentNumber?: string;
  notes?: string;
  createdAt: string;
};

export type FinancialDocument = {
  id: string;
  storeId: string;
  entryId?: string;
  storagePath: string;
  originalName: string;
  mimeType?: string;
  extractionStatus: 'pending' | 'processed' | 'failed' | 'manual';
  extractedText?: string;
  extractedJson?: Record<string, unknown>;
  confidence?: number;
  createdAt: string;
};

export type FinancialDocumentSuggestion = {
  direction?: FinancialDirection;
  amount?: number | null;
  occurredOn?: string | null;
  dueOn?: string | null;
  documentType?: FinancialDocumentType;
  documentNumber?: string | null;
  counterparty?: string | null;
  description?: string;
  categoryName?: string | null;
  confidence?: number;
};

export type InventoryItemType = 'ingredient' | 'packaging' | 'finished_good' | 'operating' | 'other';
/** Categoria enxuta usada pela tela operacional; operating/other são materiais gerais. */
export type InventoryItemKind = 'ingredient' | 'packaging' | 'material';
export type InventoryUnit = 'g' | 'kg' | 'ml' | 'l' | 'un' | 'pack';
export type InventoryMovementType = 'purchase' | 'adjustment_in' | 'adjustment_out' | 'consumption' | 'production' | 'loss' | 'return' | 'opening_balance';

export type InventoryItem = {
  printingColorName?: string;
  printingColorOffered?: boolean;
  id: string;
  storeId: string;
  productId?: string;
  name: string;
  sku?: string;
  itemType: InventoryItemType;
  kind: InventoryItemKind;
  unit: InventoryUnit;
  currentQuantity: number;
  /** Alias de leitura da tela operacional. O valor canônico é currentQuantity. */
  quantity: number;
  averageUnitCost: number;
  lastUnitCost?: number;
  reorderPoint: number;
  /** Permite alertar o painel/PWA quando o saldo atingir o mínimo. */
  lowStockAlertEnabled: boolean;
  /** Alias de leitura da tela operacional. O valor canônico é reorderPoint. */
  minimumQuantity: number;
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type InventoryMovement = {
  id: string;
  storeId: string;
  inventoryItemId: string;
  movementType: InventoryMovementType;
  quantityDelta: number;
  quantityBefore: number;
  quantityAfter: number;
  unitCost: number;
  totalCost: number;
  sourceType?: string;
  sourceId?: string;
  sourceReference?: string;
  reason?: string;
  notes?: string;
  idempotencyKey?: string;
  createdBy?: string;
  createdAt: string;
};

export type InventoryPurchaseItemInput = {
  inventoryItemId: string;
  quantity: number;
  unitCost: number;
  notes?: string;
};

export type InventoryPurchaseInput = {
  storeId: string;
  items: InventoryPurchaseItemInput[];
  supplier?: string;
  occurredOn?: string;
  paymentMethod?: string;
  documentType?: string;
  documentNumber?: string;
  notes?: string;
  idempotencyKey?: string;
};

export type InventoryPurchaseResult = {
  purchaseId: string;
  financialEntryId?: string;
  totalAmount: number;
  duplicate: boolean;
};

export type InventoryAdjustmentInput = {
  storeId: string;
  inventoryItemId: string;
  quantityDelta: number;
  reason: string;
  notes?: string;
  unitCost?: number;
  movementType?: Exclude<InventoryMovementType, 'purchase'>;
  idempotencyKey?: string;
};

export type InventoryAdjustmentResult = {
  movementId: string;
  quantityAfter: number;
  averageUnitCost: number;
  duplicate: boolean;
};

export type ProductRecipe = {
  id: string;
  storeId: string;
  productId: string;
  name: string;
  yieldQuantity: number;
  yieldUnit: InventoryUnit;
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type ProductRecipeItem = {
  id: string;
  storeId: string;
  recipeId: string;
  inventoryItemId: string;
  /** Etapa da receita (ex.: Base, Finalização). Permite repetir o mesmo insumo em fases diferentes. */
  stage: string;
  quantity: number;
  unit: InventoryUnit;
  wastePercent: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type LowStockInventoryItem = Pick<InventoryItem, 'id' | 'name' | 'itemType' | 'unit' | 'currentQuantity' | 'reorderPoint' | 'averageUnitCost'> & {
  alertEnabled: boolean;
};

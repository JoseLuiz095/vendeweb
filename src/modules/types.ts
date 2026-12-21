export type ModuleSettings = {
  store_id: string; organization_id?: string; events_enabled: boolean; combos_enabled: boolean;
  rentals_enabled: boolean; rental_requires_deposit?: boolean; rental_hold_until_decision?: boolean;
  rental_max_pending_per_phone?: number; custom_enabled: boolean; max_quantity: number; lead_hours: number; urgency_bps: number;
};
export const disabledModules = (storeId: string): ModuleSettings => ({ store_id: storeId, events_enabled: false,
  combos_enabled: false, rentals_enabled: false, custom_enabled: false, max_quantity: 100, lead_hours: 24, urgency_bps: 0 });
export type OfferKind = 'product' | 'service' | 'printing3d' | 'custom' | 'rental';
export const offerKindLabels: Record<OfferKind, string> = { product: 'Produto', service: 'Serviço', printing3d: 'Impressão 3D', custom: 'Personalizado', rental: 'Aluguel' };
export type Offer = { id: string; store_id: string; organization_id: string; name: string; kind: OfferKind;
  price_cents: number; published: boolean; active: boolean; ready_now: boolean; max_quantity: number; lead_hours: number;
  stock_quantity: number | null; reserved_quantity: number; store_name?: string };
export type ComboVersion = { id: string; combo_id: string; seller_store_id: string; version: number; name: string; published: boolean; store_only?:boolean };
export type ComboItem = { id: string; version_id: string; store_id: string; offer_id: string; quantity: number; discount_bps: number;
  approval: 'pending' | 'approved' | 'rejected'; snapshot: { name: string; kind: OfferKind; price_cents: number } };
export type OrderPart = { id: string; order_id: string; store_id: string; code: number; total_cents: number; status: string; urgency: string; scheduled_for: string };
export type ModuleOrder = { id: string; code: number; seller_store_id: string; total_cents: number; charged_cents: number; paid_cents: number;
  status: string; customer_name: string; customer_phone: string; scheduled_for: string; expires_at: string };
export type ModuleOrderItem = { id: string; order_id: string; part_id: string; store_id: string; quantity: number; total_cents: number; status: string; snapshot: { name: string; kind: OfferKind; urgency_bps: number; discount_bps: number } };
export type Receivable = { part_id: string; store_id: string; amount_cents: number; settled_cents: number; status: string };
export type Refund = { id: string; order_id: string; part_id: string; amount_cents: number; status: string };
export type CustomRequest = { id: string; organization_id: string; store_id: string; customer_name: string; customer_phone: string;
  quantity: number; size: string; material: string; color: string; due_at: string; notes: string; status: string; final_cents: number | null; quote: PrintCosts | null;
  print_plan?: import('./printing3d').PrintPlan | null };
export type CustomFile = { id: string; request_id: string; name: string; storage_path: string; size_bytes: number };
export type RentalAsset = { offer_id: string; maintenance: boolean; maintenance_notes: string; equipment_name?: string; active?: boolean; units?: number; maintenance_units?: number };
export type RentalPhysicalUnit = { id: string; code: string; maintenance: boolean };
export type ChecklistItem = { label: string; checked: boolean };
export type RentalReservation = { id: string; item_id: string; offer_id: string; starts_at: string; ends_at: string; status: string;
  deposit_cents: number; deposit_reference: string | null; contract: string; assembly_checklist: ChecklistItem[]; return_checklist: ChecklistItem[];
  checked_out_at?: string | null; checked_out_by?: string | null; handover_method?: 'pickup' | 'delivery' | null;
  returned_at?: string | null; returned_by?: string | null; return_notes?: string; equipment_name?: string;
  physical_unit_code?: string | null; checkout_accessories?: string; return_accessories?: string;
  decision_reason?: string | null; decided_at?: string | null;
  order_id?: string; order_code?: number; total_cents?: number; billing_status?: string | null; order_paid_cents?: number | null };
export type RentalEvent = { id: number; offer_id: string; reservation_id: string | null; actor_id: string | null; occurred_at: string; action: string; details: { notes?: string; before?: Record<string, unknown>; after?: Record<string, unknown> } };
export type RentalAvailability = { checked_at: string; assets: { offer_id: string; equipment_name: string; maintenance: boolean; units?: number; maintenance_units?: number; free_units?: number; in_use: boolean; status: 'maintenance' | 'reserved' | 'available'; reservation_ids: string[] }[] };
export type PublicRentalAvailability = { offer_id: string; name: string; units: number; days: { day: string; free: number }[] };
export type PrintCosts = { grams: number; cents_per_gram: number; watts: number; energy_cents_kwh: number; hours: number;
  machine_cents_hour: number; labor_cents: number; finishing_cents: number; margin_bps: number;
  loss_bps?: number; packaging_cents?: number; other_cents?: number; fixed_fee_cents?: number; payment_fee_bps?: number; tax_bps?: number };
export type PublicCatalog = {
  rental_requires_deposit?: boolean;
  rental_hold_until_decision?: boolean;
  store?: { name: string; logo_url: string | null; city?: string | null; whatsapp?: string | null };
  offers: (Pick<Offer, 'id' | 'name' | 'kind' | 'price_cents' | 'store_id' | 'max_quantity' | 'lead_hours' | 'ready_now'> & {
    image_url?: string | null;
    description?: string | null;
    category_name?: string | null;
  })[];
  combos: {
    id: string; combo_id: string; version: number; name: string; store_only?: boolean;
    items: { id: string; offer_id?: string; name: string; quantity: number; price_cents: number; discount_bps: number; lead_hours: number; ready_now: boolean }[];
  }[];
};
export type CustomerOrder = {
  id: string; code: number; seller_store_id: string; status: string; total_cents: number; charged_cents: number;
  paid_cents: number; expires_at: string; refund_due_cents: number; store_only?: boolean;
  store_whatsapp?: string | null; rental_hold_until_decision?: boolean;
  rentals?: { name: string; status: string; starts_at: string; ends_at: string; checked_out: boolean; returned: boolean; deposit_cents?: number }[];
  pix: null | { receiptMode: 'key' | 'copy_paste'; key: string; copyPaste: string; receiver: string; city: string };
  items: { id: string; name: string; kind: OfferKind; store_id: string; quantity: number; total_cents: number; status: string; urgent: boolean;
    urgency_bps: number; urgency: string; ready_now: boolean; lead_hours: number }[];
};

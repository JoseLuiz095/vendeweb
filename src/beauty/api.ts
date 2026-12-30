import { invokePublicFunction, restFetch } from '../lib/supabaseRest';
export type Settings={public_enabled:boolean;terms:string;lead_minutes:number;hold_minutes:number};
export type Service={id:string;name:string;category:string;description:string;active:boolean};
export type Variant={id:string;service_id:string;label:string;price_cents:number;minutes:number;buffer_minutes:number;resource_id:string|null;active:boolean};
export type Staff={id:string;name:string;weekdays:number[];opens:string;closes:string;break_start:string|null;break_end:string|null;commission_bps:number;service_ids:string[];active:boolean};
export type Resource={id:string;name:string;active:boolean};
export type Rule={id:string;starts_on:string;ends_on:string;service_id:string|null;mode:'none'|'fixed'|'percent'|'full';amount:number;priority:number;active:boolean};
export type Block={id:string;staff_id:string|null;resource_id:string|null;starts_at:string;ends_at:string;reason:string};
export type Client={id:string;name:string;phone:string;email:string};
export type Supply={id:string;name:string;unit:'g'|'ml'|'un';quantity:number;minimum:number;unit_cost_cents:number;active:boolean};
export type Lead={id:string;name:string;phone:string;type:'waitlist'|'quote'|'plan';description:string;variant_id?:string|null;staff_id?:string|null;status:'open'|'contacted'|'closed';created_at:string};
export type Item={variant_id:string;service_id:string;name:string;label:string;price_cents:number;minutes:number;deposit_cents:number};
export type BookingStatus='awaiting_deposit'|'confirmed'|'arrived'|'in_service'|'completed'|'cancelled'|'no_show'|'expired';
export type Appointment={id:string;staff_id:string;client_id:string|null;customer_name:string;phone:string;starts_at:string;ends_at:string;total_cents:number;deposit_cents:number;paid_cents:number;commission_cents:number;commission_paid_cents:number;commission_due_cents:number;materials_cost_cents:number;items:Item[];status:BookingStatus;hold_until:string|null;policy:string;notes:string;source:'public'|'manual'};
export type Snapshot={settings:Settings;staff:Staff[];services:Service[];variants:Variant[];resources:Resource[];rules:Rule[];blocks:Block[];appointments:Appointment[];clients:Client[];supplies:Supply[];leads:Lead[];receipts:{id:string;appointment_id:string;customer_name:string;starts_at:string;amount_cents:number;method:string;reference:string;created_at:string}[];cash_today:number;payout_today:number};
export type PublicService=Pick<Service,'id'|'name'|'category'|'description'>&{variants:Pick<Variant,'id'|'label'|'price_cents'|'minutes'>[]};
export type PublicStaff=Pick<Staff,'id'|'name'|'service_ids'>;
export type Catalog={enabled:boolean;terms?:string;services?:PublicService[];staff?:PublicStaff[]};
export type Quote={slots:string[];total_cents:number;deposit_cents:number;minutes:number};
export type BookingInput={staff_id:string;variant_ids:string[];starts_at:string;customer_name:string;phone:string;request_id:string;client_id?:string;accepted_terms?:string;expected_total_cents:number;expected_deposit_cents:number;expected_minutes:number};
export type BookingResult={id:string;status:BookingStatus;total_cents:number;deposit_cents:number;hold_until:string|null};
export const admin=<T=unknown>(store:string,action:string,data:unknown={})=>restFetch<T>('rpc/food_beauty_admin_v1',{method:'POST',body:{p_store:store,p_action:action,p_data:data}});
export const beautyApi={
 lead:(store:string,input:{kind:'lead';type:'waitlist'|'quote'|'plan';name:string;phone:string;description:string;contact_allowed:boolean;request_id:string;variant_id?:string;staff_id?:string},captcha:string)=>invokePublicFunction<{id:string;status:'received'}>('food-beauty-booking',{store,input,captcha}),
 async snapshot(store:string, day:string) {
   const data = await admin<Snapshot>(store,'snapshot',{day});
   const lists = ['staff','services','variants','resources','rules','blocks','appointments','clients','supplies','leads','receipts'] as const;
   if (!data?.settings || lists.some(key => !Array.isArray(data[key]) || data[key].some(row => !row || typeof row !== 'object'))
     || !Number.isFinite(data.cash_today) || !Number.isFinite(data.payout_today)) {
     throw new Error('Os dados da agenda estão incompletos. Consulte novamente antes de marcar um horário.');
   }
   return data;
 },
 catalog:(store:string)=>restFetch<Catalog>('rpc/food_beauty_catalog_v1',{method:'POST',body:{p_store:store}}),
 slots:(store:string,variants:string[],staff:string,day:string,isAdmin=false)=>isAdmin?admin<Quote>(store,'slots',{variant_ids:variants,staff_id:staff,day}):restFetch<Quote>('rpc/food_beauty_slots_v1',{method:'POST',body:{p_store:store,p_variants:variants,p_staff:staff,p_day:day}}),
 book:(store:string,input:BookingInput,captcha:string,isAdmin=false)=>isAdmin?admin<BookingResult>(store,'booking.create',input):invokePublicFunction<BookingResult>('food-beauty-booking',{store,input,captcha}),
};
export const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
export const dayLocal=(date=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export const dateTime=(date:string)=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(date));
export const timeLocal=(date:string)=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date(date));
export const localToIso=(date:string)=>new Date(date+'-03:00').toISOString();
export const statusLabels:Record<BookingStatus,string>={awaiting_deposit:'Aguardando sinal',confirmed:'Confirmado',arrived:'Chegou',in_service:'Em atendimento',completed:'Concluído',cancelled:'Cancelado',no_show:'Não compareceu',expired:'Reserva expirada'};
export const nextStates:Partial<Record<BookingStatus,BookingStatus[]>>={awaiting_deposit:['cancelled'],confirmed:['arrived','no_show','cancelled'],arrived:['in_service','cancelled'],in_service:['completed']};

export type WaitlistSlot = {variant: string; staff: string; startsAt: string};
export function readWaitlistSlot(params: URLSearchParams): WaitlistSlot | undefined {
 const variant = params.get('encaixe');
 const staff = params.get('profissional');
 const startsAt = params.get('horario');
 const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 if (variant && staff && startsAt && uuid.test(variant) && uuid.test(staff) && Number.isFinite(Date.parse(startsAt))) {
  return {variant, staff, startsAt};
 }
}

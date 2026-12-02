/** Presentation-only paths: identifiers are always matched against authorized loaded records by the caller. */
export function fitnessPurchasePath(search: string, orderId?: string): string {
  const current = new URLSearchParams(search), params = new URLSearchParams();
  const storePath=current.get('loja');
  if(storePath&&/^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(storePath))params.set('loja',storePath);
  const offer=current.get('oferta');
  if(offer)params.set('oferta',offer);
  if (orderId) params.set('compra', orderId); else params.delete('compra');
  const query = params.toString();
  return `${query ? `?${query}` : ''}#fitness-portal-purchases`;
}

export function fitnessSlotDay(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function groupFitnessSlots<T extends { starts_at: string }>(slots: T[]): Array<{ day: string; slots: T[] }> {
  const days = new Map<string, T[]>();
  for (const slot of slots) {
    const day = fitnessSlotDay(slot.starts_at);
    if (day) days.set(day, [...(days.get(day) || []), slot]);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, entries]) => ({ day, slots: entries }));
}

export type ProfessionalArea = 'routine' | 'students' | 'agenda' | 'content' | 'deliveries' | 'messages';
export function professionalArea(value: string | null, kind: string): ProfessionalArea {
  if(kind!=='training'&&kind!=='nutrition')return 'routine';
  if (value === 'assessment') return 'students';
  if (value === 'deliveries') return kind === 'training' ? value : 'routine';
  return ['students', 'agenda', 'content', 'messages'].includes(value || '') ? value as ProfessionalArea : 'routine';
}

export function selectedFitnessOrders<T extends {id:string}>(orders:T[],selectedId?:string|null):T[]{
  return selectedId?orders.filter(order=>order.id===selectedId):orders;
}

export function fitnessOrderForAppointment<T extends {appointment?:{id:string}|null}>(orders:T[],appointmentId:string):T|undefined{
  const matches=orders.filter(order=>order.appointment?.id===appointmentId);
  return matches.length===1?matches[0]:undefined;
}

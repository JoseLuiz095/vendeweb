import type { RentalReservation } from './types';
import type { RentalLogistics } from '../workbench/pilotOperations';

export type RentalSituation = 'requested' | 'prepare' | 'in_use' | 'overdue' | 'return_due' | 'returned' | 'cancelled' | 'unrecorded';
export const rentalSituationLabels: Record<RentalSituation, string> = {
  requested: 'Aguardando confirmação', prepare: 'Preparar saída', in_use: 'Em uso', overdue: 'Devolução atrasada', return_due: 'Devolução hoje',
  returned: 'Devolvida', cancelled: 'Cancelada', unrecorded: 'Saída não registrada',
};
export function rentalSituation(r: RentalReservation, now = new Date()): RentalSituation {
  if (r.returned_at) return 'returned';
  // Cancelar o pedido não comprova a devolução física.
  if (r.checked_out_at) {
    if (Date.parse(r.ends_at) < now.getTime()) return 'overdue';
    if (new Date(r.ends_at).toDateString() === now.toDateString()) return 'return_due';
    return 'in_use';
  }
  if (r.status === 'cancelled') return 'cancelled';
  if (r.status === 'requested') return 'requested';
  if (r.status === 'returned') return 'unrecorded'; // legado sem evento comprovado
  return Date.parse(r.starts_at) < now.getTime() ? 'unrecorded' : 'prepare';
}
export function rentalInPeriod(r: RentalReservation, starts: number, ends: number, now = Date.now()): boolean {
  const effectiveEnd = r.checked_out_at && !r.returned_at ? Math.max(Date.parse(r.ends_at), now) : Date.parse(r.ends_at);
  return Date.parse(r.starts_at) < ends && effectiveEnd > starts;
}

export function hasRentalLogistics(reservation: RentalReservation): boolean {
  return reservation.status === 'reserved' || Boolean(reservation.checked_out_at || reservation.returned_at);
}

export function rentalLogisticsTasks(reservations: RentalReservation[], logistics: RentalLogistics[], isSelectedDay: (timestamp: string) => boolean) {
  const byOrder = new Map<string, RentalReservation[]>();
  for (const reservation of reservations) {
    if (!reservation.order_id || !hasRentalLogistics(reservation)) continue;
    const assigned = byOrder.get(reservation.order_id) ?? [];
    assigned.push(reservation);
    byOrder.set(reservation.order_id, assigned);
  }
  return logistics.flatMap(event => {
    const assigned = byOrder.get(event.order_id);
    if (!assigned?.length) return [];
    const steps = [
      { label: 'Entrega / montagem', at: event.delivery_at, completed: (r: RentalReservation) => r.checked_out_at || r.returned_at },
      { label: 'Retirada', at: event.collection_at, completed: (r: RentalReservation) => r.returned_at },
    ];
    return steps.flatMap(({ label, at, completed }) => {
      if (!at || !isSelectedDay(at)) return [];
      const pending = assigned.find(reservation => !completed(reservation));
      return [{ label, at, event, assigned, completed: !pending, nextId: (pending ?? assigned[0]).id }];
    });
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.event.order_id.localeCompare(b.event.order_id));
}

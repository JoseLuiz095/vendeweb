import type { PrintJob } from './printing3d';
import type { InventoryItem } from '../types';

/** Demanda de todos os lotes ativos, na unidade do estoque; não é reserva. */
export function planPrintMaterials(jobs: PrintJob[], items: InventoryItem[]) {
  const demand = new Map<string, { item: InventoryItem; required: number; jobs: Set<string>; invalid: boolean }>();
  let unresolved = 0;
  for (const job of jobs.filter(j => j.status === 'waiting' || j.status === 'printing')) {
    if (!job.plan.materials.length) unresolved++;
    for (const line of job.plan.materials) {
      const item = items.find(i => i.id === line.inventory_item_id);
      if (!item || item.active === false) { unresolved++; continue; }
      const factor = line.unit === item.unit ? 1 : ({ 'g:kg': .001, 'kg:g': 1000, 'ml:l': .001, 'l:ml': 1000 } as Record<string, number>)[`${line.unit}:${item.unit}`];
      const quantity = line.quantity * (line.basis === 'piece' ? job.quantity : 1) * factor;
      const entry = demand.get(item.id) || { item, required: 0, jobs: new Set<string>(), invalid: false };
      entry.jobs.add(job.id);
      if (!Number.isFinite(quantity) || quantity < 0) { entry.invalid = true; unresolved++; }
      else entry.required += quantity;
      demand.set(item.id, entry);
    }
  }
  const materials = [...demand.values()].map(entry => ({ ...entry, jobs: entry.jobs.size,
    missing: Math.max(0, entry.required - entry.item.currentQuantity),
    remaining: entry.item.currentQuantity - entry.required,
  })).sort((a, b) => Number(b.missing > 0) - Number(a.missing > 0) || a.item.name.localeCompare(b.item.name, 'pt-BR'));
  return { materials, unresolved };
}

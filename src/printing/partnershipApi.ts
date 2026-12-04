// shared_future / printing3d — acesso às tabelas food_print_partnership* (RLS por loja, chave publishable).
import { restFetch } from '../lib/supabaseRest';
import type { InventoryMovement } from '../types';
import type { MaterialOwners, Partner, PartnershipSettings } from './partnership';

const enc = encodeURIComponent;

export type PartnershipData = { settings: PartnershipSettings; partners: Partner[]; owners: MaterialOwners };

export const partnershipApi = {
  async load(storeId: string): Promise<PartnershipData> {
    const [settings, partners, owners] = await Promise.all([
      restFetch<PartnershipSettings[]>(`food_print_partnership?select=enabled,company_reserve_bps&store_id=eq.${enc(storeId)}`),
      restFetch<Partner[]>(
        `food_print_partners?select=id,name,share_bps,printer_label,printer_watts,machine_cents_hour,active,sort_order&store_id=eq.${enc(storeId)}&order=sort_order.asc,created_at.asc&limit=50`,
      ),
      restFetch<{ inventory_item_id: string; partner_id: string }[]>(
        `food_print_partner_materials?select=inventory_item_id,partner_id&store_id=eq.${enc(storeId)}&limit=1000`,
      ),
    ]);
    return {
      settings: settings[0] || { enabled: false, company_reserve_bps: 0 },
      partners,
      owners: Object.fromEntries(owners.map((o) => [o.inventory_item_id, o.partner_id])),
    };
  },

  async saveSettings(storeId: string, settings: PartnershipSettings) {
    await restFetch(`food_print_partnership?on_conflict=store_id`, {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: { store_id: storeId, enabled: settings.enabled, company_reserve_bps: settings.company_reserve_bps, updated_at: new Date().toISOString() },
    });
  },

  async savePartner(storeId: string, partner: Omit<Partner, 'id'> & { id?: string }) {
    const body = {
      store_id: storeId,
      name: partner.name.trim(),
      share_bps: partner.share_bps,
      printer_label: partner.printer_label.trim(),
      printer_watts: partner.printer_watts,
      machine_cents_hour: partner.machine_cents_hour,
      active: partner.active,
      sort_order: partner.sort_order,
      updated_at: new Date().toISOString(),
    };
    if (partner.id) {
      await restFetch(`food_print_partners?id=eq.${enc(partner.id)}&store_id=eq.${enc(storeId)}`, { method: 'PATCH', prefer: 'return=minimal', body });
    } else {
      await restFetch(`food_print_partners`, { method: 'POST', prefer: 'return=minimal', body });
    }
  },

  async removePartner(storeId: string, partnerId: string) {
    await restFetch(`food_print_partners?id=eq.${enc(partnerId)}&store_id=eq.${enc(storeId)}`, { method: 'DELETE', prefer: 'return=minimal' });
  },

  async setOwner(storeId: string, itemId: string, partnerId: string | null) {
    if (!partnerId) {
      await restFetch(`food_print_partner_materials?inventory_item_id=eq.${enc(itemId)}&store_id=eq.${enc(storeId)}`, { method: 'DELETE', prefer: 'return=minimal' });
      return;
    }
    await restFetch(`food_print_partner_materials?on_conflict=inventory_item_id`, {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: { inventory_item_id: itemId, store_id: storeId, partner_id: partnerId },
    });
  },

  /** Consumo de estoque (saídas) do mês, paginado. */
  async monthConsumption(storeId: string, month: string): Promise<Pick<InventoryMovement, 'inventoryItemId' | 'quantityDelta' | 'totalCost' | 'createdAt'>[]> {
    const [y, m] = month.split('-').map(Number);
    const start = new Date(Date.UTC(y, m - 1, 1)).toISOString();
    const end = new Date(Date.UTC(y, m, 1)).toISOString();
    const out: Pick<InventoryMovement, 'inventoryItemId' | 'quantityDelta' | 'totalCost' | 'createdAt'>[] = [];
    for (let offset = 0; offset < 20000; offset += 1000) {
      const rows = await restFetch<{ inventory_item_id: string; quantity_delta: number | string; total_cost: number | string; created_at: string }[]>(
        `food_inventory_movements?select=inventory_item_id,quantity_delta,total_cost,created_at&store_id=eq.${enc(storeId)}&quantity_delta=lt.0&created_at=gte.${enc(start)}&created_at=lt.${enc(end)}&order=created_at.asc&limit=1000&offset=${offset}`,
      );
      out.push(...rows.map((r) => ({ inventoryItemId: r.inventory_item_id, quantityDelta: Number(r.quantity_delta), totalCost: Number(r.total_cost), createdAt: r.created_at })));
      if (rows.length < 1000) break;
    }
    return out;
  },
};

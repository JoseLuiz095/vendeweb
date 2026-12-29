// shared_future / printing3d — acesso às tabelas food_print_partnership* (RLS por loja, chave publishable) + modo demo.
import { isDemoMode } from '../lib/config';
import { restFetch } from '../lib/supabaseRest';
import type { InventoryMovement } from '../types';
import {
  DEFAULT_ORDER_SPLIT_CONFIG,
  type MaterialOwners,
  type Partner,
  type PartnershipSettings,
} from './partnership';

const enc = encodeURIComponent;
const DEMO_PARTNERSHIP_PREFIX = 'vendeweb_demo_print_partnership_v1:';

export type PartnershipData = { settings: PartnershipSettings; partners: Partner[]; owners: MaterialOwners };

const defaultSettings = (): PartnershipSettings => ({
  enabled: false,
  company_reserve_bps: DEFAULT_ORDER_SPLIT_CONFIG.company_reserve_bps,
  split_mode: DEFAULT_ORDER_SPLIT_CONFIG.split_mode,
  filament_allowance_bps: DEFAULT_ORDER_SPLIT_CONFIG.filament_allowance_bps,
});

const defaultDemoPartnership = (): PartnershipData => ({
  settings: defaultSettings(),
  partners: [
    {
      id: 'demo-partner-1',
      name: 'Sócio 1',
      share_bps: DEFAULT_ORDER_SPLIT_CONFIG.partner_share_bps,
      printer_label: 'Impressora 1',
      printer_watts: 200,
      machine_cents_hour: 150,
      active: true,
      sort_order: 0,
    },
    {
      id: 'demo-partner-2',
      name: 'Sócio 2',
      share_bps: DEFAULT_ORDER_SPLIT_CONFIG.partner_share_bps,
      printer_label: 'Impressora 2',
      printer_watts: 200,
      machine_cents_hour: 150,
      active: true,
      sort_order: 1,
    },
  ],
  owners: {},
});

const readDemoPartnership = (storeId: string): PartnershipData => {
  try {
    const raw = localStorage.getItem(DEMO_PARTNERSHIP_PREFIX + storeId);
    if (!raw) return defaultDemoPartnership();
    const parsed = JSON.parse(raw) as Partial<PartnershipData>;
    return {
      settings: { ...defaultSettings(), ...(parsed.settings || {}) },
      partners: Array.isArray(parsed.partners) ? parsed.partners : defaultDemoPartnership().partners,
      owners: parsed.owners && typeof parsed.owners === 'object' ? parsed.owners : {},
    };
  } catch {
    return defaultDemoPartnership();
  }
};

const writeDemoPartnership = (storeId: string, data: PartnershipData) => {
  try {
    localStorage.setItem(DEMO_PARTNERSHIP_PREFIX + storeId, JSON.stringify(data));
  } catch {
    // Ignora falha de armazenamento local em ambiente restrito
  }
};

const isMissingSplitColumns = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return /split_mode|filament_allowance_bps/i.test(message) && /schema cache|column .* does not exist|could not find/i.test(message);
};

export const partnershipApi = {
  async load(storeId: string): Promise<PartnershipData> {
    if (isDemoMode) {
      return readDemoPartnership(storeId);
    }
    const loadSettings = async () => {
      try {
        return await restFetch<PartnershipSettings[]>(
          `food_print_partnership?select=enabled,company_reserve_bps,split_mode,filament_allowance_bps&store_id=eq.${enc(storeId)}`,
          { ignoreDiagnostics: isMissingSplitColumns },
        );
      } catch (error) {
        if (!isMissingSplitColumns(error)) throw error;
        return restFetch<PartnershipSettings[]>(
          `food_print_partnership?select=enabled,company_reserve_bps&store_id=eq.${enc(storeId)}`,
        );
      }
    };

    const [settings, partners, owners] = await Promise.all([
      loadSettings(),
      restFetch<Partner[]>(
        `food_print_partners?select=id,name,share_bps,printer_label,printer_watts,machine_cents_hour,active,sort_order&store_id=eq.${enc(storeId)}&order=sort_order.asc,created_at.asc&limit=50`,
      ),
      restFetch<{ inventory_item_id: string; partner_id: string }[]>(
        `food_print_partner_materials?select=inventory_item_id,partner_id&store_id=eq.${enc(storeId)}&limit=1000`,
      ),
    ]);
    const current = settings[0];
    return {
      settings: current
        ? {
            enabled: current.enabled,
            company_reserve_bps: current.company_reserve_bps ?? 0,
            split_mode: current.split_mode ?? 'monthly_profit',
            filament_allowance_bps: current.filament_allowance_bps ?? 2000,
          }
        : defaultSettings(),
      partners,
      owners: Object.fromEntries(owners.map((o) => [o.inventory_item_id, o.partner_id])),
    };
  },

  async saveSettings(storeId: string, settings: PartnershipSettings) {
    if (isDemoMode) {
      const current = readDemoPartnership(storeId);
      current.settings = {
        enabled: settings.enabled,
        company_reserve_bps: settings.company_reserve_bps,
        split_mode: settings.split_mode ?? current.settings.split_mode ?? 'monthly_profit',
        filament_allowance_bps: settings.filament_allowance_bps ?? current.settings.filament_allowance_bps ?? 2000,
      };
      writeDemoPartnership(storeId, current);
      return;
    }
    const payload = {
      store_id: storeId,
      enabled: settings.enabled,
      company_reserve_bps: settings.company_reserve_bps,
      split_mode: settings.split_mode ?? 'monthly_profit',
      filament_allowance_bps: settings.filament_allowance_bps ?? 2000,
      updated_at: new Date().toISOString(),
    };
    try {
      await restFetch(`food_print_partnership?on_conflict=store_id`, {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: payload,
        ignoreDiagnostics: isMissingSplitColumns,
      });
    } catch (error) {
      if (!isMissingSplitColumns(error)) throw error;
      await restFetch(`food_print_partnership?on_conflict=store_id`, {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          store_id: storeId,
          enabled: settings.enabled,
          company_reserve_bps: settings.company_reserve_bps,
          updated_at: new Date().toISOString(),
        },
      });
    }
  },

  async savePartner(storeId: string, partner: Omit<Partner, 'id'> & { id?: string }) {
    if (isDemoMode) {
      const current = readDemoPartnership(storeId);
      const nextPartner: Partner = {
        id: partner.id || crypto.randomUUID(),
        name: partner.name.trim(),
        share_bps: partner.share_bps,
        printer_label: partner.printer_label.trim(),
        printer_watts: partner.printer_watts,
        machine_cents_hour: partner.machine_cents_hour,
        active: partner.active,
        sort_order: partner.sort_order,
      };
      const existingIdx = current.partners.findIndex((p) => p.id === nextPartner.id);
      if (existingIdx >= 0) current.partners[existingIdx] = nextPartner;
      else current.partners.push(nextPartner);
      writeDemoPartnership(storeId, current);
      return;
    }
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
    if (isDemoMode) {
      const current = readDemoPartnership(storeId);
      current.partners = current.partners.filter((p) => p.id !== partnerId);
      for (const [itemId, ownerId] of Object.entries(current.owners)) {
        if (ownerId === partnerId) delete current.owners[itemId];
      }
      writeDemoPartnership(storeId, current);
      return;
    }
    await restFetch(`food_print_partners?id=eq.${enc(partnerId)}&store_id=eq.${enc(storeId)}`, { method: 'DELETE', prefer: 'return=minimal' });
  },

  async setOwner(storeId: string, itemId: string, partnerId: string | null) {
    if (isDemoMode) {
      const current = readDemoPartnership(storeId);
      if (!partnerId) delete current.owners[itemId];
      else current.owners[itemId] = partnerId;
      writeDemoPartnership(storeId, current);
      return;
    }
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
    if (isDemoMode) return [];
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

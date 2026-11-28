import { restFetch } from '../lib/supabaseRest';
import { stockLocationsApi } from './stockLocationsApi';

export const counterSalesModeEvent = 'vendeweb:counter-sales-mode';
export type CounterSession = {
  id: string; store_id: string; location_id: string; name: string;
  status: 'open' | 'closed' | 'cancelled'; revision: number;
  opened_at: string; closed_at: string | null;
  expected_amount: number | string | null; pix_received: number | string | null;
  cash_received: number | string | null; difference: number | string | null;
  closing_note: string | null; pix_checked: boolean; cash_checked: boolean;
};
export type CounterItem = {
  session_id: string; product_id: string; product_name: string; unit_price: number | string;
  allocated: number; withdrawn: number; remaining: number | null; losses: number; gifts: number; sold: number | null;
};
export type CounterEvent = { id: string; action: string; payload: Record<string, unknown>; created_at: string };
const enc = encodeURIComponent;
export const counterSalesApi = {
  mode: (store: string) => restFetch<{ enabled: boolean }>('rpc/food_counter_sale_mode_v1', { method: 'POST', body: { p_store_id: store } }),
  async command(store: string, action: string, data: Record<string, unknown>, requestId: string) {
    const result = await restFetch<{ id?: string; enabled?: boolean; revision?: number; replayed?: boolean }>('rpc/food_counter_sale_command_v1', {
      method: 'POST', body: { p_store_id: store, p_action: action, p_data: data, p_request_id: requestId },
    });
    if (action === 'configure') window.dispatchEvent(new CustomEvent(counterSalesModeEvent, { detail: store }));
    return result;
  },
  async load(store: string) {
    const [mode, open, history, [locations, balances]] = await Promise.all([
      counterSalesApi.mode(store),
      restFetch<CounterSession[]>(`food_counter_sales?store_id=eq.${enc(store)}&status=eq.open&select=*&order=opened_at.desc`),
      restFetch<CounterSession[]>(`food_counter_sales?store_id=eq.${enc(store)}&status=neq.open&select=*&order=opened_at.desc&limit=50`),
      stockLocationsApi.list(store),
    ]);
    return { mode, sessions: [...open, ...history], locations, balances };
  },
  async detail(store: string, id: string) {
    const [items, events] = await Promise.all([
      restFetch<CounterItem[]>(`food_counter_sale_items?store_id=eq.${enc(store)}&session_id=eq.${enc(id)}&select=*&order=product_name.asc`),
      restFetch<CounterEvent[]>(`food_counter_sale_events?store_id=eq.${enc(store)}&session_id=eq.${enc(id)}&select=id,action,payload,created_at&order=created_at.desc&limit=100`),
    ]);
    return { items, events };
  },
};

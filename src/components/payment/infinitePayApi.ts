import { getSupabaseClient } from '../../lib/supabase';

export async function infinitePayApi<T>(body: object): Promise<T> {
  const { data, error } = await getSupabaseClient().functions.invoke('food-infinitepay', { body, timeout: 15000 });
  if (!error) return data;
  const detail = await error.context?.json?.().catch(() => null);
  throw new Error(typeof detail?.error === 'string' ? detail.error : 'Não foi possível conectar à InfinitePay.');
}

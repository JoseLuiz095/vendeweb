import { mintReceiptClaim, openReceiptClaim } from './receiptCapability.ts';

const encoder = new TextEncoder();
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export const infinitePayUuid = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

export function infinitePayEnabled(storeId: string) {
  const secret = Deno.env.get('INFINITEPAY_SECRET') || '';
  const stores = (Deno.env.get('INFINITEPAY_PILOT_STORES') || '').split(',').map(store => store.trim());
  return secret.length >= 32 && stores.includes(storeId);
}

function secret() {
  const value = Deno.env.get('INFINITEPAY_SECRET') || '';
  if (value.length < 32) throw new Error('InfinitePay indisponível.');
  return value;
}

export const onlinePaymentToken = (orderId: string, storeId: string, amount: number) =>
  mintReceiptClaim({ orderId, storeId, amount, version: 0 }, 'infinitepay:order:' + secret());
export const readOnlinePaymentToken = (token: string) => openReceiptClaim(token, 'infinitepay:order:' + secret());

async function connectionKey() {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode('infinitepay:key:' + secret()));
  return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function sealInfinitePayKey(storeId: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(storeId) }, await connectionKey(), encoder.encode(value));
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(ciphertext)));
}

export async function openInfinitePayKey(storeId: string, value: string) {
  const bytes = Uint8Array.from(atob(value), character => character.charCodeAt(0));
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: encoder.encode(storeId) }, await connectionKey(), bytes.slice(12));
  return new TextDecoder().decode(plaintext);
}

export async function infinitePayRequest(path: 'links' | 'payment_check', key: string, body: object) {
  const response = await fetch('https://api.checkout.infinitepay.io/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Api-Key': key },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error('A InfinitePay não aceitou a solicitação. Confira a chave e o Checkout Integrado.');
  return await response.json();
}

export function readInfinitePayLink(result: Record<string, unknown>, handle: string) {
  const candidate = result.checkout_url ?? result.link ?? result.url;
  if (typeof candidate !== 'string') throw new Error('Link de pagamento não retornado.');
  const url = new URL(candidate);
  if (url.origin !== 'https://checkout.infinitepay.io' || url.username || url.password) throw new Error('Link de pagamento inválido.');
  const [seller, slug, ...extra] = url.pathname.split('/').filter(Boolean);
  if (seller?.toLowerCase() !== handle.toLowerCase() || !/^[\w-]{1,150}$/.test(slug || '') || extra.length ||
    (result.slug !== undefined && result.slug !== slug)) throw new Error('Conta de recebimento divergente.');
  return { url: url.href, slug };
}

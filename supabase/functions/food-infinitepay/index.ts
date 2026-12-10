import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.112.4';
import {
  infinitePayEnabled, infinitePayRequest, infinitePayUuid, openInfinitePayKey,
  readInfinitePayLink, readOnlinePaymentToken, sealInfinitePayKey,
} from '../_shared/infinitePay.ts';

const connectionFields = 'handle,enabled,pix,seller_installments,pix_discount,ask_delivery_address,expiry_minutes';
const orderFields = 'id,store_id,total,payment_status,payment_method,status,delivery_type';
const tokenId = /^[a-zA-Z0-9_-]{1,150}$/;
const defaults = { handle: '', enabled: false, pix: true, seller_installments: 12, pix_discount: 0, ask_delivery_address: false, expiry_minutes: 60 };

Deno.serve(async request => {
  const origin = request.headers.get('origin') || '';
  const headers = {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  };
  const reply = (status: number, result: object) => new Response(JSON.stringify(result), { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply(405, { error: 'Método indisponível.' });
  const url = Deno.env.get('SUPABASE_URL') || '';
  const service = Deno.env.get('SUPABASE_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anon = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!url || !service || !anon) return reply(503, { error: 'Pagamento online indisponível.' });
  const auth = { persistSession: false, autoRefreshToken: false };
  const admin = createClient(url, service, { auth });
  try {
    const reader = request.body?.getReader();
    const decoder = new TextDecoder();
    let input = '', size = 0;
    if (!reader) return reply(400, { error: 'Solicitação inválida.' });
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) { await reader.cancel(); return reply(413, { error: 'Solicitação muito grande.' }); }
      input += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(input + decoder.decode());
    const query = new URL(request.url).searchParams;
    const verifyPayment = async (reference: string, slug: string, transaction: string) => {
      const { data: attempt, error } = await admin.from('food_infinitepay_attempts').select('*')
        .eq('reference', reference).eq('provider_slug', slug).maybeSingle();
      if (error) throw error;
      if (!attempt) return 'unknown';
      if (attempt.outcome) return attempt.outcome;
      const key = await openInfinitePayKey(attempt.store_id, attempt.sealed_key);
      const result = await infinitePayRequest('payment_check', key, {
        handle: attempt.handle, order_nsu: reference, transaction_nsu: transaction, slug,
      });
      if (result.success !== true || result.paid !== true) return 'unconfirmed';
      const method = result.capture_method === 'credit_card' ? 'card' : result.capture_method === 'pix' ? 'pix' : 'unknown';
      const { data: status, error: applyError } = await admin.rpc('food_infinitepay_apply_v1', {
        p_reference: reference, p_slug: slug, p_transaction: transaction, p_method: method,
        p_amount: Number.isSafeInteger(result.amount) ? result.amount : 0,
        p_paid: Number.isSafeInteger(result.paid_amount) ? result.paid_amount : 0,
      });
      if (applyError) throw applyError;
      return status;
    };
    if (query.get('notification') === 'payment') {
      const { order_nsu: reference, transaction_nsu: transaction, invoice_slug: slug } = body;
      if (!infinitePayUuid(reference) || typeof transaction !== 'string' || !tokenId.test(transaction) ||
          typeof slug !== 'string' || !tokenId.test(slug)) return reply(400, { error: 'Evento inválido.' });
      const result = await verifyPayment(reference, slug, transaction);
      if (result === 'unconfirmed') return reply(400, { error: 'Pagamento sem confirmação.' });
      return reply(200, { received: true });
    }

    if (body.action === 'offer') {
      if (!infinitePayUuid(body.storeId) || !infinitePayEnabled(body.storeId)) return reply(200, { available: false });
      const { data, error } = await admin.from('food_infinitepay_connections').select('pix')
        .eq('store_id', body.storeId).eq('enabled', true).maybeSingle();
      if (error) throw error;
      return reply(200, { available: Boolean(data), pix: data?.pix === true });
    }

    if (body.action === 'settings' || body.action === 'save') {
      const storeId = body.storeId;
      if (!infinitePayUuid(storeId) || !infinitePayEnabled(storeId)) return reply(200, { available: false });
      const jwt = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
      if (!jwt) return reply(401, { error: 'Entre na sua conta.' });
      const client = createClient(url, anon, { auth, global: { headers: { Authorization: 'Bearer ' + jwt } } });
      const { data: { user }, error: userError } = await admin.auth.getUser(jwt);
      if (userError || !user || user.is_anonymous) return reply(401, { error: 'Entre na sua conta.' });
      const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel(jwt);
      const { data: membership, error: memberError } = await client.from('food_store_users')
        .select('role,must_change_password').eq('user_id', user.id).eq('store_id', storeId).eq('active', true).maybeSingle();
      if (assuranceError || (assurance?.nextLevel === 'aal2' && assurance.currentLevel !== 'aal2') ||
        memberError || !membership || membership.must_change_password || !['owner', 'admin'].includes(membership.role)) {
        return reply(403, { error: 'Você não pode configurar o pagamento desta loja.' });
      }
      const { data: saved, error } = await admin.from('food_infinitepay_connections').select(connectionFields)
        .eq('store_id', storeId).maybeSingle();
      if (error) throw error;
      if (body.action === 'settings') {
        const { data: reviews, error: reviewError } = await admin.from('food_infinitepay_attempts')
          .select('order_id,gross_cents,food_orders(order_number)').eq('store_id', storeId).eq('outcome', 'review').limit(20);
        if (reviewError) throw reviewError;
        return reply(200, { available: true, connected: Boolean(saved), settings: saved ?? defaults, reviews });
      }
      const handle = typeof body.handle === 'string' ? body.handle.trim().replace(/^\$/, '').toLowerCase() : '';
      const bounded = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
      if (!/^[a-z\d_.-]{1,80}$/.test(handle) || typeof body.enabled !== 'boolean' || typeof body.pix !== 'boolean' || typeof body.ask_delivery_address !== 'boolean' ||
        !bounded(body.seller_installments, 0, 12) || !bounded(body.pix_discount, 0, 99) || !bounded(body.expiry_minutes, 10, 1440)) {
        return reply(400, { error: 'Revise a InfiniteTag e as opções de pagamento.' });
      }
      const changes = { handle, enabled: body.enabled, pix: body.pix, seller_installments: body.seller_installments,
        pix_discount: body.pix_discount, ask_delivery_address: body.ask_delivery_address, expiry_minutes: body.expiry_minutes };
      if (changes.enabled) {
        const { data: store, error: storeError } = await admin.from('food_stores')
          .select('pix_enabled,show_pix_before_confirmation').eq('id', storeId).maybeSingle();
        if (storeError) throw storeError;
        if (!store?.pix_enabled || !store.show_pix_before_confirmation)
          return reply(400, { error: 'Ative e salve o Pix no checkout da loja antes de ativar a InfinitePay.' });
      }
      if (body.key) {
        if (typeof body.key !== 'string' || !/^inchk_[a-zA-Z\d_-]{8,240}$/.test(body.key)) return reply(400, { error: 'Chave de integração inválida.' });
        try {
          const result = await infinitePayRequest('links', body.key, {
            handle, order_nsu: crypto.randomUUID(), items: [{ description: 'Validação de conexão VendeWeb', quantity: 1, price: 100 }],
            options: { single_payment: true, valid_until: new Date(Date.now() + 600000).toISOString() },
          });
          readInfinitePayLink(result, handle);
        } catch {
          return reply(422, { error: 'Confira a InfiniteTag, a chave e se o Checkout Integrado está habilitado.' });
        }
        const { error: saveError } = await admin.from('food_infinitepay_connections')
          .upsert({ store_id: storeId, ...changes, sealed_key: await sealInfinitePayKey(storeId, body.key) });
        if (saveError) throw saveError;
      } else {
        if (!saved || saved.handle !== handle) return reply(400, { error: 'Informe a chave de integração da conta.' });
        const { data: updated, error: saveError } = await admin.from('food_infinitepay_connections')
          .update(changes).eq('store_id', storeId).eq('handle', handle).select('store_id').maybeSingle();
        if (saveError || !updated) throw new Error('settings_changed');
      }
      return reply(200, { available: true, connected: true, settings: changes });
    }

    if (body.action !== 'status' && body.action !== 'start') return reply(400, { error: 'Solicitação inválida.' });
    let claim;
    try { claim = await readOnlinePaymentToken(body.token); }
    catch { return reply(403, { error: 'Link do pedido inválido ou expirado.' }); }
    const { data: order, error: orderError } = await admin.from('food_orders').select(orderFields)
      .eq('id', claim.orderId).eq('store_id', claim.storeId).maybeSingle();
    if (orderError) throw orderError;
    if (!order) return reply(404, { error: 'Pedido indisponível.' });
    const { data: existing, error: readError } = await admin.from('food_infinitepay_attempts').select('outcome,checkout_url,expires_at,base_cents,reference,provider_slug')
      .eq('store_id', claim.storeId).eq('order_id', claim.orderId).maybeSingle();
    if (readError) throw readError;
    // The customer's return is a recovery path if the provider notification is delayed.
    if (body.action === 'status' && existing?.provider_slug && body.slug === existing.provider_slug &&
      typeof body.transaction === 'string' && tokenId.test(body.transaction) && !existing.outcome) {
      const result = await verifyPayment(existing.reference, existing.provider_slug, body.transaction);
      if (result === 'paid' || result === 'review') return reply(200, { status: result });
    }
    if (existing?.outcome === 'review') return reply(200, { status: 'review' });
    if (order.status === 'cancelled') return reply(200, { status: 'cancelled' });
    if (order.payment_status === 'paid') return reply(200, { status: 'paid' });
    const cents = Math.round(Number(order.total) * 100);
    if (order.payment_method !== 'pix' || cents !== Math.round(claim.amount * 100) ||
      (existing && existing.base_cents !== cents)) return reply(200, { status: 'review' });
    if (existing) {
      if (Date.parse(existing.expires_at) <= Date.now()) return reply(200, { status: 'expired' });
      return reply(200, { status: existing.checkout_url ? 'pending' : 'creating', url: existing.checkout_url });
    }
    if (body.action === 'status') return reply(200, { status: 'ready' });
    if (!infinitePayEnabled(claim.storeId)) return reply(409, { error: 'A loja pausou o pagamento online.' });
    const { data: connection, error: connectionError } = await admin.from('food_infinitepay_connections').select('*')
      .eq('store_id', claim.storeId).eq('enabled', true).maybeSingle();
    if (connectionError) throw connectionError;
    if (!connection || cents < 100) return reply(409, { error: 'Pagamento online indisponível. Fale com a loja.' });
    const key = await openInfinitePayKey(claim.storeId, connection.sealed_key);
    const reference = crypto.randomUUID();
    const expires = new Date(Date.now() + connection.expiry_minutes * 60000).toISOString();
    const { error: insertError } = await admin.from('food_infinitepay_attempts').insert({
      order_id: claim.orderId, store_id: claim.storeId, reference, base_cents: cents, handle: connection.handle,
      sealed_key: connection.sealed_key, expires_at: expires, pix_discount: connection.pix ? connection.pix_discount : 0,
    });
    if (insertError?.code === '23505') return reply(200, { status: 'creating' });
    if (insertError) throw insertError;
    try {
      const returnUrl = String(body.returnUrl || '');
      const target = new URL(returnUrl);
      const origins = new Set(['https://vendeweb.com.br', 'https://www.vendeweb.com.br',
        ...(Deno.env.get('PUBLIC_APP_ORIGINS') || '').split(',').map(value => value.trim())]);
      let allowed = origins.has(target.origin);
      if (!allowed && target.protocol === 'https:' && !target.port && !target.username && !target.password) {
        const { data: domain } = await admin.from('food_store_domains').select('id')
          .eq('store_id', claim.storeId).eq('domain', target.hostname).eq('active', true).maybeSingle();
        allowed = Boolean(domain);
      }
      const returnToOrder = allowed && target.origin === origin &&
        target.pathname.endsWith('/pedido/' + claim.orderId) && !target.search && !target.hash;
      const result = await infinitePayRequest('links', key, {
        handle: connection.handle, order_nsu: reference, webhook_url: new URL('/functions/v1/food-infinitepay?notification=payment', url).href,
        ...(returnToOrder ? { redirect_url: target.href } : {}),
        items: [{ description: 'Pedido VendeWeb', quantity: 1, price: cents }],
        options: {
          single_payment: true, valid_until: expires, assured_installments: connection.seller_installments,
          require_delivery_address: connection.ask_delivery_address && order.delivery_type === 'delivery', payment_methods_enabled: connection.pix ? ['pix', 'credit_card'] : ['credit_card'],
          ...(connection.pix && connection.pix_discount ? { discounts: { pix: connection.pix_discount } } : {}),
        },
      });
      const link = readInfinitePayLink(result, connection.handle);
      const { data: updated, error: updateError } = await admin.from('food_infinitepay_attempts')
        .update({ checkout_url: link.url, provider_slug: link.slug }).eq('reference', reference).select('reference').maybeSingle();
      if (updateError || !updated) throw new Error('attempt_not_saved');
      return reply(200, { status: 'pending', url: link.url });
    } catch {
      // The provider URL is never released to the customer before the binding is saved.
      await admin.from('food_infinitepay_attempts').delete().eq('reference', reference).is('checkout_url', null);
      throw new Error('checkout_not_created');
    }
  } catch {
    return reply(503, { error: 'Não foi possível concluir a consulta. Tente novamente.' });
  }
});

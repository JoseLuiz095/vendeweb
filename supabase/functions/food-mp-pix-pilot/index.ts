import { createClient } from "https://esm.sh/@supabase/supabase-js@2.112.4";
import {
  allowed,
  hash,
  ORIGIN,
  paymentState,
  random,
  REDIRECT,
  STORE,
  vault,
  verifiedSeller,
} from "./pilot.ts";

const env = (k: string) => Deno.env.get(k) || "";
const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (state: string, data = {}, status = 200) =>
  Response.json({ state, ...data }, { headers, status });
async function provider(path: string, token = "", body?: object, key?: string) {
  const r = await fetch(
    path === "/users/me"
      ? "https://api.mercadolibre.com/users/me"
      : "https://api.mercadopago.com" + path,
    {
      redirect: "error",
      signal: AbortSignal.timeout(9000),
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(key ? { "X-Idempotency-Key": key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const data = await r.json();
  if (!r.ok) {
    throw Error(
      data?.cause?.some?.((e: { code: number }) => String(e.code) === "2034")
        ? "participants"
        : "provider",
    );
  }
  return data;
}
Deno.serve(async (req) => {
  try {
    if (req.headers.get("origin") !== ORIGIN) return reply("denied", {}, 403);
    if (req.method === "OPTIONS") return new Response(null, { headers });
    if (
      req.method !== "POST" || Number(req.headers.get("content-length")) > 8192
    ) return reply("invalid", {}, 400);
    const jwt = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!jwt) return reply("denied", {}, 401);
    const input = await req.json();
    if (input.storeId !== STORE) return reply("denied", {}, 403);
    const db = createClient(
      env("SUPABASE_URL"),
      env("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: { user }, error } = await db.auth.getUser(jwt);
    if (error || !user || user.is_anonymous) return reply("denied", {}, 401);
    const { data: aal, error: mfa } = await db.auth.mfa
      .getAuthenticatorAssuranceLevel(jwt);
    if (
      mfa || !aal || (aal.nextLevel === "aal2" && aal.currentLevel !== "aal2")
    ) return reply("denied", {}, 403);
    const { data: member } = await db.from("food_store_users").select(
      "store_id,active,role,must_change_password,food_stores!inner(active,access_status)",
    ).eq("store_id", STORE).eq("user_id", user.id).maybeSingle();
    if (!allowed(input.storeId, member)) return reply("denied", {}, 403);
    const client = env("MP_PILOT_CLIENT_ID"),
      secret = env("MP_PILOT_CLIENT_SECRET"),
      seller = env("MP_PILOT_SELLER_ID"),
      key = env("MP_PILOT_KEY");
    if (
      !/^\d{1,20}$/.test(client) || !secret || !/^\d{1,19}$/.test(seller) ||
      !key
    ) return reply("disabled");
    const tokenVault = await vault(key, "token:" + client + ":" + seller);
    const table = () => db.from("food_mp_pix_pilot");
    const { data: row, error: readError } = await table().select("*").eq(
      "store_id",
      STORE,
    ).maybeSingle();
    if (readError) throw Error("db");
    async function save(values: Record<string, unknown>) {
      const change = row
        ? table().update({ ...values, revision: crypto.randomUUID() }).eq(
          "store_id",
          STORE,
        ).eq("revision", row.revision)
        : table().insert({ ...values, store_id: STORE, actor: user!.id });
      const { data, error } = await change.select().single();
      if (error || !data) throw Error("conflict");
      return data;
    }
    if (
      !row?.token_box || !(Date.parse(row.token_until) > Date.now() + 60000)
    ) {
      if (input.action === "start") {
        const state = "P_" + random(),
          verifier = random(),
          state_hash = await hash(state);
        const box = await vault(
          key,
          "state:" + client + ":" + user.id + ":" + state_hash,
        );
        await save({
          actor: user.id,
          state_hash,
          verifier_box: await box.seal(verifier),
          valid_until: new Date(Date.now() + 600000).toISOString(),
        });
        const params = new URLSearchParams({
          client_id: client,
          platform_id: "mp",
          response_type: "code",
          redirect_uri: REDIRECT,
          state,
          code_challenge: await hash(verifier),
          code_challenge_method: "S256",
        });
        return reply("redirect", {
          url: "https://auth.mercadopago.com/authorization?" + params,
        });
      }
      if (input.action !== "complete") return reply("connect");
      if (
        !row || row.actor !== user.id || !/^P_[\w-]{43}$/.test(input.state) ||
        row.state_hash !== await hash(input.state) ||
        !(Date.parse(row.valid_until) > Date.now()) ||
        typeof input.code !== "string" || !input.code ||
        input.code.length > 2048
      ) return reply("expired");
      const box = await vault(
        key,
        "state:" + client + ":" + user.id + ":" + row.state_hash,
      );
      const verifier = await box.open(row.verifier_box);
      const claim = await save({
        state_hash: null,
        verifier_box: null,
        valid_until: null,
      });
      const auth = await provider("/oauth/token", "", {
        grant_type: "authorization_code",
        client_id: client,
        client_secret: secret,
        redirect_uri: REDIRECT,
        code: input.code,
        code_verifier: verifier,
        test_token: false,
      });
      if (
        (auth.live_mode !== true &&
          !(auth.live_mode == null &&
            auth.access_token?.startsWith("APP_USR-"))) ||
        String(auth.user_id) !== seller ||
        !auth.access_token || !(auth.expires_in > 60) ||
        (row.seller && row.seller !== seller)
      ) return reply("wrongSeller");
      if (
        !verifiedSeller(await provider("/users/me", auth.access_token), seller)
      ) return reply("wrongSeller");
      const { error: write } = await table().update({
        seller,
        token_box: await tokenVault.seal(auth.access_token),
        token_until: new Date(Date.now() + auth.expires_in * 1000)
          .toISOString(),
        revision: crypto.randomUUID(),
      }).eq("store_id", STORE).eq("revision", claim.revision).select("revision")
        .single();
      if (write) throw Error("conflict");
      return reply("connected");
    }
    if (row.seller !== seller) return reply("wrongSeller");
    const token = await tokenVault.open(row.token_box);
    const needsId = !row.payment_id;
    let attempt = row;
    if (!row.reference) {
      const cents = Number(env("MP_PILOT_CENTS"));
      if (!Number.isInteger(cents) || cents < 1 || cents > 1000) {
        return reply("connected");
      }
      if (input.action !== "create" || input.confirmCents !== cents) {
        return reply("ready", { cents });
      }
      if (
        typeof input.email !== "string" || input.email.length > 254 ||
        !/^\S+@[^@\s]+\.\S+$/.test(input.email)
      ) return reply("invalid");
      if (!verifiedSeller(await provider("/users/me", token), seller)) {
        return reply("wrongSeller");
      }
      // Reserve once before any external POST. Even a timeout cannot trigger another POST.
      attempt = await save({
        reference: crypto.randomUUID(),
        cents,
        actor: user.id,
      });
      const payment = await provider("/v1/payments", token, {
        external_reference: attempt.reference,
        transaction_amount: cents / 100,
        payment_method_id: "pix",
        description: "Piloto Pix DuoForma",
        payer: { email: input.email },
      }, attempt.reference);
      paymentState(payment, attempt);
      attempt.payment_id = String(payment.id);
    } else if (!attempt.payment_id) {
      const search = await provider(
        "/v1/payments/search?external_reference=" +
          encodeURIComponent(row.reference),
        token,
      );
      if (search.results?.length !== 1) return reply("review");
      paymentState(search.results[0], attempt);
      attempt.payment_id = String(search.results[0].id);
    }
    const p = await provider(
      "/v1/payments/" + encodeURIComponent(attempt.payment_id),
      token,
    );
    const state = paymentState(p, attempt);
    const patch: Record<string, unknown> = {};
    if (needsId) patch.payment_id = attempt.payment_id;
    if (state === "confirmed" && !attempt.confirmed_at) {
      patch.confirmed_at = new Date().toISOString();
    }
    if (Object.keys(patch).length) {
      const { error } = await table().update({
        ...patch,
        revision: crypto.randomUUID(),
      }).eq("store_id", STORE).eq("revision", attempt.revision).select(
        "revision",
      ).single();
      if (error) throw Error("conflict");
    }
    return reply(state, {
      cents: attempt.cents,
      ...(state === "pending"
        ? {
          pix: p.point_of_interaction?.transaction_data?.qr_code,
          until: p.date_of_expiration,
        }
        : {}),
    });
  } catch (e) {
    return reply(
      e instanceof Error && e.message === "participants"
        ? "participants"
        : "unavailable",
    );
  }
});

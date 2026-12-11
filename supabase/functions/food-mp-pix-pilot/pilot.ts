export const STORE = "3659d8c9-0e68-4c86-9e0d-779c36ff28a9";
export const ORIGIN = "https://www.vendeweb.com.br";
export const REDIRECT = ORIGIN + "/admin/configuracoes";
export function allowed(store: string, member: any) {
  return store === STORE && member?.store_id === STORE &&
    member.active === true &&
    ["owner", "admin"].includes(member.role) &&
    member.must_change_password !== true &&
    member.food_stores?.active === true &&
    member.food_stores.access_status === "online";
}
export function verifiedSeller(user: any, seller: string) {
  return /^[1-9]\d{0,18}$/.test(seller) && String(user?.id) === seller &&
    user.site_id === "MLB" &&
    Array.isArray(user.tags) && !user.tags.includes("test_user");
}
export function paymentState(p: any, row: any) {
  if (
    !row.reference || !row.seller || !Number.isInteger(row.cents) ||
    !/^[1-9]\d{0,18}$/.test(String(p?.id)) ||
    (row.payment_id && String(p.id) !== row.payment_id) ||
    p.live_mode !== true || p.payment_method_id !== "pix" ||
    p.currency_id !== "BRL" ||
    p.external_reference !== row.reference ||
    String(p.collector_id) !== row.seller ||
    p.transaction_amount !== row.cents / 100
  ) throw Error("mismatch");
  if (
    p.status === "approved" && p.status_detail === "accredited" &&
    p.transaction_amount_refunded === 0
  ) return "confirmed";
  if (p.status === "pending" && Date.parse(p.date_of_expiration) > Date.now()) {
    return "pending";
  }
  if (p.status === "in_process") return "processing";
  return "review";
}
const bytes = new TextEncoder();
const encode = (v: Uint8Array) =>
  btoa(String.fromCharCode(...v)).replaceAll("+", "-").replaceAll("/", "_")
    .replaceAll("=", "");
const decode = (v: string) =>
  Uint8Array.from(
    atob(v.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
export const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
export async function hash(v: string) {
  return encode(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.encode(v))),
  );
}
export async function vault(secret: string, context: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    decode(secret),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  const additionalData = bytes.encode(STORE + ":" + context);
  return {
    async seal(value: string) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      return encode(iv) + "." +
        encode(
          new Uint8Array(
            await crypto.subtle.encrypt(
              { name: "AES-GCM", iv, additionalData },
              key,
              bytes.encode(value),
            ),
          ),
        );
    },
    async open(box: string) {
      const [nonce, data] = box.split(".");
      return new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: decode(nonce), additionalData },
          key,
          decode(data),
        ),
      );
    },
  };
}

import { useEffect, useRef, useState } from "react";
import { getSupabaseClient } from "../../lib/supabase";
import type { MercadoPagoCallback } from "../../services/mercadoPagoTestApi";

export const productionPilotStore = "3659d8c9-0e68-4c86-9e0d-779c36ff28a9";
type Result = {
  state: string;
  cents?: number;
  pix?: string;
  until?: string;
  url?: string;
};
const messages: Record<string, string> = {
  loading: "Verificando a conexão…",
  disabled: "Aguardando configuração do servidor.",
  connect: "Autorize a conta que recebe as vendas da DuoForma.",
  connected:
    "Conta conectada. A geração de Pix está bloqueada até a liberação do valor.",
  ready:
    "Use o e-mail do pagador. Confira o valor antes de gerar o único Pix do piloto.",
  pending:
    "Aguardando pagamento. A confirmação é automática com esta tela aberta.",
  processing: "O Mercado Pago está processando o pagamento.",
  confirmed: "Pagamento confirmado pelo Mercado Pago.",
  review:
    "Confira a tentativa no Mercado Pago. A geração de outro Pix está bloqueada.",
  wrongSeller: "Não foi possível validar a conta recebedora da DuoForma.",
  expired: "Autorização vencida ou recusada. Inicie a conexão novamente.",
  participants:
    "O Mercado Pago recusou a combinação de comprador e vendedor. Código 2034.",
  unavailable:
    "Não foi possível verificar o piloto. Consulte o estado antes de tentar novamente.",
  invalid: "Confira o e-mail informado.",
};
export function MercadoPagoPixProduction(
  { callback }: { callback: MercadoPagoCallback | null },
) {
  const [result, setResult] = useState<Result>({ state: "loading" });
  const [email, setEmail] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const initialized = useRef(false);
  async function run(action: string, extra: object = {}) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const { data, error } = await getSupabaseClient().functions.invoke(
        "food-mp-pix-pilot",
        {
          body: { action, storeId: productionPilotStore, ...extra },
          timeout: 35000,
        },
      );
      if (error || !data) throw Error();
      if (action === "start" && data.state === "redirect") {
        const url = new URL(data.url);
        if (
          url.origin !== "https://auth.mercadopago.com" ||
          url.pathname !== "/authorization" ||
          !/^P_[\w-]{43}$/.test(url.searchParams.get("state") || "")
        ) throw Error();
        window.location.assign(url.href);
        return;
      }
      if (data.state === "invalid") {
        setResult((prev) => ({ ...prev, state: "invalid" }));
        return;
      }
      setResult(data);
    } catch {
      setResult({ state: "unavailable" });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    if (callback && "code" in callback) void run("complete", callback);
    else if (callback) setResult({ state: "expired" });
    else void run("status");
  }, [callback]);
  useEffect(() => {
    if (!["pending", "processing"].includes(result.state)) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void run("status");
    }, 10000);
    return () => window.clearInterval(timer);
  }, [result.state]);
  const amount = result.cents
    ? (result.cents / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    })
    : "";
  return (
    <div
      className="admin-info-box"
      style={{ display: "grid", gap: 10, minWidth: 0 }}
    >
      <strong>Mercado Pago · Pix real da DuoForma {amount}</strong>
      <small>
        Piloto administrativo. Não cria venda nem altera o estoque ou a vitrine.
      </small>
      <span role="status">
        {messages[result.state] || messages.unavailable}
      </span>
      {["connect", "expired", "wrongSeller"].includes(result.state) && (
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={() => void run("start")}
        >
          Conectar conta de produção
        </button>
      )}
      {["ready", "invalid"].includes(result.state) && (
        <>
          <label>
            E-mail do pagador<input
              type="text"
              inputMode="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </label>
          <button
            type="button"
            className="secondary-button"
            disabled={busy || !email.trim()}
            onClick={() => {
              if (
                window.confirm(
                  "Gerar um Pix real de " + amount + " para a DuoForma?",
                )
              ) {
                void run("create", {
                  email: email.trim(),
                  confirmCents: result.cents,
                });
              }
            }}
          >
            Gerar Pix real de {amount}
          </button>
        </>
      )}
      {result.state === "pending" && result.pix && (
        <>
          <small>
            Confira o recebedor no banco antes de pagar. Validade até{" "}
            {new Date(result.until || "").toLocaleString("pt-BR")}.
          </small>
          <textarea aria-label="Pix copia e cola" readOnly value={result.pix} />
          <button
            type="button"
            className="secondary-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(result.pix!);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "Pix copiado" : "Copiar Pix"}
          </button>
        </>
      )}
      <button
        type="button"
        className="secondary-button"
        disabled={busy}
        onClick={() => void run("status")}
      >
        Consultar estado
      </button>
    </div>
  );
}

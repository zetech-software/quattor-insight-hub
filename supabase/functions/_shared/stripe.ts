import { encode } from "https://deno.land/std@0.168.0/encoding/hex.ts";
import Stripe from "https://esm.sh/stripe@22.0.2";

const getEnv = (key: string): string => {
  const value = Deno.env.get(key);
  if (!value) throw new Error(`${key} is not configured`);
  return value;
};

export type StripeEnv = 'sandbox' | 'live';

export function getStripeApiKey(env: StripeEnv): string {
  const variable = env === "sandbox" ? "STRIPE_SANDBOX_API_KEY" : "STRIPE_LIVE_API_KEY";
  const key = getEnv(variable).trim();
  const expected = env === "sandbox" ? /^(?:sk|rk)_test_\S+$/ : /^(?:sk|rk)_live_\S+$/;
  if (!expected.test(key)) throw new Error(`${variable} tem formato incompatível com o ambiente`);
  return key;
}

// Integração direta: fala com api.stripe.com usando a chave da conta da Qu4ttuor.
export function createStripeClient(env: StripeEnv): Stripe {
  return new Stripe(getStripeApiKey(env), {
    apiVersion: '2026-03-25.dahlia',
    httpClient: Stripe.createFetchHttpClient(),
  });
}

export async function verifyWebhook(
  req: Request,
  env: StripeEnv,
): Promise<{ id: string; type: string; livemode: boolean; data: { object: any } }> {
  const signature = req.headers.get("stripe-signature");
  const body = await req.text();
  const secret = env === 'sandbox'
    ? getEnv('PAYMENTS_SANDBOX_WEBHOOK_SECRET')
    : getEnv('PAYMENTS_LIVE_WEBHOOK_SECRET');

  if (!signature || !body) {
    throw new Error("Missing signature or body");
  }

  let timestamp: string | undefined;
  const v1Signatures: string[] = [];
  for (const part of signature.split(",")) {
    const [key, value] = part.split("=", 2);
    if (key === "t") timestamp = value;
    if (key === "v1") v1Signatures.push(value);
  }

  if (!timestamp || v1Signatures.length === 0) {
    throw new Error("Invalid signature format");
  }

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (age > 300) {
    throw new Error("Webhook timestamp too old");
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${body}`),
  );
  const expected = new TextDecoder().decode(encode(new Uint8Array(signed)));

  if (!v1Signatures.includes(expected)) {
    throw new Error("Invalid webhook signature");
  }

  return JSON.parse(body);
}

/**
 * Trava de homologação comercial. Enquanto false, a cobrança permanece
 * desligada mesmo que o segredo BILLING_ENABLED esteja ligado.
 * Nenhuma configuração ou segredo é removido.
 */
const BILLING_HOMOLOGATED = true;

/**
 * Chave comercial de liberação. Exige a homologação comercial acima E o
 * segredo BILLING_ENABLED ligado ("true").
 */
export function isBillingEnabled(): boolean {
  if (!BILLING_HOMOLOGATED) return false;
  return (Deno.env.get("BILLING_ENABLED") ?? "").toLowerCase() === "true";
}

const LIVE_RETURN_ORIGIN = "https://quattor-insight-hub.lovable.app";

/** O sandbox nunca devolve o comprador ao site Live. A origem vem do servidor. */
export function checkoutReturnUrl(env: StripeEnv): string {
  if (env === "live") return LIVE_RETURN_ORIGIN + "/assinatura";
  const configured = getEnv("PAYMENTS_SANDBOX_RETURN_ORIGIN").trim();
  const url = new URL(configured);
  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const liveHost = new URL(LIVE_RETURN_ORIGIN).hostname;
  const hostname = url.hostname.replace(/\.$/, "");
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) ||
      hostname === liveHost || url.pathname !== "/" ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Origem de retorno do sandbox deve ser isolada, sem caminho ou parâmetros");
  }
  return url.origin + "/assinatura";
}

/** Bloqueia novos checkouts Live durante homologação sem alterar eventos de contratos existentes. */
export function isCheckoutEnabled(env: StripeEnv): boolean {
  if (!isBillingEnabled()) return false;
  if (env === "live" && (Deno.env.get("BILLING_LIVE_CHECKOUT_ENABLED") ?? "").trim().toLowerCase() !== "true") {
    return false;
  }
  // Formato válido não comprova autenticação na Stripe; esse teste é separado.
  try {
    getStripeApiKey(env);
    checkoutReturnUrl(env);
    return true;
  } catch {
    return false;
  }
}

/** Ambiente do catálogo ('test' | 'production') a partir do ambiente do Stripe. */
export function catalogEnvironment(env: StripeEnv): "test" | "production" {
  return env === "live" ? "production" : "test";
}

import { supabase } from "@/integrations/supabase/client";

/**
 * Catálogo comercial: o preço NUNCA vem do código, sempre da leitura pública
 * do catálogo. Enquanto os planos não forem aprovados, a lista vem vazia.
 */
export interface PublicPlan {
  code: string;
  name: string;
  description: string | null;
  features: string[];
  billing_period: "mensal" | "anual";
  payment_mode?: "payment" | "subscription";
  amount_cents: number | null;
  currency: string;
  is_recommended: boolean;
  sort_order: number;
}

export interface PublicPlansResult {
  plans: PublicPlan[];
  billingReady: boolean;
  environment: "test" | "production";
  unavailable?: true;
}

export const catalogEnvironment = (): "test" | "production" =>
  import.meta.env.PROD ? "production" : "test";

export async function fetchPublicPlans(): Promise<PublicPlansResult> {
  const environment = catalogEnvironment();
  const unavailable = { plans: [], billingReady: false, environment, unavailable: true } as const;
  try {
    const { data, error } = await supabase.functions.invoke<PublicPlansResult>(`public-plans?env=${environment}`, {
      method: "GET",
    });
    if (error || !Array.isArray(data?.plans) || data.environment !== environment) {
      return { ...unavailable, plans: [] };
    }
    return { plans: data.plans, billingReady: data.billingReady === true, environment };
  } catch {
    return { ...unavailable, plans: [] };
  }
}

type CheckoutFailure = "login_required" | "client_required" | "contract_exists" | "billing_disabled" | "unavailable";
type CheckoutResult = { ok: true; url: string } | { ok: false; reason: CheckoutFailure };

/** Abre o Checkout hospedado pela Stripe e devolve o endereço da sessão. */
export async function startCheckout(
  planCode: string,
  environment: "test" | "production",
): Promise<CheckoutResult> {
  try {
    const { data, error } = await supabase.functions.invoke<{ url?: string }>("create-checkout", {
      body: { planCode, environment: environment === "production" ? "live" : "sandbox" },
    });
    if (!error && data?.url) return { ok: true, url: data.url };
    const response = error?.context;
    if (response instanceof Response) {
      const body = await response.json();
      if (response.status === 401 && body?.code === "RECURRING_LOGIN_REQUIRED") {
        return { ok: false, reason: "login_required" };
      }
      if (response.status === 403 && body?.code === "RECURRING_CLIENT_REQUIRED") {
        return { ok: false, reason: "client_required" };
      }
      if (response.status === 409 && body?.code === "RECURRING_CONTRACT_EXISTS_OR_PENDING") {
        return { ok: false, reason: "contract_exists" };
      }
      if (response.status === 503 && body?.reason === "billing_disabled") {
        return { ok: false, reason: "billing_disabled" };
      }
    }
  } catch {
    // Erros de rede e respostas não reconhecidas usam a mesma mensagem segura.
  }
  return { ok: false, reason: "unavailable" };
}

export function formatPlanPrice(plan: PublicPlan): string | null {
  if (plan.amount_cents === null || plan.amount_cents === undefined) return null;
  const value = plan.amount_cents / 100;
  try {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: (plan.currency || "brl").toUpperCase(),
    }).format(value);
  } catch {
    return value.toFixed(2);
  }
}

/** O catálogo dita o modo real; versões antigas sem payment_mode são tratadas como recorrentes. */
export function isSinglePurchase(plan: Pick<PublicPlan, "payment_mode">): boolean {
  return plan.payment_mode === "payment";
}

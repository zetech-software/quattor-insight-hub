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
}

export const catalogEnvironment = (): "test" | "production" =>
  import.meta.env.PROD ? "production" : "test";

export async function fetchPublicPlans(): Promise<PublicPlansResult> {
  const { data, error } = await supabase.functions.invoke<PublicPlansResult>(`public-plans?env=${catalogEnvironment()}`, {
    method: "GET",
  });

  if (error || !data) {
    return { plans: [], billingReady: false, environment: catalogEnvironment() };
  }
  return {
    plans: data.plans ?? [],
    billingReady: Boolean(data.billingReady),
    environment: data.environment ?? catalogEnvironment(),
  };
}

/** Abre o Checkout hospedado pela Stripe e devolve o endereço da sessão. */
export async function startCheckout(
  planCode: string,
  environment: "test" | "production",
): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke<{ url?: string }>("create-checkout", {
    body: { planCode, environment: environment === "production" ? "live" : "sandbox" },
  });
  if (error || !data?.url) return null;
  return data.url;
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

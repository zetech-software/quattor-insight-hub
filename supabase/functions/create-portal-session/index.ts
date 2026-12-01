import { adminClient } from "../_shared/provisionClient.ts";
import { billingEnvironment, canProcessBilling, createStripeClient, isLocalSandbox } from "../_shared/stripe.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: corsHeaders });

/**
 * Portal do cliente (Stripe Customer Portal): cancelar, trocar cartão e ver faturas.
 * Exige sessão válida e um cliente Stripe vinculado a algum contrato da conta.
 * A configuração do portal (o que o cliente pode fazer) fica no Dashboard da Stripe.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const environment = billingEnvironment();
    if (!canProcessBilling(environment)) return json({ error: "Cobrança ainda não homologada." }, 503);

    const body = await req.json().catch(() => ({}));
    const returnUrl = typeof body.returnUrl === "string" ? body.returnUrl : "";
    let origin: URL;
    try { origin = new URL(returnUrl); } catch { return json({ error: "Endereço de retorno inválido." }, 400); }
    const localHttp = isLocalSandbox() && origin.protocol === "http:"
      && (origin.hostname === "localhost" || origin.hostname === "127.0.0.1");
    if (origin.protocol !== "https:" && !localHttp) return json({ error: "Endereço de retorno inválido." }, 400);
    const allowed = (Deno.env.get("PAYMENTS_RETURN_ORIGINS") ?? "").split(",").map((o) => o.trim()).filter(Boolean);
    if (!allowed.length && environment === "live") allowed.push("https://quattor-insight-hub.lovable.app");
    if (!allowed.includes(origin.origin)) return json({ error: "Endereço de retorno inválido." }, 400);

    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return json({ error: "Entre na sua conta para continuar." }, 401);
    const supabase = adminClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Sessão inválida." }, 401);

    const { data: contracts, error } = await supabase.from("stripe_contracts")
      .select("customer_id, mode").eq("environment", environment === "live" ? "production" : "test")
      .eq("user_id", user.id).eq("mode", "subscription").not("customer_id", "is", null).limit(1);
    if (error) throw error;
    const customerId = contracts?.[0]?.customer_id;
    if (!customerId) return json({ error: "Não há assinatura gerenciada pela Stripe nesta conta." }, 404);

    const stripe = createStripeClient(environment);
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin.origin}${origin.pathname}`,
    });
    if (!session.url || new URL(session.url).origin !== "https://billing.stripe.com") {
      throw new Error("Unexpected portal origin");
    }
    return json({ portalUrl: session.url });
  } catch (error) {
    console.error("create-portal-session failed", (error as { code?: string }).code ?? "unexpected");
    return json({ error: "Não foi possível abrir o gerenciamento da assinatura." }, 500);
  }
});

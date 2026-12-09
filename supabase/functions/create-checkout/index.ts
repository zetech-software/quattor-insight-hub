import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import {
  type StripeEnv,
  catalogEnvironment,
  createStripeClient,
  isCheckoutEnabled,
} from "../_shared/stripe.ts";

// Endereço fixo de retorno: nunca vem do navegador.
const RETURN_URL = "https://quattor-insight-hub.lovable.app/assinatura";

/**
 * Checkout preparado, comercialmente desligado.
 * O navegador envia apenas o código interno do plano; preço, produto e ambiente
 * vêm sempre do catálogo no servidor. A chave do provedor nunca sai daqui.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const body = await req.json().catch(() => ({}));
    const planCode = typeof body.planCode === "string" ? body.planCode : "";
    if (body.environment !== undefined && body.environment !== "live" && body.environment !== "sandbox") {
      return json({ error: "Ambiente de checkout inválido." }, 400);
    }
    const environment: StripeEnv = body.environment === "live" ? "live" : "sandbox";

    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(planCode)) {
      return json({ error: "Plano inválido." }, 400);
    }

    const backendUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!backendUrl || !serviceKey) return json({ error: "Não foi possível validar o plano." }, 500);
    const supabase = createClient(backendUrl, serviceKey);

    const { data: plan, error } = await supabase
      .from("subscription_plans")
      .select("code, name, stripe_price_id, environment, is_active, payment_mode")
      .eq("code", planCode)
      .eq("environment", catalogEnvironment(environment))
      .maybeSingle();

    if (error) {
      console.error("plan lookup failed:", error.code ?? "", error.message ?? "");
      return json({ error: "Não foi possível validar o plano." }, 500);
    }
    if (!plan || !plan.is_active) {
      return json({ error: "Plano indisponível." }, 404);
    }
    if (plan.environment !== catalogEnvironment(environment)) {
      return json({ error: "Plano indisponível neste ambiente." }, 409);
    }

    if (!isCheckoutEnabled(environment)) {
      return json(
        {
          error: "Cobrança ainda não homologada.",
          reason: "billing_disabled",
        },
        503,
      );
    }

    if (plan.payment_mode !== "payment" && plan.payment_mode !== "subscription") {
      return json({ error: "Modo de cobrança não configurado para o plano." }, 409);
    }

    if (!plan.stripe_price_id) {
      return json({ error: "Plano sem preço configurado." }, 409);
    }

    const stripe = createStripeClient(environment);
    const session = await stripe.checkout.sessions.create({
      line_items: [{ price: plan.stripe_price_id, quantity: 1 }],
      mode: plan.payment_mode === "payment" ? "payment" : "subscription",
      success_url: `${RETURN_URL}?checkout=sucesso`,
      cancel_url: `${RETURN_URL}?checkout=cancelado`,
      ...(plan.payment_mode === "payment"
        ? {}
        : { subscription_data: { metadata: { planCode: plan.code } } }),
      metadata: { planCode: plan.code },
    });

    if (!session?.url) {
      console.error("create-checkout error: session without url");
      return json({ error: "Não foi possível iniciar o pagamento." }, 500);
    }

    return json({ url: session.url });
  } catch (e) {
    console.error("create-checkout error:", (e as Error).message);
    return json({ error: "Não foi possível iniciar o pagamento." }, 500);
  }
});

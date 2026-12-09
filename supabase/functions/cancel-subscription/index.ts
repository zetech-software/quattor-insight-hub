import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createStripeClient } from "../_shared/stripe.ts";

/**
 * Cancelamento pelo próprio cliente: interrompe a renovação automática na
 * Stripe e mantém o acesso até o fim do período já pago. Nada é estornado e a
 * assinatura só é encerrada quando a Stripe avisa o fim do período.
 * O cliente seleciona um UUID do app, limitado à conta autenticada.
 * O identificador Stripe e o ambiente são sempre lidos do registro autorizado.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Não autorizado." }, 401);

    const backendUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const publicKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
    if (!backendUrl || !serviceKey || !publicKey) {
      return json({ error: "Não foi possível cancelar a renovação." }, 500);
    }

    const callerClient = createClient(backendUrl, publicKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) return json({ error: "Não autorizado." }, 401);

    const body = await req.json().catch(() => ({}));
    const subscriptionId = typeof body.subscriptionId === "string" ? body.subscriptionId : "";
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(subscriptionId)) {
      return json({ error: "Selecione a assinatura que deseja cancelar." }, 400);
    }

    const admin = createClient(backendUrl, serviceKey);
    const { data: subscription, error } = await admin
      .from("subscriptions")
      .select("id, status, environment, stripe_subscription_id, stripe_recovery_pending, cancel_at_period_end, current_period_end")
      .eq("user_id", caller.id)
      .eq("id", subscriptionId)
      .maybeSingle();
    if (error) {
      console.error("cancel-subscription lookup failed:", error.code ?? "", error.message ?? "");
      return json({ error: "Não foi possível cancelar a renovação." }, 500);
    }

    const environment = subscription?.environment;
    if (
      !subscription?.stripe_subscription_id ||
      (subscription.status !== "active" && subscription.status !== "trial" && subscription.stripe_recovery_pending !== true) ||
      (environment !== "test" && environment !== "production")
    ) {
      return json({ error: "Não há assinatura com renovação automática para cancelar." }, 409);
    }

    if (subscription.cancel_at_period_end) {
      return json({ cancelAtPeriodEnd: true, accessUntil: subscription.current_period_end ?? null });
    }

    const stripe = createStripeClient(environment === "production" ? "live" : "sandbox");
    const updated: any = await stripe.subscriptions.update(subscription.stripe_subscription_id, {
      cancel_at_period_end: true,
    });

    const periodEnd = updated?.items?.data?.[0]?.current_period_end ?? updated?.current_period_end;
    const accessUntil = typeof periodEnd === "number"
      ? new Date(periodEnd * 1000).toISOString()
      : subscription.current_period_end ?? null;

    // Só a renovação é desligada: a situação continua ativa até o fim do período pago.
    const { error: updateError } = await admin
      .from("subscriptions")
      .update({ cancel_at_period_end: true, current_period_end: accessUntil })
      .eq("id", subscription.id)
      .eq("user_id", caller.id)
      .eq("environment", environment)
      .eq("stripe_subscription_id", subscription.stripe_subscription_id);
    if (updateError) {
      console.error("cancel-subscription update failed:", updateError.code ?? "", updateError.message ?? "");
    }

    return json({ cancelAtPeriodEnd: true, accessUntil });
  } catch (e) {
    console.error("cancel-subscription error:", (e as Error).message);
    return json({ error: "Não foi possível cancelar a renovação." }, 500);
  }
});

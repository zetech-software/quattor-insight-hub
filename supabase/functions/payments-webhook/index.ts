import {
  canProcessBilling, catalogEnvironment, createStripeClient,
  verifyWebhook,
} from "../_shared/stripe.ts";
import { adminClient, assertNotInternalAccount } from "../_shared/provisionClient.ts";
import { contractTarget, reconcileContract, type CatalogEnv, type Database, type Stripe } from "../_shared/stripeContracts.ts";

/**
 * Estorno (lógica do PR #3 adaptada ao modelo de contratos do PR #4):
 * - compra avulsa (minicurso) totalmente estornada revoga o direito do módulo;
 * - estorno parcial não altera o acesso;
 * - estorno de assinatura só é registrado: a regra comercial de revogação está
 *   pendente de decisão, então o contrato não é alterado.
 */
async function applyRefund(
  db: Database, stripe: Stripe, environment: CatalogEnv, charge: Stripe.Charge,
): Promise<string> {
  if (charge.livemode !== (environment === "production")) throw new Error("Refund mode mismatch");
  if (charge.amount_refunded < charge.amount) return "partial_refund";
  const paymentIntentId = typeof charge.payment_intent === "string"
    ? charge.payment_intent : charge.payment_intent?.id;
  if (!paymentIntentId) return "subscription_refund_rule_pending";
  const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 10 });
  for (const session of sessions.data) {
    if (session.mode !== "payment" || session.metadata?.integration !== "quattor") continue;
    const { error } = await db.from("stripe_contracts").update({ status: "refunded", updated_at: new Date().toISOString() })
      .eq("environment", environment).eq("object_id", session.id).eq("mode", "payment")
      .in("status", ["paid"]);
    if (error) throw error;
    return "payment_refunded";
  }
  return "no_payment_contract";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const env = new URL(req.url).searchParams.get("env");
  if (env !== "sandbox" && env !== "live") return new Response("Invalid environment", { status: 400 });

  let event: Stripe.Event;
  try {
    event = await verifyWebhook(req, env);
  } catch {
    return new Response("Invalid Stripe signature", { status: 400 });
  }
  if (event.livemode !== (env === "live")) return new Response("Stripe mode mismatch", { status: 400 });

  const target = contractTarget(event);
  if (!target) return Response.json({ received: true });
  if (!canProcessBilling(env)) return new Response("Billing disabled", { status: 503 });

  const db = adminClient();
  const environment = catalogEnvironment(env);
  const identity = { p_environment: environment, p_object_id: target.id, p_event_id: event.id };
  try {
    const { data: token, error } = await db.rpc("claim_stripe_event", {
      ...identity, p_event_type: event.type,
    });
    if (error || !token) throw error ?? new Error("Missing lease token");
    if (token === "duplicate") return Response.json({ received: true, duplicate: true });
    if (token === "busy") return new Response("Retry Stripe event", { status: 503 });

    let contract;
    let refused = false;
    let note: string | null = null;
    try {
      if (event.type === "charge.refunded") {
        note = await applyRefund(db, createStripeClient(env), environment, event.data.object as Stripe.Charge);
      } else {
        contract = await reconcileContract(db, createStripeClient(env), environment, target);
      }
    } catch (error) {
      refused = (error as { code?: string }).code === "INTERNAL_ACCOUNT";
      if (!refused) {
        const { error: finishError } = await db.rpc("finish_stripe_event", {
          ...identity, p_token: token, p_status: "falha", p_error: "stripe_reconciliation_failed",
        });
        if (finishError) throw finishError;
        throw error;
      }
    }
    if (note) console.log("refund handling:", event.id, note);
    const { error: finishError } = await db.rpc("finish_stripe_event", {
      ...identity, p_token: token, p_status: refused ? "recusado" : "processado",
      p_error: refused ? "internal_account" : note, p_contract: contract ?? null,
    });
    if (finishError) throw finishError;
    return Response.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook failed", event.id, event.type, (error as { code?: string }).code ?? "unexpected");
    return new Response("Webhook processing error", { status: 500 });
  }
});

import { createClient } from "npm:@supabase/supabase-js@2";
import { type StripeEnv, catalogEnvironment, createStripeClient, isBillingEnabled, verifyWebhook } from "../_shared/stripe.ts";
import { provisionClient } from "../_shared/provisionClient.ts";

let _supabase: ReturnType<typeof createClient> | null = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
  }
  return _supabase;
}

const toIso = (seconds: unknown) =>
  typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : null;

const statusMap: Record<string, "active" | "trial" | "expired" | "cancelled"> = {
  trialing: "trial",
  active: "active",
  past_due: "expired",
  canceled: "cancelled",
  unpaid: "expired",
  incomplete: "expired",
  incomplete_expired: "expired",
  paused: "expired",
};

/**
 * Situação da assinatura conforme a Stripe. A renovação automática chega aqui a
 * cada período: o período pago avança e a assinatura segue ativa. Com o
 * cancelamento agendado, a assinatura continua ativa até o fim do período pago.
 */
function subscriptionFields(subscription: any) {
  const item = subscription.items?.data?.[0];
  const periodStart = item?.current_period_start ?? subscription.current_period_start;
  const periodEnd = item?.current_period_end ?? subscription.current_period_end;
  return {
    status: statusMap[subscription.status] ?? "expired",
    // Inadimplência suspende acesso, sem vender outro contrato recuperável.
    stripe_recovery_pending: !["active", "trialing", "canceled", "incomplete_expired"].includes(subscription.status),
    billing_period: item?.price?.recurring?.interval === "year" ? "anual" : "mensal",
    stripe_customer_id: typeof subscription.customer === "string" ? subscription.customer : null,
    stripe_product_id: typeof item?.price?.product === "string" ? item.price.product : null,
    stripe_price_id: item?.price?.lookup_key ?? item?.price?.id ?? null,
    current_period_start: toIso(periodStart),
    current_period_end: toIso(periodEnd),
    cancel_at_period_end: subscription.cancel_at_period_end === true || typeof subscription.cancel_at === "number",
    cancelled_at: subscription.canceled_at ? toIso(subscription.canceled_at) : null,
  };
}

async function updateSubscriptionFromStripe(subscription: any, env: "test" | "production") {
  const { error } = await getSupabase()
    .from("subscriptions")
    .update(subscriptionFields(subscription))
    .eq("environment", env)
    .eq("stripe_subscription_id", subscription.id)
    // Cancelamento definitivo é terminal para o mesmo contrato na Stripe.
    .neq("status", "cancelled");
  if (error) throw new Error(`subscription sync failed: ${error.message}`);
}

type StripeReference = string | { id?: unknown } | null | undefined;

function subscriptionReference(value: StripeReference): string | null {
  const id = typeof value === "string" ? value : value?.id;
  return typeof id === "string" && id.startsWith("sub_") ? id : null;
}

function invoiceSubscriptionId(invoice: {
  parent?: { type?: string; subscription_details?: { subscription?: StripeReference } | null } | null;
  subscription?: StripeReference;
}): string | null {
  // Formato atual do Invoice e compatibilidade com eventos históricos.
  if (invoice.parent) {
    return invoice.parent.type === "subscription_details"
      ? subscriptionReference(invoice.parent.subscription_details?.subscription)
      : null;
  }
  return subscriptionReference(invoice.subscription);
}

async function retrieveScopedSubscription(env: StripeEnv, subscriptionId: string) {
  // Os eventos podem chegar fora de ordem. Não restaurar acesso a partir de
  // um payload antigo, nem bloquear por uma fatura já recuperada.
  const current = await createStripeClient(env).subscriptions.retrieve(subscriptionId);
  if (current.id !== subscriptionId || current.livemode !== (env === "live")) {
    throw new Error("Assinatura Stripe retornada não corresponde ao ambiente ou contrato");
  }
  return current;
}

async function releaseCheckoutHold(session: any, env: "test" | "production") {
  const holdId = session.metadata?.checkoutHoldId;
  const userId = session.metadata?.accountUserId;
  if (typeof holdId !== "string" || typeof userId !== "string") return;
  const { error } = await getSupabase()
    .from("recurring_checkout_holds")
    .delete()
    .eq("id", holdId)
    .eq("user_id", userId)
    .eq("environment", env);
  if (error) throw new Error(`checkout hold release failed: ${error.message}`);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const rawEnv = new URL(req.url).searchParams.get("env");
  if (rawEnv !== "sandbox" && rawEnv !== "live") {
    console.error("webhook com env inválido:", rawEnv);
    return new Response(JSON.stringify({ received: true, ignored: "invalid env" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
  const env: StripeEnv = rawEnv;
  const catalogEnv = catalogEnvironment(env);

  try {
    const event = await verifyWebhook(req, env);

    // Teste e produção nunca se misturam.
    const eventIsLive = event.livemode === true;
    if (eventIsLive !== (env === "live")) {
      console.error("webhook de ambiente divergente:", event.id, event.livemode);
      return new Response(JSON.stringify({ received: true, ignored: "env mismatch" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Idempotência com rastreabilidade: cada evento é registrado uma vez.
    // Um evento que falhou NÃO fica bloqueado: ele volta para 'pendente'
    // e é processado de novo quando o aviso é reenviado.
    const now = () => new Date().toISOString();
    const { error: insertError } = await getSupabase().from("payment_events").insert({
      event_id: event.id,
      event_type: event.type,
      environment: catalogEnv,
      payload: event as unknown as Record<string, unknown>,
      status: "pendente",
      received_at: now(),
      attempts: 0,
    });

    const isDuplicate = !!insertError &&
      (insertError.code === "23505" || (insertError.message ?? "").includes("duplicate key"));

    if (insertError && !isDuplicate) {
      console.error("payment_events insert failed:", insertError.code, insertError.message);
      return new Response("Webhook event was not recorded", { status: 500 });
    }

    if (isDuplicate) {
      const { data: existingEvent } = await getSupabase()
        .from("payment_events")
        .select("status, attempts")
        .eq("event_id", event.id)
        .maybeSingle();

      const status = (existingEvent as { status?: string } | null)?.status;
      if (status !== "falha") {
        // Já processado, recusado ou em andamento: nada a repetir.
        return new Response(JSON.stringify({ received: true, duplicate: true, status: status ?? null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      // Reprocessamento seguro de um evento que falhou.
      await getSupabase()
        .from("payment_events")
        .update({ status: "pendente", error: null })
        .eq("event_id", event.id);
    }

    const finish = async (patch: Record<string, unknown>) => {
      await getSupabase().from("payment_events").update(patch).eq("event_id", event.id);
    };

    // Enquanto a homologação comercial não terminar, o evento é apenas registrado.
    if (!isBillingEnabled()) {
      await finish({ status: "ignorado", processed_at: now(), error: null });
      console.log("evento registrado sem efeito (cobrança desligada):", event.type);
      return new Response(JSON.stringify({ received: true, billing: "disabled" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    try {
      switch (event.type) {
        case "checkout.session.completed":
        case "checkout.session.async_payment_succeeded": {
          const session: any = event.data.object;
          const providerSubscriptionId = typeof session.subscription === "string"
            ? session.subscription
            : typeof session.subscription?.id === "string" ? session.subscription.id : null;
          const recurring = session.mode === "subscription" || providerSubscriptionId !== null;
          const authorizedPayment = session.payment_status === "paid" ||
            (recurring && session.payment_status === "no_payment_required");
          if (!authorizedPayment) break;

          const email = session.customer_details?.email ?? session.customer_email ?? "";
          const accountUserId = recurring && typeof session.metadata?.accountUserId === "string"
            ? session.metadata.accountUserId
            : null;
          if (!email && !accountUserId) {
            throw new Error("Pagamento sem cliente identificável");
          }
          const base = {
            email,
            accountUserId,
            fullName: session.customer_details?.name ?? null,
            planCode: session.metadata?.planCode ?? null,
            environment: catalogEnv,
            stripeCustomerId: typeof session.customer === "string" ? session.customer : null,
            status: "active" as const,
          };
          if (recurring) {
            if (!providerSubscriptionId) throw new Error("Checkout recorrente sem identificador Stripe.");
            // Confirma estado atual na Stripe antes de gravar ou liberar o
            // bloqueio. Sem esta confirmação o evento segue para reprocessamento.
            const details = subscriptionFields(
              await createStripeClient(env).subscriptions.retrieve(providerSubscriptionId),
            );
            await provisionClient({
              ...base,
              stripeSubscriptionId: providerSubscriptionId,
              status: details.status,
              billingPeriod: details.billing_period,
              stripeRecoveryPending: details.stripe_recovery_pending,
              stripeProductId: details.stripe_product_id,
              stripePriceId: details.stripe_price_id,
              currentPeriodStart: details.current_period_start,
              currentPeriodEnd: details.current_period_end,
              cancelAtPeriodEnd: details.cancel_at_period_end,
              cancelledAt: details.cancelled_at,
            });
            await releaseCheckoutHold(session, catalogEnv);
          } else {
            // Pagamento único mantém registro próprio e não altera recorrência.
            if (typeof session.id !== "string" || !session.id) {
              throw new Error("Pagamento único sem identificador de sessão");
            }
            const startsAt = new Date();
            await provisionClient({
              ...base,
              oneTimeAccess: {
                checkoutSessionId: session.id,
                paymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : null,
                startsAt: startsAt.toISOString(),
                expiresAt: new Date(startsAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
              },
            });
          }
          break;
        }
        case "checkout.session.expired":
          await releaseCheckoutHold(event.data.object, catalogEnv);
          break;
        case "customer.subscription.created":
        case "customer.subscription.updated": {
          const id = subscriptionReference(event.data.object);
          if (!id) throw new Error("Evento de assinatura sem identificador Stripe");
          await updateSubscriptionFromStripe(await retrieveScopedSubscription(env, id), catalogEnv);
          break;
        }
        case "customer.subscription.deleted":
          await updateSubscriptionFromStripe({ ...event.data.object, status: "canceled" }, catalogEnv);
          break;
        case "invoice.paid":
        case "invoice.payment_failed": {
          const id = invoiceSubscriptionId(event.data.object);
          if (id) await updateSubscriptionFromStripe(await retrieveScopedSubscription(env, id), catalogEnv);
          break;
        }
        case "checkout.session.async_payment_failed":
          console.log("checkout não pago:", event.type);
          break;
        default:
          console.log("evento não tratado:", event.type);
      }
    } catch (handlerError) {
      const err = handlerError as Error & { code?: string };
      // Conta interna: recusa definitiva e registrada; reenviar não resolve.
      if (err.code === "INTERNAL_ACCOUNT") {
        await finish({ status: "recusado", processed_at: now(), error: err.message });
        console.error("provisionamento recusado (conta interna):", event.id, err.message);
        return new Response(JSON.stringify({ received: true, refused: "internal_account" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      // Falha temporária: fica marcada como falha, com o erro, para investigação
      // e reprocessamento quando o aviso for reenviado.
      await finish({ status: "falha", error: err.message, attempts: 1 });
      console.error("falha ao processar evento:", event.id, err.message);
      return new Response("Webhook processing error", { status: 500 });
    }

    await finish({ status: "processado", processed_at: now(), error: null });

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  } catch (e) {
    console.error("webhook error:", (e as Error).message);
    return new Response("Webhook error", { status: 400 });
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";

const source = stripTypeScriptTypes(readFileSync(new URL(
  "../supabase/functions/payments-webhook/index.ts", import.meta.url,
), "utf8")).replace(/^import .*;$/gm, "");

function load({ status = "active", cancel = false, stripeError = false, dbError = false, billing = true } = {}) {
  let serve;
  let pendingEvent;
  const writes = [];
  const reads = [];
  const eventStates = new Map();
  const db = {
    from(table) {
      if (table === "payment_events") return {
        insert({ event_id }) {
          if (eventStates.has(event_id)) return { error: { code: "23505" } };
          eventStates.set(event_id, { status: "pendente", attempts: 0 });
          return { error: null };
        },
        select: () => ({ eq: (_col, id) => ({ maybeSingle: () => ({ data: eventStates.get(id) }) }) }),
        update: (fields) => ({ eq: (_col, id) => { eventStates.set(id, fields); return { error: null }; } }),
      };
      assert.equal(table, "subscriptions");
      return { update(fields) {
        const filters = {};
        return { eq(column, value) {
          filters[column] = value;
          return { eq(envColumn, envValue) {
            filters[envColumn] = envValue;
            return { neq(column, value) {
              assert.equal(column, "status");
              assert.equal(value, "cancelled");
              writes.push({ fields, filters });
              return { error: dbError ? { message: "banco simulado indisponível" } : null };
            } };
          } };
        } };
      } };
    },
  };
  let currentStatus = status;
  let currentStripeError = stripeError;
  vm.runInNewContext(source, {
    Request, Response, URL, Date, console: { log() {}, error() {} },
    Deno: { serve: (handler) => { serve = handler; }, env: { get: () => "fixture" } },
    createClient: () => db,
    verifyWebhook: () => pendingEvent, // assinatura do provedor não é exercitada por este teste local
    isBillingEnabled: () => billing,
    catalogEnvironment: (env) => env === "live" ? "production" : "test",
    createStripeClient: (env) => ({ subscriptions: { retrieve: (id) => {
      reads.push({ env, id });
      if (currentStripeError) throw new Error("Stripe simulada indisponível");
      return { id, livemode: env === "live", status: currentStatus, cancel_at_period_end: cancel,
        items: { data: [{ current_period_end: 2000000000 }] } };
    } } }),
    provisionClient: () => { throw new Error("Renovação não deve criar conta"); },
  });
  return {
    writes, reads, eventStates,
    change: (nextStatus) => { currentStatus = nextStatus; },
    connect: () => { currentStripeError = false; },
    end: async (type, object, opts = {}) => {
      const { env = "sandbox", eventId = "evt_demo", livemode = env === "live" } = opts;
      pendingEvent = { id: eventId, type, livemode, data: { object } };
      return serve(new Request(`https://example.test/payments-webhook?env=${env}`, { method: "POST" }));
    },
  };
}

const subscriptionId = "sub_renovacao";
const invoice = { parent: { type: "subscription_details", subscription_details: { subscription: subscriptionId } } };

test("renovação recusada bloqueia o status pago somente no contrato do sandbox", async () => {
  const h = load({ status: "past_due" });
  assert.equal((await h.end("invoice.payment_failed", invoice)).status, 200);
  assert.equal(h.writes[0].fields.status, "expired");
  assert.equal(h.writes[0].fields.stripe_recovery_pending, true);
  assert.deepEqual(h.writes[0].filters, { stripe_subscription_id: subscriptionId, environment: "test" });
  assert.equal(h.eventStates.get("evt_demo").status, "processado");
});

test("fatura paga recupera o acesso quando a Stripe volta a marcar a assinatura como ativa", async () => {
  const h = load({ status: "past_due" });
  await h.end("invoice.payment_failed", invoice);
  h.change("active");
  assert.equal((await h.end("invoice.paid", invoice, { eventId: "evt_pago" })).status, 200);
  assert.deepEqual(h.writes.map(({ fields }) => fields.status), ["expired", "active"]);
  assert.equal(h.writes[1].fields.stripe_recovery_pending, false);
});

test("falha antiga entregue após pagamento não volta a bloquear", async () => {
  const h = load({ status: "active" });
  assert.equal((await h.end("invoice.payment_failed", { subscription: subscriptionId })).status, 200);
  assert.equal(h.writes[0].fields.status, "active");
});

test("atualização antiga da assinatura não reabre uma renovação ainda recusada", async () => {
  const h = load({ status: "past_due" });
  await h.end("customer.subscription.updated", { id: subscriptionId, status: "active" });
  assert.equal(h.writes[0].fields.status, "expired");
  assert.equal(h.writes[0].fields.stripe_recovery_pending, true);
});

test("cancelamento voluntário conserva período e só finaliza ao terminar a assinatura", async () => {
  const h = load({ cancel: true });
  await h.end("customer.subscription.updated", { id: subscriptionId });
  assert.equal(h.writes[0].fields.status, "active");
  assert.equal(h.writes[0].fields.cancel_at_period_end, true);
  assert.equal(h.writes[0].fields.current_period_end, new Date(2e12).toISOString());
  await h.end("customer.subscription.deleted", { id: subscriptionId }, { eventId: "evt_fim" });
  assert.equal(h.writes[1].fields.status, "cancelled");
  assert.equal(h.writes[1].fields.stripe_recovery_pending, false);
  assert.equal(h.writes[1].filters.environment, "test");
});

test("fatura avulsa e compra avulsa recusada não mudam assinaturas", async () => {
  const h = load({ status: "past_due" });
  await h.end("invoice.payment_failed", { parent: { type: "quote_details" } });
  await h.end("checkout.session.async_payment_failed", {}, { eventId: "evt_avulso" });
  assert.equal(h.reads.length, 0);
  assert.equal(h.writes.length, 0);
});

test("evento de ambiente divergente não cruza dados", async () => {
  const h = load({ status: "past_due" });
  await h.end("invoice.payment_failed", invoice, { livemode: true });
  assert.equal(h.writes.length, 0);
  await h.end("invoice.payment_failed", invoice, { env: "live" });
  assert.deepEqual(h.reads, [{ id: subscriptionId, env: "live" }]);
  assert.equal(h.writes[0].filters.environment, "production");
});

test("falha temporária pode ser reenviada; reenvio já processado não duplica a alteração", async () => {
  const h = load({ status: "past_due", stripeError: true });
  assert.equal((await h.end("invoice.payment_failed", invoice)).status, 500);
  assert.equal(h.eventStates.get("evt_demo").status, "falha");
  h.connect();
  assert.equal((await h.end("invoice.payment_failed", invoice)).status, 200);
  assert.equal((await h.end("invoice.payment_failed", invoice)).status, 200);
  assert.equal(h.writes.length, 1);
});

test("erro do banco não é marcado como cancelamento processado", async () => {
  const h = load({ dbError: true });
  assert.equal((await h.end("customer.subscription.deleted", { id: subscriptionId })).status, 500);
  assert.equal(h.eventStates.get("evt_demo").status, "falha");
});

test("a trava de cobrança existente continua impedindo alteração de acesso", async () => {
  const h = load({ billing: false });
  assert.equal((await h.end("invoice.payment_failed", invoice)).status, 200);
  assert.equal(h.eventStates.get("evt_demo").status, "ignorado");
  assert.equal(h.writes.length, 0);
});

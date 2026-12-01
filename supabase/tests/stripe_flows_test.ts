import { createHmac } from "node:crypto";
import assert from "node:assert/strict";

const prod = "rqaiodukllvnrxojhbwq";
const sandbox = "abcdefghijklmnopqrst";
const userId = "33333333-3333-4333-8333-333333333333";
const signing = "whsec_fake_only";
const price = { id: "price_demo", active: true, livemode: false, type: "recurring",
  product: "prod_demo", currency: "brl", unit_amount: 100, recurring: { interval: "month", interval_count: 1 } };
const plan = { code: "demo", stripe_price_id: "price_demo", stripe_product_id: "prod_demo",
  checkout_mode: "subscription", billing_period: "mensal", currency: "brl", amount_cents: 100, product: "diesel" };
const metadata = { integration: "quattor", userId, planCode: "demo" };
const item = () => ({ current_period_end: Math.floor(Date.now() / 1000) + 3600, price });
const sub = { id: "sub_demo", livemode: false, customer: "cus_demo", status: "active",
  metadata, latest_invoice: { status: "paid", attempted: true }, items: { data: [item()], has_more: false },
  cancel_at: null, cancel_at_period_end: false };
const session = { id: "cs_demo", livemode: false, url: "https://checkout.stripe.com/demo", mode: "payment",
  status: "complete", payment_status: "unpaid", metadata, client_reference_id: userId,
  line_items: { data: [{ price, quantity: 1 }], has_more: false } };
let lastWrite: Record<string, unknown> | null;
let lastCheckout: URLSearchParams | null;
let lastKey: string | null;
let lastUrl = "";
let claimResult = "11111111-1111-4111-8111-111111111111";
let finishStatus: string;
let mockedRoles = [{ role: "client" }];
let mockedProfileActive = true;
let mockedEmailConfirmed = true;
// Contratos ativos devolvidos na consulta de cobrança duplicada.
let mockedContracts: Record<string, unknown>[] = [];
let lastContractPatch: { status?: string } | null;
const handlers: ((req: Request) => Promise<Response>)[] = [];
Deno.serve = ((handler: (req: Request) => Promise<Response>) => { handlers.push(handler); }) as typeof Deno.serve;

for (const [key, value] of Object.entries({
  BILLING_SANDBOX_PROJECT_REF: sandbox, SUPABASE_URL: `https://${sandbox}.supabase.co`,
  STRIPE_SANDBOX_API_KEY: "rk_test_fake", LOVABLE_API_KEY: "fake",
  SUPABASE_SERVICE_ROLE_KEY: "fake", BILLING_ENABLED: "true",
  PAYMENTS_SANDBOX_WEBHOOK_SECRET: signing, PAYMENTS_LIVE_WEBHOOK_SECRET: signing,
  PAYMENTS_RETURN_ORIGINS: "https://preview.example.invalid",
})) Deno.env.set(key, value);

globalThis.fetch = (async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  lastUrl = url.href;
  const json = (value: unknown) => Response.json(value);
  switch (url.pathname) {
    case "/auth/v1/user":
      return json({ id: userId, email: "tester@example.invalid", email_confirmed_at: mockedEmailConfirmed ? new Date().toISOString() : null });
    case "/rest/v1/user_roles": return json(mockedRoles);
    case "/rest/v1/profiles": return json([{ is_active: mockedProfileActive }]);
    case "/rest/v1/subscription_plans": return json([plan]);
    case "/rest/v1/stripe_contracts":
      if (init?.method === "PATCH") lastContractPatch = JSON.parse(String(init?.body));
      return json(mockedContracts);
    case "/rest/v1/rpc/claim_stripe_event": return json(claimResult);
    case "/rest/v1/rpc/finish_stripe_event": {
      const args = JSON.parse(String(init?.body));
      lastWrite = args.p_contract;
      finishStatus = args.p_status;
      return new Response(null, { status: 204 });
    }
    case "/stripe/v1/prices/price_demo": return json(price);
    case "/stripe/v1/checkout/sessions":
      if (url.searchParams.get("payment_intent")) return json({ data: [session], has_more: false });
      lastCheckout = new URLSearchParams(String(init?.body));
      lastKey = new Headers(init?.headers).get("idempotency-key");
      return json(session);
    case "/stripe/v1/subscriptions/sub_demo": return json(sub);
    case "/stripe/v1/checkout/sessions/cs_demo": return json(session);
    default: throw new Error("Unexpected network path " + url.pathname);
  }
}) as typeof fetch;

await import("../functions/create-checkout/index.ts");
await import("../functions/payments-webhook/index.ts");
const [checkout, webhook] = handlers;
const attempt = "11111111-1111-4111-8111-111111111111";
const checkoutReq = (returnUrl = "https://preview.example.invalid/assinatura", environment = "sandbox", token = "fake") =>
  new Request("http://test/checkout", { method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify({ returnUrl, environment, planCode: "demo", requestId: attempt, hosted: true }) });
const webhookReq = (type: string, object: unknown, live = false, timestamp = Math.floor(Date.now() / 1000), env = "sandbox") => {
  const payload = JSON.stringify({ id: "evt_demo", type, data: { object }, livemode: live });
  return new Request(`http://test/webhook?env=${env}`, { method: "POST", body: payload,
    headers: { "stripe-signature": `t=${timestamp},v1=${createHmac("sha256", signing).update(`${timestamp}.${payload}`).digest("hex")}` } });
};
const invoice = { parent: { subscription_details: { subscription: "sub_demo" } } };

Deno.test("Checkout requires authentication, exact HTTPS origin and a sandbox price", async () => {
  assert.equal((await checkout(checkoutReq(undefined, "sandbox", ""))).status, 401);
  for (const url of ["http://preview.example.invalid", "https://preview.example.invalid.evil.test",
    "https://user@preview.example.invalid", "https://preview.example.invalid:8443"]) {
    assert.equal((await checkout(checkoutReq(url))).status, 400);
  }
  assert.equal((await checkout(checkoutReq(undefined, "live"))).status, 409);
  price.livemode = true;
  assert.equal((await checkout(checkoutReq())).status, 409);
  assert.equal(lastCheckout, undefined);
  price.livemode = false;
  // A valid sandbox key cannot authorize an altered product, currency or amount.
  const originalProduct = price.product;
  price.product = "prod_wrong";
  assert.equal((await checkout(checkoutReq())).status, 409);
  price.product = originalProduct;
  const originalAmount = price.unit_amount;
  price.unit_amount = 999;
  assert.equal((await checkout(checkoutReq())).status, 409);
  price.unit_amount = originalAmount;
  const originalCurrency = price.currency;
  price.currency = "usd";
  assert.equal((await checkout(checkoutReq())).status, 409);
  price.currency = originalCurrency;
  // Incomplete catalog entries must never create a checkout, even if Stripe has a price.
  const previousAmount = plan.amount_cents;
  const previousPrice = plan.stripe_price_id;
  plan.amount_cents = null as unknown as number;
  assert.equal((await checkout(checkoutReq())).status, 404);
  plan.amount_cents = previousAmount;
  plan.stripe_price_id = "";
  assert.equal((await checkout(checkoutReq())).status, 404);
  plan.stripe_price_id = previousPrice;
  Deno.env.set("SUPABASE_URL", `https://${prod}.supabase.co`);
  assert.equal((await checkout(checkoutReq(undefined, "live"))).status, 503);
  Deno.env.set("SUPABASE_URL", `https://${sandbox}.supabase.co`);
});

Deno.test("Checkout rejects internal, disabled and unconfirmed accounts", async () => {
  mockedRoles = [{ role: "admin" }, { role: "client" }];
  assert.equal((await checkout(checkoutReq())).status, 403);
  mockedRoles = [{ role: "client" }];
  mockedProfileActive = false;
  assert.equal((await checkout(checkoutReq())).status, 403);
  mockedProfileActive = true;
  mockedEmailConfirmed = false;
  assert.equal((await checkout(checkoutReq())).status, 401);
  mockedEmailConfirmed = true;
  assert.equal((await checkout(checkoutReq())).status, 200);
});

Deno.test("Checkout switches server-selected modes and reuses an attempt id", async () => {
  assert.equal((await checkout(checkoutReq())).status, 200);
  assert.equal(lastCheckout?.get("mode"), "subscription");
  assert.equal(lastCheckout?.get("subscription_data[metadata][userId]"), userId);
  assert.ok(lastKey?.endsWith(attempt));
  plan.checkout_mode = "payment";
  price.type = "one_time";
  assert.equal((await checkout(checkoutReq())).status, 200);
  assert.equal(lastCheckout?.get("mode"), "payment");
  assert.equal(lastCheckout?.get("subscription_data[metadata][userId]"), null);
  plan.checkout_mode = "subscription";
  price.type = "recurring";
});

Deno.test("Direct mode is opt-in and talks to api.stripe.com; default keeps the Lovable gateway", async () => {
  assert.equal((await checkout(checkoutReq())).status, 200);
  assert.ok(lastUrl.startsWith("https://connector-gateway.lovable.dev/stripe/"));
  Deno.env.set("STRIPE_DIRECT_MODE", "true");
  // No gateway route is mocked, so the call fails; what matters is the target host.
  assert.equal((await checkout(checkoutReq())).status, 500);
  assert.ok(lastUrl.startsWith("https://api.stripe.com/v1/"));
  Deno.env.set("STRIPE_DIRECT_MODE", "false");
  assert.equal((await checkout(checkoutReq())).status, 200);
  assert.ok(lastUrl.startsWith("https://connector-gateway.lovable.dev/stripe/"));
});

Deno.test("Signed subscription events reconcile current state across failure, renewal, stale events and cancellation", async () => {
  assert.equal((await webhook(webhookReq("invoice.paid", invoice, true))).status, 400);
  assert.equal((await webhook(webhookReq("invoice.paid", invoice, false, 100))).status, 400);
  assert.equal((await webhook(webhookReq("invoice.paid", invoice, true, undefined, "live"))).status, 503);
  assert.equal((await webhook(webhookReq("invoice.paid", invoice))).status, 200);
  assert.equal(lastWrite?.status, "active");
  assert.ok(lastWrite?.access_until);
  sub.status = "past_due";
  assert.equal((await webhook(webhookReq("invoice.payment_failed", invoice))).status, 200);
  assert.equal(lastWrite?.status, "past_due");
  assert.equal(lastWrite?.access_until, null);
  sub.status = "active";
  sub.items.data[0].current_period_end += 3600;
  assert.equal((await webhook(webhookReq("invoice.payment_failed", invoice))).status, 200);
  assert.equal(lastWrite?.status, "active");
  sub.cancel_at_period_end = true;
  assert.equal((await webhook(webhookReq("customer.subscription.updated", sub))).status, 200);
  assert.equal(lastWrite?.cancel_at_period_end, true);
  assert.ok(lastWrite?.access_until);
  sub.status = "canceled";
  assert.equal((await webhook(webhookReq("customer.subscription.deleted", sub))).status, 200);
  assert.equal(lastWrite?.status, "canceled");
  assert.equal(lastWrite?.access_until, null);
  claimResult = "busy";
  assert.equal((await webhook(webhookReq("invoice.paid", invoice))).status, 503);
  claimResult = "duplicate";
  assert.equal((await (await webhook(webhookReq("invoice.paid", invoice))).json()).duplicate, true);
  claimResult = "11111111-1111-4111-8111-111111111111";
});

Deno.test("Only confirmed one-time payment creates course entitlement", async () => {
  plan.checkout_mode = "payment";
  price.type = "one_time";
  assert.equal((await webhook(webhookReq("checkout.session.completed", session))).status, 200);
  assert.equal(lastWrite === null, true);
  assert.equal((await webhook(webhookReq("checkout.session.async_payment_failed", session))).status, 200);
  assert.equal(lastWrite === null, true);
  session.payment_status = "paid";
  assert.equal((await webhook(webhookReq("checkout.session.async_payment_succeeded", session))).status, 200);
  assert.equal(lastWrite?.status, "paid");
  assert.equal(lastWrite?.mode, "payment");
  assert.equal(finishStatus, "processado");
});

Deno.test("Checkout refuses a second subscription of the same product while one is active", async () => {
  plan.checkout_mode = "subscription";
  price.type = "recurring";
  const future = new Date(Date.now() + 3600_000).toISOString();
  mockedContracts = [{ plan_code: "demo", status: "active", cancel_at_period_end: false, access_until: future }];
  const refused = await checkout(checkoutReq());
  assert.equal(refused.status, 409);
  assert.equal(((await refused.json()) as { reason?: string }).reason, "already_subscribed");
  // Já marcada para encerrar no fim do período: uma nova assinatura é permitida.
  mockedContracts = [{ plan_code: "demo", status: "active", cancel_at_period_end: true, access_until: future }];
  assert.equal((await checkout(checkoutReq())).status, 200);
  // Contrato vencido não bloqueia nova contratação.
  mockedContracts = [{ plan_code: "demo", status: "active", cancel_at_period_end: false, access_until: "2000-01-01T00:00:00Z" }];
  assert.equal((await checkout(checkoutReq())).status, 200);
  // Compra avulsa não passa pela regra de assinatura duplicada.
  mockedContracts = [{ plan_code: "demo", status: "active", cancel_at_period_end: false, access_until: future }];
  plan.checkout_mode = "payment";
  price.type = "one_time";
  assert.equal((await checkout(checkoutReq())).status, 200);
  mockedContracts = [];
  plan.checkout_mode = "subscription";
  price.type = "recurring";
});

Deno.test("Full refund revokes a one-time course; partial and subscription refunds only register", async () => {
  const charge = { id: "ch_demo", livemode: false, amount: 1500, amount_refunded: 1500, payment_intent: "pi_demo" };
  // Estorno total de compra avulsa: o contrato do módulo passa a 'refunded'.
  assert.equal((await webhook(webhookReq("charge.refunded", charge))).status, 200);
  assert.equal(lastContractPatch?.status, "refunded");
  assert.equal(lastWrite === null, true);
  assert.equal(finishStatus, "processado");
  // Estorno parcial: não altera o acesso.
  lastContractPatch = null;
  assert.equal((await webhook(webhookReq("charge.refunded", { ...charge, amount_refunded: 500 }))).status, 200);
  assert.equal(lastContractPatch, null);
  // Estorno de assinatura: registrado, sem alterar o contrato (regra comercial pendente).
  assert.equal((await webhook(webhookReq("charge.refunded", { ...charge, payment_intent: null }))).status, 200);
  assert.equal(lastContractPatch, null);
  assert.equal(finishStatus, "processado");
  // Evento de outro ambiente é recusado antes de qualquer alteração.
  assert.equal((await webhook(webhookReq("charge.refunded", charge, true, undefined, "live"))).status, 503);
  // Objeto de cobrança em ambiente diverso do evento: falha e fica para reenvio.
  assert.equal((await webhook(webhookReq("charge.refunded", { ...charge, livemode: true }))).status, 500);
});

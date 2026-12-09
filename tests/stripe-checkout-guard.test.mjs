import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";

function source(path) {
  const file = new URL(`../supabase/functions/${path}`, import.meta.url);
  return stripTypeScriptTypes(readFileSync(file, "utf8"), { mode: "transform" })
    .replace(/^import [\s\S]*?;\n/gm, "")
    .replace(/^export /gm, "");
}

function run(path, scope = {}, capture = "{}") {
  return vm.runInNewContext(`${source(path)}\n(${capture});`, { Request, Response, URL, Date, ...scope });
}

const testKey = "rk_test_synthetic";
const liveKey = "rk_live_synthetic";
const vars = (extra = {}) => ({ BILLING_ENABLED: "true", STRIPE_SANDBOX_API_KEY: testKey,
  STRIPE_LIVE_API_KEY: liveKey, PAYMENTS_SANDBOX_RETURN_ORIGIN: "https://sandbox.example.test", ...extra });

function harness(env, paymentMode = "payment") {
  const config = run("_shared/stripe.ts", { Deno: { env: { get: (key) => env[key] } } },
    "{isCheckoutEnabled, isBillingEnabled, getStripeApiKey, catalogEnvironment, checkoutReturnUrl}");
  const checkouts = [];
  const catalogQueries = [];
  let checkout;
  let catalog;
  const scope = {
    ...config, console: { error() {} }, corsHeaders: {},
    createClient: () => ({ from: () => ({
      select: () => ({
        eq: (_field, firstValue) => ({
          eq: (field, lastValue) => ({
            maybeSingle: async () => ({ data: { code: firstValue, is_active: true,
              environment: lastValue, payment_mode: paymentMode, stripe_price_id: "price_mock" }, error: null }),
            order: async () => { catalogQueries.push([field, lastValue]); return { data: [], error: null }; },
          }),
        }),
      }),
    }) }),
    createStripeClient: (environment) => ({ checkout: { sessions: { create: (settings) => {
      checkouts.push({ environment, settings });
      return { url: "https://example.test/checkout" };
    } } } }),
    Deno: { env: { get: () => "fixture" } },
  };
  run("create-checkout/index.ts", { ...scope, Deno: { ...scope.Deno, serve: (value) => { checkout = value; } } });
  run("public-plans/index.ts", { ...scope, Deno: { ...scope.Deno, serve: (value) => { catalog = value; } } });
  return { ...config, checkouts, catalogQueries,
    checkout: (environment) => checkout(new Request("https://example.test/checkout", {
      method: "POST", body: JSON.stringify({ planCode: "minicurso_modulo", environment }),
    })),
    catalog: (environment) => catalog(new Request(`https://example.test/public-plans?env=${environment}`)),
  };
}

test("sandbox disponível não habilita vendas Live nem desliga o controle existente do webhook", async () => {
  const h = harness(vars());
  assert.equal((await h.checkout("sandbox")).status, 200);
  assert.equal((await h.checkout("live")).status, 503);
  assert.equal((await (await h.catalog("test")).json()).billingReady, true);
  assert.equal((await (await h.catalog("production")).json()).billingReady, false);
  assert.equal(h.isBillingEnabled(), true);
  assert.deepEqual(h.checkouts.map((x) => x.environment), ["sandbox"]);
});

test("modo real exige uma liberação adicional e chave de servidor Live", async () => {
  const h = harness(vars({ BILLING_LIVE_CHECKOUT_ENABLED: "true" }));
  assert.equal((await h.checkout("live")).status, 200);
  assert.equal((await (await h.catalog("production")).json()).billingReady, true);
  const wrongKey = harness(vars({ BILLING_LIVE_CHECKOUT_ENABLED: "true", STRIPE_LIVE_API_KEY: testKey }));
  assert.equal((await wrongKey.checkout("live")).status, 503);
  assert.equal(wrongKey.checkouts.length, 0);
});

test("chave publicável, webhook ou ambiente errado não torna checkout disponível", async () => {
  for (const key of ["pk_test_synthetic", "whsec_synthetic", liveKey, "", "rk_test_invalid key"]) {
    const h = harness(vars({ STRIPE_SANDBOX_API_KEY: key }));
    assert.equal((await h.checkout("sandbox")).status, 503);
    assert.equal((await (await h.catalog("test")).json()).billingReady, false);
    assert.equal(h.checkouts.length, 0);
  }
});

test("estado global desligado não permite checkout de nenhum ambiente", async () => {
  const h = harness(vars({ BILLING_ENABLED: "false", BILLING_LIVE_CHECKOUT_ENABLED: "true" }));
  assert.equal((await h.checkout("sandbox")).status, 503);
  assert.equal((await h.checkout("live")).status, 503);
  assert.equal(h.checkouts.length, 0);
});

test("ambiente ou modalidade desconhecidos não criam sessão na Stripe", async () => {
  const h = harness(vars(), null);
  assert.equal((await h.checkout("production")).status, 400);
  assert.equal((await h.checkout("sandbox")).status, 409);
  assert.equal(h.checkouts.length, 0);
});

function flow(existing) {
  const writes = [];
  const records = [];
  const id = "fixture-user";
  const db = {
    auth: { admin: {
      listUsers: async () => ({ data: { users: existing ? [{ id, email: "fixture@example.test" }] : [] }, error: null }),
      createUser: async (values) => { records.push(values); return { data: { user: { id } }, error: null }; },
    } },
    rpc: async () => ({ data: false, error: null }),
    from: (table) => ({
      select: () => ({ eq: () => ({ data: [{ role: "client" }], error: null }) }),
      upsert: async (row) => { writes.push([table, row]); return { error: null }; },
      update: (row) => ({ eq: async () => { writes.push([table, row]); return { error: null }; } }),
    }),
  };
  const { provisionClient } = run("_shared/provisionClient.ts", { createClient: () => db, Deno: { env: { get: () => "fixture" } } }, "{provisionClient}");
  return { writes, records, purchase: () => provisionClient({
    email: "fixture@example.test", fullName: "Nome da compra", planCode: "minicurso_modulo", environment: "test",
    oneTimeAccess: { checkoutSessionId: "cs_fixture", startsAt: "2026-12-09T00:00:00Z", expiresAt: "2027-01-08T00:00:00Z" },
  }) };
}

test("nova compra de cliente existente não reativa troca de senha nem sobrescreve perfil", async () => {
  const h = flow(true);
  assert.equal((await h.purchase()).created, false);
  assert.equal(h.records.length, 0);
  assert.equal(h.writes.some(([table]) => table === "profiles"), false);
  assert.equal(h.writes.some(([table]) => table === "one_time_access"), true);
});

test("primeiro cadastro mantém obrigação de definir senha e compra avulsa não mexe na assinatura", async () => {
  const h = flow(false);
  assert.equal((await h.purchase()).created, true);
  assert.equal(h.records[0].email_confirm, false);
  assert.equal(h.writes.find(([table]) => table === "profiles")[1].must_change_password, true);
  assert.equal(h.writes.some(([table]) => table === "subscriptions"), false);
});

function recurringFailure(firstError) {
  let handler;
  let holds = 0;
  let occupied = false;
  const attempts = [];
  const releases = [];
  const db = {
    auth: { getUser: async () => ({ data: { user: {
      id: "customer-fixture", email: "customer@example.test", email_confirmed_at: "fixture",
    } }, error: null }) },
    rpc: async (name) => {
      if (name === "is_pending_staff_invitation") return { data: false, error: null };
      assert.equal(name, "reserve_recurring_checkout");
      if (occupied) return { data: null, error: null };
      occupied = true;
      return { data: "hold-" + (++holds), error: null };
    },
    from(table) {
      if (table === "recurring_checkout_holds") {
        const filters = {};
        const query = { eq(field, value) {
          filters[field] = value;
          if (field !== "environment") return query;
          releases.push(filters);
          occupied = false;
          return { error: null };
        } };
        return { delete: () => query };
      }
      if (table === "profiles") return { select: () => ({ eq: () => ({
        maybeSingle: async () => ({ data: { is_active: true, must_change_password: false }, error: null }),
      }) }) };
      if (table === "user_roles") return { select: () => ({ eq: async () => ({ data: [{ role: "client" }], error: null }) }) };
      assert.equal(table, "subscription_plans");
      return { select: () => ({ eq: () => ({ eq: () => ({
        maybeSingle: async () => ({ data: { code: "news_mensal", environment: "test",
          stripe_price_id: "price_mock", payment_mode: "subscription", is_active: true }, error: null }),
      }) }) }) };
    },
  };
  run("create-checkout/index.ts", {
    createClient: () => db, isCheckoutEnabled: () => true, catalogEnvironment: () => "test",
    checkoutReturnUrl: () => "https://sandbox.example.test/assinatura",
    corsHeaders: {}, console: { error() {} }, Deno: { env: { get: () => "fixture" }, serve: (value) => { handler = value; } },
    createStripeClient: () => ({ checkout: { sessions: { create: async (_settings, options) => {
      attempts.push(options.idempotencyKey);
      if (attempts.length === 1) throw firstError;
      return { url: "https://example.test/checkout" };
    } } } }),
  });
  return { releases, attempts, checkout: () => handler(new Request("https://example.test/checkout", {
    method: "POST", headers: { Authorization: "Bearer fixture" },
    body: JSON.stringify({ planCode: "news_mensal", environment: "sandbox" }),
  })) };
}

test("recusa explícita de validação libera só a reserva da conta e aceita nova tentativa", async () => {
  const h = recurringFailure({ type: "StripeInvalidRequestError", statusCode: 400, code: "parameter_missing" });
  assert.equal((await h.checkout()).status, 500);
  assert.deepEqual(h.releases, [{ id: "hold-1", user_id: "customer-fixture", environment: "test" }]);
  assert.equal((await h.checkout()).status, 200);
  assert.deepEqual(h.attempts, ["qu4ttuor-recurring-hold-1", "qu4ttuor-recurring-hold-2"]);
});

test("falha ambígua mantém a reserva e não abre outro checkout", async () => {
  for (const error of [
    { type: "StripeConnectionError", message: "timeout" },
    { type: "StripeIdempotencyError", statusCode: 409 },
    { type: "StripeAPIError", statusCode: 500 },
    { type: "StripeInvalidRequestError", statusCode: 400, code: "resource_missing" },
  ]) {
    const h = recurringFailure(error);
    assert.equal((await h.checkout()).status, 500);
    assert.equal((await h.checkout()).status, 409);
    assert.deepEqual(h.attempts, ["qu4ttuor-recurring-hold-1"]);
    assert.deepEqual(h.releases, []);
  }
});

test("sandbox sem origem autorizada ou com destino publicado fica bloqueado", async () => {
  for (const origin of ["", "https://quattor-insight-hub.lovable.app", "https://quattor-insight-hub.lovable.app.",
    "https://sandbox.example.test/assinatura", "https://sandbox.example.test/?x=1", "http://sandbox.example.test"]) {
    const h = harness(vars({ PAYMENTS_SANDBOX_RETURN_ORIGIN: origin }));
    assert.equal((await h.checkout("sandbox")).status, 503);
    assert.equal((await (await h.catalog("test")).json()).billingReady, false);
    assert.equal(h.checkouts.length, 0);
  }
});

test("checkout usa a origem configurada de cada ambiente, sem aceitar dados do navegador", async () => {
  const h = harness(vars({ BILLING_LIVE_CHECKOUT_ENABLED: "true" }));
  await h.checkout("sandbox");
  await h.checkout("live");
  assert.deepEqual(h.checkouts.map(({ settings }) => settings.success_url), [
    "https://sandbox.example.test/assinatura?checkout=sucesso",
    "https://quattor-insight-hub.lovable.app/assinatura?checkout=sucesso",
  ]);
  assert.ok(h.checkouts[0].settings.cancel_url.startsWith("https://sandbox.example.test/"));
});

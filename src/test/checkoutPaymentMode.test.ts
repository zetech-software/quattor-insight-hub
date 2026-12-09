import { readFileSync } from "node:fs";
import { Script, createContext } from "node:vm";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";

type Handler = (request: Request) => Promise<Response>;

// Execute the actual handlers with local service doubles; no Stripe or database calls.
function loadHandler(file: string, services: Record<string, unknown>): Handler {
  let handler: Handler | undefined;
  const output = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = createContext({
    exports: {},
    require: () => services,
    Deno: { serve: (value: Handler) => { handler = value; }, env: { get: () => "local-test-double" } },
    Request, Response, URL, Date, console,
  });
  new Script(output, { filename: file }).runInContext(context);
  if (!handler) throw new Error("Handler não registrado");
  return handler;
}

function checkout(paymentMode: string, enabled = true, session: unknown = { url: "https://checkout.stripe.com/c/pay/simulado" }) {
  const select = vi.fn().mockReturnThis();
  const query = {
    select,
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: { code: "curso-modulo-1", is_active: true, environment: "test", stripe_price_id: "price_test", payment_mode: paymentMode },
      error: null,
    }),
  };
  const create = vi.fn().mockResolvedValue(session);
  const handler = loadHandler("supabase/functions/create-checkout/index.ts", {
    createClient: () => ({ from: () => query }),
    catalogEnvironment: () => "test",
    createStripeClient: () => ({ checkout: { sessions: { create } } }),
    isBillingEnabled: () => enabled,
    corsHeaders: {},
  });
  return { handler, create, select };
}

function checkoutRequest() {
  return new Request("https://example.test/checkout", {
    method: "POST",
    body: JSON.stringify({ planCode: "curso-modulo-1", environment: "sandbox", returnUrl: "https://example.test/return" }),
  });
}

function webhook(eventType: string, subscription: unknown, enabled = true) {
  const provisionClient = vi.fn().mockResolvedValue({ userId: "test-user", created: false });
  const handler = loadHandler("supabase/functions/payments-webhook/index.ts", {
    createClient: () => ({ from: () => ({
      insert: async () => ({ error: null }),
      update: () => ({ eq: async () => ({ error: null }) }),
    }) }),
    catalogEnvironment: () => "test",
    isBillingEnabled: () => enabled,
    verifyWebhook: async () => ({
      id: "evt_test", type: eventType, livemode: false,
      data: { object: {
        id: "cs_test_sessao", payment_intent: "pi_test",
        payment_status: "paid", subscription, customer: "cus_test",
        customer_details: { email: "cliente@example.test" },
        metadata: { planCode: "curso-modulo-1" },
      } },
    }),
    provisionClient,
    createStripeClient: () => ({ subscriptions: { retrieve: async () => { throw new Error("sem leitura neste teste"); } } }),
  });
  return { handler, provisionClient };
}

afterEach(() => vi.useRealTimers());

describe("Checkout por modalidade do catálogo", () => {
  it.each([["live", "production"], ["sandbox", "test"]])("busca news_mensal em %s sem confundir o catálogo %s", async (environment, catalog) => {
    const filters = new Map<string, string>();
    const rows = [
      { code: "news_mensal", environment: "test", stripe_price_id: "price_test", is_active: true, payment_mode: "subscription" },
      { code: "news_mensal", environment: "production", stripe_price_id: "price_live", is_active: true, payment_mode: "subscription" },
    ];
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn(function (key: string, value: string) { filters.set(key, value); return query; }),
      maybeSingle: async () => {
        const matches = rows.filter(row => Array.from(filters).every(([key, value]) => row[key as keyof typeof row] === value));
        return { data: matches.length === 1 ? matches[0] : null, error: matches.length > 1 ? { code: "PGRST116" } : null };
      },
    };
    const create = vi.fn().mockResolvedValue({ url: "https://checkout.stripe.com/simulated" });
    const client = vi.fn(() => ({ checkout: { sessions: { create } } }));
    const handler = loadHandler("supabase/functions/create-checkout/index.ts", {
      createClient: () => ({ from: () => query }), corsHeaders: {},
      catalogEnvironment: (env: string) => env === "live" ? "production" : "test",
      createStripeClient: client, isBillingEnabled: () => true,
    });
    const response = await handler(new Request("https://example.test/checkout", { method: "POST", body: JSON.stringify({ planCode: "news_mensal", environment }) }));
    expect(response.status).toBe(200);
    expect(filters.get("environment")).toBe(catalog);
    expect(client).toHaveBeenCalledWith(environment);
    expect(create.mock.calls[0][0].line_items[0].price).toBe(environment === "live" ? "price_live" : "price_test");
    expect(await response.json()).toHaveProperty("url");
  });

  it("pagamento único mantém planCode e não envia subscription_data", async () => {
    const { handler, create, select } = checkout("payment");
    expect((await handler(checkoutRequest())).status).toBe(200);
    expect(select.mock.calls[0][0].split(", ")).toContain("payment_mode");
    expect(create.mock.calls[0][0]).toMatchObject({ mode: "payment", metadata: { planCode: "curso-modulo-1" } });
    expect(create.mock.calls[0][0]).not.toHaveProperty("subscription_data");
  });

  it("assinatura mantém subscription_data e planCode nas duas metadatas", async () => {
    const { handler, create } = checkout("subscription");
    expect((await handler(checkoutRequest())).status).toBe(200);
    expect(create.mock.calls[0][0]).toMatchObject({
      mode: "subscription", metadata: { planCode: "curso-modulo-1" },
      subscription_data: { metadata: { planCode: "curso-modulo-1" } },
    });
  });

  it("Checkout hospedado devolve o endereço da sessão e retorna para /assinatura", async () => {
    const { handler, create } = checkout("subscription");
    const response = await handler(checkoutRequest());
    expect(await response.json()).toEqual({ url: "https://checkout.stripe.com/c/pay/simulado" });
    const params = create.mock.calls[0][0];
    expect(params.success_url).toBe("https://quattor-insight-hub.lovable.app/assinatura?checkout=sucesso");
    expect(params.cancel_url).toBe("https://quattor-insight-hub.lovable.app/assinatura?checkout=cancelado");
    expect(params).not.toHaveProperty("ui_mode");
    expect(params).not.toHaveProperty("return_url");
  });

  it.each([{}, { url: null }, { type: "unauthorized" }])("sessão sem endereço (%j) devolve erro 500", async (session) => {
    const { handler } = checkout("subscription", true, session);
    const response = await handler(checkoutRequest());
    expect(response.status).toBe(500);
    expect(await response.json()).not.toHaveProperty("url");
  });

  it("cobrança desligada continua impedindo a criação da sessão", async () => {
    const { handler, create } = checkout("payment", false);
    expect((await handler(checkoutRequest())).status).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });
});

describe.each(["checkout.session.completed", "checkout.session.async_payment_succeeded"])("%s", (eventType) => {
  it.each([null, undefined, { id: "sub_expandida" }])("sem subscription string (%j), provisiona 30 dias únicos", async (subscription) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T14:29:00.000Z"));
    const { handler, provisionClient } = webhook(eventType, subscription);
    expect((await handler(new Request("https://example.test/webhook?env=sandbox", { method: "POST" }))).status).toBe(200);
    expect(provisionClient).toHaveBeenCalledTimes(1);
    const input = provisionClient.mock.calls[0][0];
    expect(input).toMatchObject({
      planCode: "curso-modulo-1",
      oneTimeAccess: {
        checkoutSessionId: "cs_test_sessao", paymentIntentId: "pi_test",
        startsAt: "2026-12-08T14:29:00.000Z",
        expiresAt: "2027-01-07T14:29:00.000Z",
      },
    });
    // Nada que possa sobrescrever a assinatura recorrente.
    expect(input).not.toHaveProperty("stripeSubscriptionId");
    expect(input).not.toHaveProperty("billingPeriod");
    expect(input).not.toHaveProperty("currentPeriodEnd");
  });

  it("subscription string preserva assinatura sem impor período único", async () => {
    const { handler, provisionClient } = webhook(eventType, "sub_test");
    expect((await handler(new Request("https://example.test/webhook?env=sandbox", { method: "POST" }))).status).toBe(200);
    const input = provisionClient.mock.calls[0][0];
    expect(input.stripeSubscriptionId).toBe("sub_test");
    expect(input).not.toHaveProperty("billingPeriod");
    expect(input).not.toHaveProperty("currentPeriodStart");
    expect(input).not.toHaveProperty("currentPeriodEnd");
    expect(input).not.toHaveProperty("oneTimeAccess");
  });
});

it("webhook com cobrança desligada não provisiona acesso", async () => {
  const { handler, provisionClient } = webhook("checkout.session.completed", null, false);
  const response = await handler(new Request("https://example.test/webhook?env=sandbox", { method: "POST" }));
  expect(await response.json()).toMatchObject({ billing: "disabled" });
  expect(provisionClient).not.toHaveBeenCalled();
});
describe("provisionClient com pagamento único", () => {
  function load(existingSubscription: { id: string } | null, pending = false) {
    const writes: Array<{ table: string; op: string; row?: Record<string, unknown>; options?: unknown }> = [];
    const from = (table: string) => ({
      select: () => ({ eq: () => table === "user_roles"
        ? Promise.resolve({ data: [{ role: "client" }], error: null })
        : { limit: () => ({ maybeSingle: async () => ({ data: existingSubscription, error: null }) }) } }),
      upsert: async (row: Record<string, unknown>, options: unknown) => { writes.push({ table, op: "upsert", row, options }); return { error: null }; },
      insert: async (row: Record<string, unknown>) => { writes.push({ table, op: "insert", row }); return { error: null }; },
      update: (row: Record<string, unknown>) => ({ eq: async () => { writes.push({ table, op: "update", row }); return { error: null }; } }),
    });
    const client = { from, rpc: async () => ({ data: pending, error: null }), auth: { admin: { listUsers: async () => ({ data: { users: [{ id: "u1", email: "cliente@example.test" }] }, error: null }) } } };
    const output = ts.transpileModule(readFileSync("supabase/functions/_shared/provisionClient.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const context = createContext({
      exports: {}, require: () => ({ createClient: () => client }),
      Deno: { env: { get: () => "x" } }, console,
    });
    new Script(output).runInContext(context);
    return { provisionClient: (context.exports as any).provisionClient, writes };
  }

  const oneTime = {
    email: "cliente@example.test", planCode: "minicurso_modulo", environment: "test" as const,
    oneTimeAccess: { checkoutSessionId: "cs_1", paymentIntentId: "pi_1", startsAt: "2026-12-08T15:26:45.000Z", expiresAt: "2027-01-07T15:26:45.000Z" },
  };

  it("não muda o papel de um acesso manual pendente depois de um pagamento", async () => {
    const { provisionClient, writes } = load(null, true);
    await expect(provisionClient(oneTime)).rejects.toMatchObject({ code: "INTERNAL_ACCOUNT" });
    expect(writes).toHaveLength(0);
  });

  it("grava registro separado e não toca na assinatura recorrente ativa", async () => {
    const { provisionClient, writes } = load({ id: "sub-row" });
    await provisionClient(oneTime);
    expect(writes.filter((w) => w.table === "subscriptions")).toEqual([]);
    const access = writes.filter((w) => w.table === "one_time_access");
    expect(access).toHaveLength(1);
    expect(access[0].row).toMatchObject({
      user_id: "u1", plan_code: "minicurso_modulo", stripe_checkout_session_id: "cs_1",
      expires_at: "2027-01-07T15:26:45.000Z",
    });
    expect(access[0].options).toEqual({ onConflict: "stripe_checkout_session_id", ignoreDuplicates: true });
  });

  it("assinatura recorrente continua atualizando a assinatura, sem acesso avulso", async () => {
    const { provisionClient, writes } = load({ id: "sub-row" });
    await provisionClient({ email: "cliente@example.test", planCode: "news_mensal", environment: "test", stripeSubscriptionId: "sub_1" });
    expect(writes.filter((w) => w.table === "one_time_access")).toEqual([]);
    expect(writes.filter((w) => w.table === "subscriptions" && w.op === "update")).toHaveLength(1);
  });
});

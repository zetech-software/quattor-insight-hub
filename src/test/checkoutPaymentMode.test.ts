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

const localUser = {
  id: "user-verified",
  email: "cliente@example.test",
  email_confirmed_at: "2026-12-08T12:00:00Z",
};

function checkoutClient(query: unknown, holdId: string | null = "hold-test", pendingStaff = false, mustChangePassword = false) {
  const match = (data: unknown) => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data, error: null }),
    then: (resolve: (result: unknown) => void) => resolve({ data, error: null }),
  }) }) });
  return {
    auth: { getUser: async () => ({ data: { user: localUser }, error: null }) },
    from: (table: string) => table === "profiles" ? match({ is_active: true, must_change_password: mustChangePassword })
      : table === "user_roles" ? match([{ role: "client" }]) : query,
    rpc: vi.fn(async (name: string) => ({ data: name === "is_pending_staff_invitation" ? pendingStaff : holdId, error: null })),
  };
}

function checkout(paymentMode: string, enabled = true, session: unknown = { url: "https://checkout.stripe.com/c/pay/simulado" }, holdId: string | null = "hold-test", pendingStaff = false, mustChangePassword = false) {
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
  const client = checkoutClient(query, holdId, pendingStaff, mustChangePassword);
  const handler = loadHandler("supabase/functions/create-checkout/index.ts", {
    createClient: () => client,
    catalogEnvironment: () => "test",
    createStripeClient: () => ({ checkout: { sessions: { create } } }),
    isBillingEnabled: () => enabled, isCheckoutEnabled: () => enabled, checkoutReturnUrl: () => "https://sandbox.example.test/assinatura",
    corsHeaders: {},
  });
  return { handler, create, select, rpc: client.rpc };
}

function checkoutRequest(auth = true) {
  return new Request("https://example.test/checkout", {
    method: "POST",
    ...(auth ? { headers: { Authorization: "Bearer cliente-simulado" } } : {}),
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
    isBillingEnabled: () => enabled, isCheckoutEnabled: () => enabled, checkoutReturnUrl: () => "https://sandbox.example.test/assinatura",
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
    createStripeClient: () => ({ subscriptions: { retrieve: async () => ({
      status: "active", current_period_start: 1796738400, current_period_end: 1799330400,
    }) } }),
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
      createClient: () => checkoutClient(query), corsHeaders: {},
      catalogEnvironment: (env: string) => env === "live" ? "production" : "test",
      createStripeClient: client, isBillingEnabled: () => true, isCheckoutEnabled: () => true, checkoutReturnUrl: () => "https://sandbox.example.test/assinatura",
    });
    const response = await handler(new Request("https://example.test/checkout", { method: "POST", headers: { Authorization: "Bearer cliente-simulado" }, body: JSON.stringify({ planCode: "news_mensal", environment }) }));
    expect(response.status).toBe(200);
    expect(filters.get("environment")).toBe(catalog);
    expect(client).toHaveBeenCalledWith(environment);
    expect(create.mock.calls[0][0].line_items[0].price).toBe(environment === "live" ? "price_live" : "price_test");
    expect(await response.json()).toHaveProperty("url");
  });

  it("recusa modalidade não configurada antes de criar Checkout", async () => {
    const { handler, create } = checkout("desconhecido");
    expect((await handler(checkoutRequest())).status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });

  it("conta que ainda precisa trocar a senha não pode iniciar assinatura", async () => {
    const { handler, create } = checkout("subscription", true, undefined, "hold-test", false, true);
    expect((await handler(checkoutRequest())).status).toBe(403);
    expect(create).not.toHaveBeenCalled();
  });

  it("pagamento único mantém planCode e não envia subscription_data", async () => {
    const { handler, create, select } = checkout("payment");
    expect((await handler(checkoutRequest(false))).status).toBe(200);
    expect(select.mock.calls[0][0].split(", ")).toContain("payment_mode");
    expect(create.mock.calls[0][0]).toMatchObject({ mode: "payment", metadata: { planCode: "curso-modulo-1" } });
    expect(create.mock.calls[0][0]).not.toHaveProperty("subscription_data");
  });

  it("assinatura mantém subscription_data e planCode nas duas metadatas", async () => {
    const { handler, create, rpc } = checkout("subscription");
    expect((await handler(checkoutRequest())).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("reserve_recurring_checkout", {
      _user_id: localUser.id, _environment: "test", _plan_code: "curso-modulo-1",
    });
    expect(create.mock.calls[0][0]).toMatchObject({
      mode: "subscription", customer_email: localUser.email,
      metadata: { planCode: "curso-modulo-1", accountUserId: localUser.id, checkoutHoldId: "hold-test" },
      subscription_data: { metadata: { planCode: "curso-modulo-1", accountUserId: localUser.id } },
    });
    expect(create.mock.calls[0][1]).toEqual({ idempotencyKey: "qu4ttuor-recurring-hold-test" });
  });

  it("recorrência sem login para antes da Stripe", async () => {
    const { handler, create, rpc } = checkout("subscription");
    const response = await handler(checkoutRequest(false));
    expect(response.status).toBe(401);
    expect(await response.json()).toHaveProperty("code", "RECURRING_LOGIN_REQUIRED");
    expect(create).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("recorrência reservada ou já ativa nunca emite outra sessão Stripe", async () => {
    const { handler, create } = checkout("subscription", true, undefined, null);
    const response = await handler(checkoutRequest());
    expect(response.status).toBe(409);
    expect(await response.json()).toHaveProperty("code", "RECURRING_CONTRACT_EXISTS_OR_PENDING");
    expect(create).not.toHaveBeenCalled();
  });

  it("convite de equipe não emite checkout recorrente", async () => {
    const { handler, create } = checkout("subscription", true, undefined, "hold-test", true);
    expect((await handler(checkoutRequest())).status).toBe(403);
    expect(create).not.toHaveBeenCalled();
  });

  it("Checkout hospedado devolve o endereço da sessão e retorna para /assinatura", async () => {
    const { handler, create } = checkout("subscription");
    const response = await handler(checkoutRequest());
    expect(await response.json()).toEqual({ url: "https://checkout.stripe.com/c/pay/simulado" });
    const params = create.mock.calls[0][0];
    expect(params.success_url).toBe("https://sandbox.example.test/assinatura?checkout=sucesso");
    expect(params.cancel_url).toBe("https://sandbox.example.test/assinatura?checkout=cancelado");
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
  it.each([null, undefined])("sem assinatura (%j), provisiona 30 dias únicos", async (subscription) => {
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

  it.each(["sub_test", { id: "sub_test" }])("subscription %j preserva contrato com período Stripe", async (subscription) => {
    const { handler, provisionClient } = webhook(eventType, subscription);
    expect((await handler(new Request("https://example.test/webhook?env=sandbox", { method: "POST" }))).status).toBe(200);
    const input = provisionClient.mock.calls[0][0];
    expect(input.stripeSubscriptionId).toBe("sub_test");
    expect(input).toMatchObject({
      status: "active", billingPeriod: "mensal",
      currentPeriodStart: new Date(1796738400 * 1000).toISOString(),
      currentPeriodEnd: new Date(1799330400 * 1000).toISOString(),
    });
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
    const contractQuery = {
      eq: () => contractQuery,
      single: async () => ({ data: {
        ...existingSubscription, user_id: "u1", plan_code: "news_mensal",
      }, error: null }),
    };
    const from = (table: string) => ({
      select: () => table === "user_roles"
        ? { eq: async () => ({ data: [{ role: "client" }], error: null }) }
        : contractQuery,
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

  it("grava assinatura por contrato, sem acesso avulso", async () => {
    const { provisionClient, writes } = load({ id: "sub-row" });
    await provisionClient({ email: "cliente@example.test", planCode: "news_mensal", environment: "test", stripeSubscriptionId: "sub_1" });
    expect(writes.filter((w) => w.table === "one_time_access")).toEqual([]);
    expect(writes.filter((w) => w.table === "subscriptions")).toMatchObject([
      { op: "upsert", row: { stripe_subscription_id: "sub_1", environment: "test" },
        options: { onConflict: "environment,stripe_subscription_id", ignoreDuplicates: true } },
    ]);
  });
});

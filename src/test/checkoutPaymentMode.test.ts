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
    Deno: { serve: (value: Handler) => { handler = value; }, env: { get: () => undefined } },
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
        payment_status: "paid", subscription, customer: "cus_test",
        customer_details: { email: "cliente@example.test" },
        metadata: { planCode: "curso-modulo-1" },
      } },
    }),
    provisionClient,
  });
  return { handler, provisionClient };
}

afterEach(() => vi.useRealTimers());

describe("Checkout por modalidade do catálogo", () => {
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
    expect(provisionClient).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      planCode: "curso-modulo-1", billingPeriod: "unico", stripeSubscriptionId: null,
      currentPeriodStart: "2026-12-08T14:29:00.000Z",
      currentPeriodEnd: "2027-01-07T14:29:00.000Z",
    }));
  });

  it("subscription string preserva assinatura sem impor período único", async () => {
    const { handler, provisionClient } = webhook(eventType, "sub_test");
    expect((await handler(new Request("https://example.test/webhook?env=sandbox", { method: "POST" }))).status).toBe(200);
    const input = provisionClient.mock.calls[0][0];
    expect(input.stripeSubscriptionId).toBe("sub_test");
    expect(input).not.toHaveProperty("billingPeriod");
    expect(input).not.toHaveProperty("currentPeriodStart");
    expect(input).not.toHaveProperty("currentPeriodEnd");
  });
});

it("webhook com cobrança desligada não provisiona acesso", async () => {
  const { handler, provisionClient } = webhook("checkout.session.completed", null, false);
  const response = await handler(new Request("https://example.test/webhook?env=sandbox", { method: "POST" }));
  expect(await response.json()).toMatchObject({ billing: "disabled" });
  expect(provisionClient).not.toHaveBeenCalled();
});
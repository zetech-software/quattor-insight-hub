import { readFileSync } from "node:fs";
import { Script, createContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Regras comerciais (dono, 08/12/2026), exercitadas nos próprios manipuladores
// com dublês locais: nenhuma chamada real à Stripe ou ao banco.
type Handler = (request: Request) => Promise<Response>;
type Row = Record<string, unknown>;

function run(file: string, services: Row) {
  let handler: Handler | undefined;
  const output = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = createContext({
    exports: {},
    require: () => services,
    Deno: { serve: (value: Handler) => { handler = value; }, env: { get: () => "local-test-double" } },
    Request, Response, URL, Date, console: { log: () => {}, error: () => {} },
  });
  new Script(output, { filename: file }).runInContext(context);
  return { handler, exports: context.exports as Record<string, any> };
}

const DAY = 24 * 60 * 60;
const at = (seconds: number) => new Date(seconds * 1000).toISOString();

describe("uma única assinatura Diesel por cliente", () => {
  function provision(existing: Row | null) {
    const order: string[] = [];
    const writes: Array<{ op: string; row: Row }> = [];
    const from = (table: string) => ({
      select: () => ({ eq: () => table === "user_roles"
        ? Promise.resolve({ data: [{ role: "client" }], error: null })
        : { limit: () => ({ maybeSingle: async () => ({ data: existing, error: null }) }) } }),
      upsert: async () => ({ error: null }),
      insert: async (row: Row) => { if (table === "subscriptions") { order.push("grava"); writes.push({ op: "insert", row }); } return { error: null }; },
      update: (row: Row) => ({ eq: async () => { if (table === "subscriptions") { order.push("grava"); writes.push({ op: "update", row }); } return { error: null }; } }),
    });
    const client = { from, rpc: async () => ({ data: false, error: null }), auth: { admin: { listUsers: async () => ({ data: { users: [{ id: "u1", email: "cliente@example.test" }] }, error: null }) } } };
    const { exports } = run("supabase/functions/_shared/provisionClient.ts", { createClient: () => client });
    const cancel = vi.fn(async (_id: string) => { order.push("encerra anterior"); });
    const buy = (planCode: string, stripeSubscriptionId: string, withCancel = true) => exports.provisionClient({
      email: "cliente@example.test", planCode, environment: "production", stripeSubscriptionId,
      ...(withCancel ? { cancelStripeSubscription: cancel } : {}),
    });
    return { buy, cancel, order, writes };
  }

  const dieselBasico = { id: "row", plan_code: "diesel_1_30_mensal", status: "active", environment: "production", stripe_subscription_id: "sub_antiga" };

  it("trocar de faixa encerra a assinatura anterior e substitui a atual", async () => {
    const { buy, cancel, order, writes } = provision(dieselBasico);
    await buy("diesel_31_100_mensal", "sub_nova");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith("sub_antiga");
    expect(order).toEqual(["encerra anterior", "grava"]);
    // Substitui: a mesma linha passa a ser a nova faixa; nenhuma segunda assinatura é criada.
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      op: "update",
      row: { plan_code: "diesel_31_100_mensal", stripe_subscription_id: "sub_nova", status: "active", cancel_at_period_end: false },
    });
  });

  it("troca entre mensal e anual também substitui", async () => {
    const { buy, cancel } = provision(dieselBasico);
    await buy("diesel_1_30_anual", "sub_nova");
    expect(cancel).toHaveBeenCalledWith("sub_antiga");
  });

  it("se a assinatura anterior não puder ser encerrada, a nova não é gravada", async () => {
    const { buy, cancel, writes } = provision(dieselBasico);
    cancel.mockRejectedValueOnce(new Error("Stripe indisponível"));
    await expect(buy("diesel_101_plus_mensal", "sub_nova")).rejects.toThrow("Stripe indisponível");
    expect(writes).toEqual([]);
  });

  it("troca de faixa sem meio de encerrar a anterior é recusada", async () => {
    const { buy, writes } = provision(dieselBasico);
    await expect(buy("diesel_31_100_mensal", "sub_nova", false)).rejects.toThrow();
    expect(writes).toEqual([]);
  });

  it("aviso repetido da mesma assinatura não encerra nada", async () => {
    const { buy, cancel } = provision(dieselBasico);
    await buy("diesel_1_30_mensal", "sub_antiga");
    expect(cancel).not.toHaveBeenCalled();
  });

  it.each([
    ["primeira assinatura Diesel", null],
    ["Diesel já cancelada", { ...dieselBasico, status: "cancelled" }],
    ["assinatura anterior de outro produto", { ...dieselBasico, plan_code: "news_mensal" }],
    ["Diesel de teste ao comprar no ambiente real", { ...dieselBasico, environment: "test" }],
  ])("%s: nada é encerrado na Stripe", async (_name, existing) => {
    const { buy, cancel } = provision(existing);
    await buy("diesel_31_100_mensal", "sub_nova");
    expect(cancel).not.toHaveBeenCalled();
  });

  it("comprar outro produto não encerra a assinatura Diesel", async () => {
    const { buy, cancel } = provision(dieselBasico);
    await buy("news_mensal", "sub_news");
    expect(cancel).not.toHaveBeenCalled();
  });
});

describe("avisos da Stripe sobre a assinatura", () => {
  function webhook(type: string, object: Row, stripe: Row = {}) {
    const updates: Array<{ row: Row; filter: [string, unknown] }> = [];
    const provisionClient = vi.fn().mockResolvedValue({ userId: "u1", created: false });
    const { handler } = run("supabase/functions/payments-webhook/index.ts", {
      createClient: () => ({ from: (table: string) => ({
        insert: async () => ({ error: null }),
        update: (row: Row) => ({ eq: async (key: string, value: unknown) => {
          if (table === "subscriptions") updates.push({ row, filter: [key, value] });
          return { error: null };
        } }),
      }) }),
      catalogEnvironment: () => "production",
      isBillingEnabled: () => true,
      verifyWebhook: async () => ({ id: "evt_1", type, livemode: true, data: { object } }),
      provisionClient,
      createStripeClient: () => stripe,
    });
    const send = () => handler!(new Request("https://example.test/webhook?env=live", { method: "POST" }));
    return { send, updates, provisionClient };
  }

  const start = 1_800_000_000;
  const stripeSubscription = (patch: Row = {}) => ({
    id: "sub_1", status: "active", customer: "cus_1", cancel_at_period_end: false, canceled_at: null,
    items: { data: [{ current_period_start: start, current_period_end: start + 30 * DAY, price: { id: "price_1", product: "prod_1", recurring: { interval: "month" } } }] },
    ...patch,
  });

  it("renovação automática: o período pago avança e a assinatura segue ativa", async () => {
    const renewed = stripeSubscription();
    renewed.items.data[0].current_period_start = start + 30 * DAY;
    renewed.items.data[0].current_period_end = start + 60 * DAY;
    const { send, updates } = webhook("customer.subscription.updated", renewed);
    expect((await send()).status).toBe(200);
    expect(updates).toHaveLength(1);
    expect(updates[0].filter).toEqual(["stripe_subscription_id", "sub_1"]);
    expect(updates[0].row).toMatchObject({
      status: "active", cancel_at_period_end: false, billing_period: "mensal",
      current_period_start: at(start + 30 * DAY), current_period_end: at(start + 60 * DAY),
    });
  });

  it("cancelamento agendado: continua ativa até o fim do período pago", async () => {
    const { send, updates } = webhook("customer.subscription.updated", stripeSubscription({ cancel_at_period_end: true }));
    await send();
    expect(updates[0].row).toMatchObject({ status: "active", cancel_at_period_end: true, current_period_end: at(start + 30 * DAY) });
  });

  it("fim do período pago após o cancelamento: a assinatura é encerrada", async () => {
    const { send, updates } = webhook("customer.subscription.deleted", stripeSubscription({ status: "canceled" }));
    await send();
    expect(updates[0].row).toMatchObject({ status: "cancelled" });
    expect(updates[0].filter).toEqual(["stripe_subscription_id", "sub_1"]);
  });

  const session = {
    id: "cs_1", payment_status: "paid", subscription: "sub_1", customer: "cus_1",
    customer_details: { email: "cliente@example.test" }, metadata: { planCode: "diesel_31_100_mensal" },
  };

  it("nova assinatura já entra com o período pago informado pela Stripe", async () => {
    const { send, provisionClient } = webhook("checkout.session.completed", session, {
      subscriptions: { retrieve: async () => stripeSubscription() },
    });
    expect((await send()).status).toBe(200);
    expect(provisionClient.mock.calls[0][0]).toMatchObject({
      planCode: "diesel_31_100_mensal", stripeSubscriptionId: "sub_1", status: "active", billingPeriod: "mensal",
      currentPeriodStart: at(start), currentPeriodEnd: at(start + 30 * DAY),
    });
    expect(provisionClient.mock.calls[0][0]).not.toHaveProperty("oneTimeAccess");
  });

  it("na troca de faixa, a assinatura anterior é encerrada de imediato na Stripe", async () => {
    const cancel = vi.fn(async () => ({}));
    const { send, provisionClient } = webhook("checkout.session.completed", session, {
      subscriptions: { retrieve: async () => stripeSubscription(), cancel },
    });
    await send();
    await provisionClient.mock.calls[0][0].cancelStripeSubscription("sub_antiga");
    expect(cancel).toHaveBeenCalledWith("sub_antiga");
  });

  it("assinatura anterior já encerrada não é cancelada de novo", async () => {
    const cancel = vi.fn(async () => ({}));
    const { send, provisionClient } = webhook("checkout.session.completed", session, {
      subscriptions: { retrieve: async () => stripeSubscription({ status: "canceled" }), cancel },
    });
    await send();
    await provisionClient.mock.calls[0][0].cancelStripeSubscription("sub_antiga");
    expect(cancel).not.toHaveBeenCalled();
  });
});

describe("cancelamento pelo cliente", () => {
  const start = 1_800_000_000;
  function cancelFn(subscription: Row | null, user: Row | null = { id: "u1" }) {
    const updates: Array<{ row: Row; filter: [string, unknown] }> = [];
    const filters: Array<[string, unknown]> = [];
    const update = vi.fn(async () => ({ id: "sub_1", items: { data: [{ current_period_end: start + 30 * DAY }] } }));
    const cancel = vi.fn();
    const stripeClient = vi.fn(() => ({ subscriptions: { update, cancel } }));
    const { handler } = run("supabase/functions/cancel-subscription/index.ts", {
      corsHeaders: {},
      createStripeClient: stripeClient,
      createClient: () => ({
        auth: { getUser: async () => ({ data: { user } }) },
        from: () => ({
          select: () => ({ eq: (key: string, value: unknown) => { filters.push([key, value]); return { limit: () => ({ maybeSingle: async () => ({ data: subscription, error: null }) }) }; } }),
          update: (row: Row) => ({ eq: async (key: string, value: unknown) => { updates.push({ row, filter: [key, value] }); return { error: null }; } }),
        }),
      }),
    });
    const send = (auth = true) => handler!(new Request("https://example.test/cancel", {
      method: "POST", headers: auth ? { Authorization: "Bearer token-do-cliente" } : {},
    }));
    return { send, update, cancel, stripeClient, updates, filters };
  }

  const active = { id: "row", status: "active", environment: "production", stripe_subscription_id: "sub_1", cancel_at_period_end: false, current_period_end: at(start + 30 * DAY) };

  it("para a renovação e mantém o acesso até o fim do período pago", async () => {
    const { send, update, cancel, stripeClient, updates, filters } = cancelFn(active);
    const response = await send();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ cancelAtPeriodEnd: true, accessUntil: at(start + 30 * DAY) });
    expect(filters).toEqual([["user_id", "u1"]]); // só a assinatura de quem pediu
    expect(stripeClient).toHaveBeenCalledWith("live");
    expect(update).toHaveBeenCalledWith("sub_1", { cancel_at_period_end: true });
    expect(cancel).not.toHaveBeenCalled(); // nunca encerra de imediato
    expect(updates).toHaveLength(1);
    expect(updates[0].row).toEqual({ cancel_at_period_end: true, current_period_end: at(start + 30 * DAY) });
    expect(updates[0].row).not.toHaveProperty("status"); // continua ativa
  });

  it("assinatura de teste é cancelada na conta de teste", async () => {
    const { send, stripeClient } = cancelFn({ ...active, environment: "test" });
    await send();
    expect(stripeClient).toHaveBeenCalledWith("sandbox");
  });

  it("pedido repetido não chama a Stripe de novo", async () => {
    const { send, update } = cancelFn({ ...active, cancel_at_period_end: true });
    expect((await send()).status).toBe(200);
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    ["sem assinatura", null],
    ["assinatura sem cobrança automática", { ...active, stripe_subscription_id: null }],
    ["assinatura já encerrada", { ...active, status: "cancelled" }],
  ])("%s: nada a cancelar", async (_name, subscription) => {
    const { send, update } = cancelFn(subscription);
    expect((await send()).status).toBe(409);
    expect(update).not.toHaveBeenCalled();
  });

  it("sem sessão do cliente, é recusado", async () => {
    const withoutHeader = cancelFn(active);
    expect((await withoutHeader.send(false)).status).toBe(401);
    const invalidUser = cancelFn(active, null);
    expect((await invalidUser.send()).status).toBe(401);
    expect(invalidUser.update).not.toHaveBeenCalled();
  });
});

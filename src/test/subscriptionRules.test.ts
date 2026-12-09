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

describe("contratos recorrentes independentes", () => {
  function provision() {
    const contracts = new Map<string, Row>();
    const edits: Array<{ table: string; row: Row }> = [];
    const from = (table: string) => {
      const filters = new Map<string, unknown>();
      const select = {
        eq: (key: string, value: unknown) => { filters.set(key, value); return select; },
        single: async () => ({ data: contracts.get(`${filters.get("environment")}:${filters.get("stripe_subscription_id")}`) ?? null, error: null }),
      };
      return {
        select: () => table === "user_roles"
          ? { eq: async () => ({ data: [{ role: "client" }], error: null }) }
          : select,
        upsert: async (row: Row) => {
          if (table === "subscriptions") {
            const key = `${row.environment}:${row.stripe_subscription_id}`;
            if (!contracts.has(key)) contracts.set(key, row);
          }
          return { error: null };
        },
        update: (row: Row) => ({ eq: async () => { edits.push({ table, row }); return { error: null }; } }),
      };
    };
    const client = { from, rpc: async () => ({ data: false, error: null }), auth: {
      admin: { listUsers: async () => ({ data: { users: [{ id: "u1", email: "cliente@example.test" }] }, error: null }) },
    } };
    const { exports } = run("supabase/functions/_shared/provisionClient.ts", { createClient: () => client });
    const buy = (planCode: string, stripeSubscriptionId: string, environment = "production") =>
      exports.provisionClient({ email: "cliente@example.test", planCode, environment, stripeSubscriptionId });
    return { buy, contracts, edits };
  }

  it("Diesel e News coexistem; contratos Test e Live não se sobrepõem", async () => {
    const { buy, contracts, edits } = provision();
    await buy("diesel_1_30_mensal", "sub_diesel");
    await buy("news_mensal", "sub_news");
    await buy("diesel_31_100_mensal", "sub_diesel", "test");
    expect([...contracts.values()].map(x => [x.environment, x.plan_code])).toEqual([
      ["production", "diesel_1_30_mensal"], ["production", "news_mensal"], ["test", "diesel_31_100_mensal"],
    ]);
    expect(edits.filter(x => x.table === "profiles")).toEqual([]);
  });

  it("reenvio da compra não desfaz o cancelamento agendado", async () => {
    const { buy, contracts } = provision();
    await buy("diesel_1_30_mensal", "sub_diesel");
    contracts.get("production:sub_diesel")!.cancel_at_period_end = true;
    await buy("diesel_1_30_mensal", "sub_diesel");
    expect(contracts.size).toBe(1);
    expect(contracts.get("production:sub_diesel")!.cancel_at_period_end).toBe(true);
  });

  it("o mesmo identificador Stripe não pode mudar de produto no provisionamento", async () => {
    const { buy, contracts } = provision();
    await buy("diesel_1_30_mensal", "sub_diesel");
    await expect(buy("news_mensal", "sub_diesel")).rejects.toThrow("Identidade do contrato");
    expect(contracts.get("production:sub_diesel")!.plan_code).toBe("diesel_1_30_mensal");
  });
});

describe("avisos da Stripe sobre a assinatura", () => {
  function webhook(type: string, object: Row, stripe: Row = {}) {
    const updates: Array<{ row: Row; filters: Array<[string, unknown]> }> = [];
    const deletes: Array<Array<[string, unknown]>> = [];
    const provisionClient = vi.fn().mockResolvedValue({ userId: "u1", created: false });
    function operation() {
      const filters: Array<[string, unknown]> = [];
      const query = {
        eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
        neq: (key: string, value: unknown) => { filters.push([`not:${key}`, value]); return query; },
        then: (resolve: (value: unknown) => void) => resolve({ error: null }),
      };
      return { filters, query };
    }
    const fallbackStripe = { subscriptions: { retrieve: async () => object } };
    const { handler } = run("supabase/functions/payments-webhook/index.ts", {
      createClient: () => ({ from: (table: string) => ({
        insert: async () => ({ error: null }),
        update: (row: Row) => {
          const { filters, query } = operation();
          if (table === "subscriptions") updates.push({ row, filters });
          return query;
        },
        delete: () => {
          const { filters, query } = operation();
          deletes.push(filters);
          return query;
        },
      }) }),
      catalogEnvironment: () => "production",
      isBillingEnabled: () => true,
      verifyWebhook: async () => ({ id: "evt_1", type, livemode: true, data: { object } }),
      provisionClient,
      createStripeClient: () => ({ ...fallbackStripe, ...stripe }),
    });
    const send = () => handler!(new Request("https://example.test/webhook?env=live", { method: "POST" }));
    return { send, updates, deletes, provisionClient };
  }

  const start = 1_800_000_000;
  const stripeSubscription = (patch: Row = {}) => ({
    // A Stripe sempre devolve livemode; o webhook (retrieveScopedSubscription)
    // exige livemode === true aqui, porque o dublê usa env=live.
    // Sem ele, undefined !== true derrubava o webhook com 500.
    id: "sub_1", status: "active", customer: "cus_1", livemode: true, cancel_at_period_end: false, canceled_at: null,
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
    expect(updates[0].filters).toEqual([
      ["environment", "production"], ["stripe_subscription_id", "sub_1"], ["not:status", "cancelled"],
    ]);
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
    expect(updates[0].filters).toEqual([
      ["environment", "production"], ["stripe_subscription_id", "sub_1"], ["not:status", "cancelled"],
    ]);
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

  it("compra confirmada libera somente a reserva vinculada depois de provisionar", async () => {
    const metadata = { ...session.metadata, accountUserId: "u1", checkoutHoldId: "hold1" };
    const { send, deletes, provisionClient } = webhook("checkout.session.completed", { ...session, metadata }, {
      subscriptions: { retrieve: async () => stripeSubscription() },
    });
    expect((await send()).status).toBe(200);
    expect(provisionClient.mock.calls[0][0]).toMatchObject({ accountUserId: "u1" });
    expect(deletes).toEqual([[["id", "hold1"], ["user_id", "u1"], ["environment", "production"]]]);
  });

  it("pagamento pendente não libera a reserva e não provisiona", async () => {
    const { send, deletes, provisionClient } = webhook("checkout.session.completed", {
      ...session, payment_status: "unpaid", metadata: { ...session.metadata, accountUserId: "u1", checkoutHoldId: "hold1" },
    });
    expect((await send()).status).toBe(200);
    expect(provisionClient).not.toHaveBeenCalled();
    expect(deletes).toEqual([]);
  });

  it("expiração confirmada libera apenas a reserva exata e não cria acesso", async () => {
    const { send, deletes, provisionClient } = webhook("checkout.session.expired", {
      metadata: { accountUserId: "u1", checkoutHoldId: "hold1" },
    });
    expect((await send()).status).toBe(200);
    expect(provisionClient).not.toHaveBeenCalled();
    expect(deletes).toEqual([[["id", "hold1"], ["user_id", "u1"], ["environment", "production"]]]);
  });

  it("não cria acesso recorrente nem libera reserva se não puder consultar a Stripe", async () => {
    const { send, deletes, provisionClient } = webhook("checkout.session.completed", session, {
      subscriptions: { retrieve: async () => { throw new Error("indisponível"); } },
    });
    expect((await send()).status).toBe(500);
    expect(provisionClient).not.toHaveBeenCalled();
    expect(deletes).toEqual([]);
  });
});

describe("cancelamento pelo cliente", () => {
  const start = 1_800_000_000;
  function cancelFn(subscription: Row | null, user: Row | null = { id: "u1" }) {
    const updates: Array<{ row: Row; filters: Array<[string, unknown]> }> = [];
    const filters: Array<[string, unknown]> = [];
    const update = vi.fn(async () => ({ id: "sub_1", items: { data: [{ current_period_end: start + 30 * DAY }] } }));
    const cancel = vi.fn();
    const stripeClient = vi.fn(() => ({ subscriptions: { update, cancel } }));
    const ownId = "01966e24-468c-7301-8a54-3a17598eb000";
    const selectQuery = {
      eq: (key: string, value: unknown) => { filters.push([key, value]); return selectQuery; },
      maybeSingle: async () => ({
        data: filters.some(([key, value]) => key === "id" && value === ownId) ? subscription : null,
        error: null,
      }),
    };
    const { handler } = run("supabase/functions/cancel-subscription/index.ts", {
      corsHeaders: {},
      createStripeClient: stripeClient,
      createClient: () => ({
        auth: { getUser: async () => ({ data: { user } }) },
        from: () => ({
          select: () => selectQuery,
          update: (row: Row) => {
            const filters: Array<[string, unknown]> = [];
            const query = {
              eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
              then: (resolve: (value: unknown) => void) => resolve({ error: null }),
            };
            updates.push({ row, filters });
            return query;
          },
        }),
      }),
    });
    const send = (auth = true, subscriptionId = ownId) => handler!(new Request("https://example.test/cancel", {
      method: "POST", headers: auth ? { Authorization: "Bearer token-do-cliente" } : {},
      body: JSON.stringify({ subscriptionId }),
    }));
    return { send, update, cancel, stripeClient, updates, filters };
  }

  const active = { id: "row", status: "active", environment: "production", stripe_subscription_id: "sub_1", cancel_at_period_end: false, current_period_end: at(start + 30 * DAY) };

  it("para a renovação e mantém o acesso até o fim do período pago", async () => {
    const { send, update, cancel, stripeClient, updates, filters } = cancelFn(active);
    const response = await send();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ cancelAtPeriodEnd: true, accessUntil: at(start + 30 * DAY) });
    expect(filters).toEqual([["user_id", "u1"], ["id", "01966e24-468c-7301-8a54-3a17598eb000"]]);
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

  it("UUID de outro contrato não chama a Stripe", async () => {
    const { send, update } = cancelFn(active);
    expect((await send(true, "01966e24-468c-7301-8a54-3a17598eb001")).status).toBe(409);
    expect(update).not.toHaveBeenCalled();
  });

  it("sem contrato selecionado não tenta o primeiro da conta", async () => {
    const { send, update } = cancelFn(active);
    expect((await send(true, "")).status).toBe(400);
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

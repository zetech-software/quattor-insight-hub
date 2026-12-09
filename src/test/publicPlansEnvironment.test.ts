import { readFileSync } from "node:fs";
import { Script, createContext } from "node:vm";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
import { fetchPublicPlans, isSinglePurchase } from "@/lib/subscriptionPlans";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("catalog request environment", () => {
  it.each([[true, "production"], [false, "test"]] as const)("PROD=%s requests %s", async (prod, environment) => {
    vi.stubEnv("PROD", prod);
    invoke.mockResolvedValue({ data: { plans: [], environment, billingReady: false }, error: null });
    await fetchPublicPlans();
    expect(invoke).toHaveBeenCalledWith(`public-plans?env=${environment}`, { method: "GET" });
  });
});

describe("catalog billing labels", () => {
  it("only explicit purchase mode displays payment as one-time", () => {
    expect(isSinglePurchase({ payment_mode: "payment" })).toBe(true);
    expect(isSinglePurchase({ payment_mode: "subscription" })).toBe(false);
    expect(isSinglePurchase({})).toBe(false);
  });
});

describe("public catalog handler environments", () => {
  it.each([
    ["production", "production"], ["live", "production"],
    ["test", "test"], ["sandbox", "test"], ["", "test"],
  ])("env=%s reads only active %s plans", async (input, expected) => {
    let handler: ((req: Request) => Promise<Response>) | undefined;
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [], error: null }) };
    const output = ts.transpileModule(readFileSync("supabase/functions/public-plans/index.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Script(output).runInContext(createContext({
      exports: {}, Request, Response, URL, console,
      require: () => ({ createClient: () => ({ from: () => query }), corsHeaders: {}, isCheckoutEnabled: () => false }),
      Deno: { serve: (fn: typeof handler) => { handler = fn; }, env: { get: () => "local-test-double" } },
    }));
    if (!handler) throw new Error("Handler not registered");
    const response = await handler(new Request(`https://example.test/public-plans${input ? `?env=${input}` : ""}`));
    expect(response.status).toBe(200);
    expect((await response.json()).environment).toBe(expected);
    expect(query.select).toHaveBeenCalledWith(expect.stringContaining("payment_mode"));
    expect(query.select.mock.calls[0][0]).not.toContain("stripe_price_id");
    expect(query.eq).toHaveBeenCalledWith("environment", expected);
    expect(query.eq).toHaveBeenCalledWith("is_active", true);
  });
});
it.each([
  ["POST", "?env=production", 405],
  ["GET", "?env=unknown", 400],
])("rejeita requisição %s %s antes de consultar o banco", async (method, suffix, status) => {
  let handler: ((req: Request) => Promise<Response>) | undefined;
  const createClient = vi.fn();
  const output = ts.transpileModule(readFileSync("supabase/functions/public-plans/index.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Script(output).runInContext(createContext({
    exports: {}, Request, Response, URL, console,
    require: () => ({ createClient, corsHeaders: {} }),
    Deno: { serve: (fn: typeof handler) => { handler = fn; }, env: { get: () => "fixture" } },
  }));
  if (!handler) throw new Error("Handler não registrado");
  expect((await handler(new Request(`https://example.test/public-plans${suffix}`, { method }))).status).toBe(status);
  expect(createClient).not.toHaveBeenCalled();
});

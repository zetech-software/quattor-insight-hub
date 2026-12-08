import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { describe, expect, it } from "vitest";

// Run with SECURITY_RLS_INTEGRATION=1 after creating a temporary test user
// through lovable auth-session --create-test-user. Never use a customer session.
const enabled = process.env.SECURITY_RLS_INTEGRATION === "1";

describe.skipIf(!enabled)("subscription plan access against the database", () => {
  function connection() {
    const env = Object.fromEntries(
      readFileSync(".env", "utf8").split("\n").filter((line) => line.includes("="))
        .map((line) => {
          const separator = line.indexOf("=");
          return [line.slice(0, separator), line.slice(separator + 1).replace(/^"|"$/g, "")];
        }),
    );
    const session = JSON.parse(readFileSync(`${homedir()}/.cache/lovable-auth/session.json`, "utf8"));
    if (!session.email?.startsWith("agent-test+")) throw new Error("A temporary test account is required");
    return {
      url: env.VITE_SUPABASE_URL,
      headers: { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session.access_token}` },
    };
  }

  it("a signed-in customer without contracts cannot read unrelated plans", async () => {
    const { url, headers } = connection();
    const subscriptions = await fetch(`${url}/rest/v1/subscriptions?select=id`, { headers });
    expect(subscriptions.status).toBe(200);
    expect(await subscriptions.json()).toEqual([]);
    const plans = await fetch(`${url}/rest/v1/subscription_plans?select=code`, { headers });
    expect(plans.status).toBe(200);
    expect(await plans.json()).toEqual([]);
  });

  it("the public commercial catalog still returns active offers without payment provider identifiers", async () => {
    const { url, headers } = connection();
    const response = await fetch(`${url}/functions/v1/public-plans?env=test`, { headers });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.plans.length).toBeGreaterThan(0);
    for (const plan of body.plans) {
      expect(plan).not.toHaveProperty("stripe_price_id");
      expect(plan).not.toHaveProperty("stripe_product_id");
    }
  });
});
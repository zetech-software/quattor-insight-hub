import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { describe, expect, it } from "vitest";

// Run with SECURITY_RLS_INTEGRATION=1 while signed in as a temporary test
// account (email agent-test+...). Never use a customer session.
// CONTENT_ACCESS_PLANS=<plan_code,...> names the plans the test user was granted,
// with CONTENT_ACCESS_EXPECTED=<n> active items; without them the user must see nothing.
const enabled = process.env.SECURITY_RLS_INTEGRATION === "1";
const grantedPlans = (process.env.CONTENT_ACCESS_PLANS ?? "").split(",").filter(Boolean);
const expected = Number(process.env.CONTENT_ACCESS_EXPECTED ?? 0);

describe.skipIf(!enabled)("paid content access against the database", () => {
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
      headers: {
        apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
    };
  }

  it("a customer only lists content of plans paid and still valid", async () => {
    const { url, headers } = connection();
    const response = await fetch(`${url}/rest/v1/content_items?select=plan_code,is_active`, { headers });
    expect(response.status).toBe(200);
    const rows: { plan_code: string; is_active: boolean }[] = await response.json();
    expect(rows).toHaveLength(grantedPlans.length ? expected : 0);
    for (const row of rows) {
      expect(grantedPlans).toContain(row.plan_code);
      expect(row.is_active).toBe(true);
    }
  });

  it("a customer cannot register content", async () => {
    const { url, headers } = connection();
    const response = await fetch(`${url}/rest/v1/content_items`, {
      method: "POST",
      headers,
      body: JSON.stringify({ title: "x", plan_code: "news_mensal", file_url: "https://example.com/x" }),
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
  });

  it("a customer cannot upload to or list the private content storage", async () => {
    const { url, headers } = connection();
    const upload = await fetch(`${url}/storage/v1/object/paid-content/agent-test/x.txt`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "text/plain" },
      body: "x",
    });
    expect(upload.status).toBeGreaterThanOrEqual(400);
    if (grantedPlans.length) return; // an entitled customer may see the files of the plans paid
    const list = await fetch(`${url}/storage/v1/object/list/paid-content`, {
      method: "POST",
      headers,
      body: JSON.stringify({ prefix: "", limit: 100 }),
    });
    expect(list.ok ? await list.json() : []).toEqual([]);
  });
});

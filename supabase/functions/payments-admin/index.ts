import { createClient } from "npm:@supabase/supabase-js@2";
import { billingEnvironment, canProcessBilling, catalogEnvironment, createStripeClient } from "../_shared/stripe.ts";
import { reconcileContract } from "../_shared/stripeContracts.ts";
import { adminClient } from "../_shared/provisionClient.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: corsHeaders });

/**
 * Monitoramento de pagamentos (somente Dono).
 *  - `events`: últimos eventos com situação, tentativas e erro, com contagem por situação.
 *  - `sync`: relê cada assinatura na Stripe e corrige o contrato local (reprocessamento
 *    sem depender de reenvio do provedor). Compras avulsas não mudam fora de estorno.
 * Nenhuma cobrança, alteração de preço ou cancelamento é feito aqui.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return json({ error: "Não autorizado" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;
    const caller = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: { user } } = await caller.auth.getUser(token);
    if (!user) return json({ error: "Não autorizado" }, 401);
    const ready = await caller.rpc("is_account_ready");
    if (ready.error || ready.data !== true) return json({ error: "Acesso indisponível para esta conta." }, 403);
    const { data: roles } = await caller.from("user_roles").select("role").eq("user_id", user.id);
    if (!roles?.some((r: { role: string }) => r.role === "admin")) {
      return json({ error: "Esta ação é permitida somente ao administrador." }, 403);
    }

    const db = adminClient();
    const environment = catalogEnvironment(billingEnvironment());
    const body = await req.json().catch(() => ({}));

    if (body.action === "events") {
      const { data, error } = await db.from("payment_events")
        .select("event_id, event_type, environment, status, attempts, error, received_at, processed_at")
        .order("received_at", { ascending: false }).limit(200);
      if (error) throw error;
      const counts: Record<string, number> = {};
      for (const e of data ?? []) counts[e.status] = (counts[e.status] ?? 0) + 1;
      return json({ events: data ?? [], counts });
    }

    if (body.action === "sync") {
      if (!canProcessBilling(billingEnvironment())) return json({ error: "Cobrança ainda não homologada." }, 503);
      const stripe = createStripeClient(billingEnvironment());
      const { data: contracts, error } = await db.from("stripe_contracts")
        .select("object_id").eq("environment", environment).eq("mode", "subscription");
      if (error) throw error;
      const failures: { object_id: string; reason: string }[] = [];
      let synced = 0;
      for (const c of contracts ?? []) {
        try {
          const contract = await reconcileContract(db, stripe, environment, { id: c.object_id, mode: "subscription" });
          if (contract) {
            const { error: updateError } = await db.from("stripe_contracts").update({
              status: contract.status, access_until: contract.access_until,
              cancel_at_period_end: contract.cancel_at_period_end, updated_at: new Date().toISOString(),
            }).eq("environment", environment).eq("object_id", c.object_id);
            if (updateError) throw updateError;
          }
          synced++;
        } catch (e) {
          failures.push({ object_id: c.object_id, reason: (e as { code?: string }).code ?? "reconciliation_failed" });
        }
      }
      console.log("stripe contracts sync", environment, "synced", synced, "failures", failures.length);
      return json({ synced, failures });
    }

    return json({ error: "Ação não reconhecida" }, 400);
  } catch (error) {
    console.error("payments-admin failed", (error as { code?: string }).code ?? "unexpected");
    return json({ error: "Não foi possível concluir a operação." }, 500);
  }
});

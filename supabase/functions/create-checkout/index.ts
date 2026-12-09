import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import {
  type StripeEnv,
  catalogEnvironment,
  createStripeClient,
  isCheckoutEnabled,
} from "../_shared/stripe.ts";

// Endereço fixo de retorno: nunca vem do navegador.
const RETURN_URL = "https://quattor-insight-hub.lovable.app/assinatura";

// Só falhas de validação determinísticas, antes de iniciar a criação, permitem
// liberar a reserva. Não trate timeout, conflito, recurso ausente, autenticação
// ou indisponibilidade como prova de que não existe uma sessão.
function rejectedBeforeCreation(error: unknown): boolean {
  const stripeError = error as { type?: string; statusCode?: number; code?: string } | null;
  return stripeError?.type === "StripeInvalidRequestError" &&
    stripeError.statusCode === 400 &&
    (stripeError.code === "parameter_missing" || stripeError.code === "parameter_unknown");
}

/**
 * Checkout Stripe condicionado à homologação.
 * O navegador envia apenas o código interno do plano; preço, produto e ambiente
 * vêm sempre do catálogo no servidor. A chave do provedor nunca sai daqui.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const body = await req.json().catch(() => ({}));
    const planCode = typeof body.planCode === "string" ? body.planCode : "";
    if (body.environment !== undefined && body.environment !== "live" && body.environment !== "sandbox") {
      return json({ error: "Ambiente de checkout inválido." }, 400);
    }
    const environment: StripeEnv = body.environment === "live" ? "live" : "sandbox";

    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(planCode)) {
      return json({ error: "Plano inválido." }, 400);
    }

    const backendUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!backendUrl || !serviceKey) return json({ error: "Não foi possível validar o plano." }, 500);
    const supabase = createClient(backendUrl, serviceKey);

    const { data: plan, error } = await supabase
      .from("subscription_plans")
      .select("code, name, stripe_price_id, environment, is_active, payment_mode")
      .eq("code", planCode)
      .eq("environment", catalogEnvironment(environment))
      .maybeSingle();

    if (error) {
      console.error("plan lookup failed:", error.code ?? "", error.message ?? "");
      return json({ error: "Não foi possível validar o plano." }, 500);
    }
    if (!plan || !plan.is_active) {
      return json({ error: "Plano indisponível." }, 404);
    }
    if (plan.environment !== catalogEnvironment(environment)) {
      return json({ error: "Plano indisponível neste ambiente." }, 409);
    }

    if (!isCheckoutEnabled(environment)) {
      return json(
        {
          error: "Cobrança ainda não homologada.",
          reason: "billing_disabled",
        },
        503,
      );
    }

    if (plan.payment_mode !== "payment" && plan.payment_mode !== "subscription") {
      return json({ error: "Modo de cobrança não configurado." }, 409);
    }

    if (!plan.stripe_price_id) {
      return json({ error: "Plano sem preço configurado." }, 409);
    }

    const stripe = createStripeClient(environment);
    let recurring: { userId: string; email: string; holdId: string; expiresAt: number } | null = null;
    if (plan.payment_mode !== "payment") {
      // O e-mail digitado numa sessão pública da Stripe não autentica uma
      // conta do app. Exigir login ANTES de emitir um Checkout recorrente
      // permite reservar a família e impedir que duas sessões cobrem Diesel.
      const authorization = req.headers.get("Authorization");
      const publicKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
      if (!authorization || !publicKey) {
        return json({ error: "Entre na sua conta para assinar.", code: "RECURRING_LOGIN_REQUIRED" }, 401);
      }
      const caller = createClient(backendUrl, publicKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data: { user }, error: authError } = await caller.auth.getUser();
      if (authError || !user?.email || !user.email_confirmed_at) {
        return json({ error: "Entre com seu e-mail confirmado para assinar.", code: "RECURRING_LOGIN_REQUIRED" }, 401);
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles").select("is_active, must_change_password").eq("user_id", user.id).maybeSingle();
      const { data: roles, error: roleError } = await supabase
        .from("user_roles").select("role").eq("user_id", user.id);
      const { data: pendingStaff, error: pendingError } = await supabase.rpc(
        "is_pending_staff_invitation", { _user_id: user.id },
      );
      if (profileError || roleError || pendingError) throw new Error("Não foi possível verificar a conta.");
      if (pendingStaff === true || profile?.is_active !== true || profile.must_change_password === true || !roles || roles.length !== 1 || roles[0].role !== "client") {
        return json({ error: "Use uma conta ativa de cliente para assinar.", code: "RECURRING_CLIENT_REQUIRED" }, 403);
      }

      const { data: holdId, error: reserveError } = await supabase.rpc("reserve_recurring_checkout", {
        _user_id: user.id,
        _environment: catalogEnvironment(environment),
        _plan_code: plan.code,
      });
      if (reserveError) throw new Error("Não foi possível reservar o Checkout.");
      if (typeof holdId !== "string") {
        return json({
          error: "Já existe uma assinatura desta linha ou um pagamento em andamento. Consulte seu Perfil.",
          code: "RECURRING_CONTRACT_EXISTS_OR_PENDING",
        }, 409);
      }
      recurring = { userId: user.id, email: user.email, holdId, expiresAt: Math.floor(Date.now() / 1000) + 32 * 60 };
    }

    // O prazo do Checkout fica abaixo dos 35 minutos da reserva. Não
    // liberar prematuramente a reserva caso a Stripe timeout após aceitar
    // a criação da sessão.
    const createSession = () => stripe.checkout.sessions.create({
      line_items: [{ price: plan.stripe_price_id, quantity: 1 }],
      mode: plan.payment_mode === "payment" ? "payment" : "subscription",
      success_url: `${RETURN_URL}?checkout=sucesso`,
      cancel_url: `${RETURN_URL}?checkout=cancelado`,
      ...(recurring ? {
        customer_email: recurring.email,
        expires_at: recurring.expiresAt,
        subscription_data: { metadata: { planCode: plan.code, accountUserId: recurring.userId } },
      } : {}),
      metadata: recurring ? {
        planCode: plan.code,
        accountUserId: recurring.userId,
        checkoutHoldId: recurring.holdId,
      } : { planCode: plan.code },
    }, recurring ? { idempotencyKey: `qu4ttuor-recurring-${recurring.holdId}` } : undefined);

    let session: Awaited<ReturnType<typeof createSession>>;
    try {
      session = await createSession();
    } catch (err) {
      if (recurring && rejectedBeforeCreation(err)) {
        const { error: releaseError } = await supabase
          .from("recurring_checkout_holds")
          .delete()
          .eq("id", recurring.holdId)
          .eq("user_id", recurring.userId)
          .eq("environment", catalogEnvironment(environment));
        if (releaseError) console.error("checkout hold release failed:", releaseError.code ?? "");
      }
      throw err;
    }

    if (!session?.url) {
      console.error("create-checkout error: session without url");
      return json({ error: "Não foi possível iniciar o pagamento." }, 500);
    }

    return json({ url: session.url });
  } catch (e) {
    console.error("create-checkout error:", (e as Error).message);
    return json({ error: "Não foi possível iniciar o pagamento." }, 500);
  }
});

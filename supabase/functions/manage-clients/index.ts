import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Não autorizado" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey =
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
      Deno.env.get("SUPABASE_ANON_KEY")!;

    // Verify caller identity
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) return json({ error: "Não autorizado" }, 401);

    // Permissão do chamador: admin, gestão (manager) ou suporte
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerRoles } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.id);

    const roles = (callerRoles ?? []).map((r: { role: string }) => r.role);
    const isAdmin = roles.includes("admin");
    const isManager = roles.includes("manager");
    const isSupport = roles.includes("support");
    const isTech = roles.includes("tech");
    if (!isAdmin && !isManager && !isSupport && !isTech) {
      return json({ error: "Acesso restrito a administradores" }, 403);
    }

    // Quem não é admin só age sobre contas de cliente (sem nenhum papel de equipe)
    const isClientAccount = async (userId: string) => {
      const { data } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);
      const targetRoles = (data ?? []).map((r: { role: string }) => r.role);
      const hasStaffRole = targetRoles.some((r) => ["admin", "manager", "support", "tech"].includes(r));
      return targetRoles.includes("client") && !hasStaffRole;
    };

    const body = await req.json();
    const { action } = body;

    if (action === "toggle-active" || action === "update-subscription") {
      if (typeof body.userId !== "string" || !body.userId) return json({ error: "userId é obrigatório" }, 400);
      const { data, error } = await adminClient.rpc("is_pending_staff_invitation", { _user_id: body.userId });
      if (error) return json({ error: "Não foi possível verificar a conta." }, 500);
      if (data === true) return json({ error: "A conta ainda precisa concluir o primeiro acesso." }, 409);
    }

    if (isTech) {
      const { data: profile } = await adminClient.from("profiles")
        .select("is_active, must_change_password").eq("user_id", caller.id).maybeSingle();
      if (action !== "client-details" || !profile?.is_active || profile.must_change_password) {
        return json({ error: "A Equipe Técnica tem acesso somente de consulta." }, 403);
      }
    }

    // === INVITE CLIENT ===
    if (action === "invite") {
      const { email, fullName, companyName } = body;
      if (!email || !fullName) return json({ error: "Email e nome são obrigatórios" }, 400);

      const origin = req.headers.get("origin");
      // Convite oficial: cria a conta E envia o e-mail para o cliente definir a própria senha.
      const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
        email,
        {
          data: { full_name: fullName, company_name: companyName ?? null },
          redirectTo: origin ? `${origin}/reset-password` : undefined,
        },
      );

      if (inviteError) {
        if (inviteError.message?.includes("already been registered")) {
          return json({ error: "Este email já está cadastrado no sistema" }, 409);
        }
        console.error("invite failed:", inviteError.status ?? "", inviteError.name ?? "");
        return json(
          { error: "Não foi possível enviar o convite por e-mail. Verifique o endereço e tente novamente." },
          502,
        );
      }

      const invitedUser = invited?.user;
      if (!invitedUser) {
        return json({ error: "Não foi possível criar o cliente. Tente novamente." }, 500);
      }

      // Permissão de cliente (obrigatória).
      const { error: roleError } = await adminClient
        .from("user_roles")
        .upsert({ user_id: invitedUser.id, role: "client" }, { onConflict: "user_id,role" });

      if (roleError) {
        return json({ error: "Cliente criado, mas a permissão não pôde ser atribuída. Tente novamente." }, 500);
      }

      // Nome e empresa no perfil. O cliente define a própria senha no primeiro acesso.
      const { error: profileError } = await adminClient
        .from("profiles")
        .update({
          full_name: fullName,
          company_name: companyName ?? null,
          must_change_password: true,
        })
        .eq("user_id", invitedUser.id);

      if (profileError) {
        return json({ error: "Cliente convidado, mas os dados do perfil não foram salvos. Edite e tente novamente." }, 500);
      }

      return json({ success: true, userId: invitedUser.id });
    }


    // === TOGGLE ACTIVE STATUS ===
    if (action === "toggle-active") {
      const { userId, isActive } = body;
      if (!userId) return json({ error: "userId é obrigatório" }, 400);

      // Gestão e suporte só podem ativar/desativar contas de cliente.
      if (!isAdmin && !(await isClientAccount(userId))) {
        return json({ error: "Esta ação é permitida somente ao administrador." }, 403);
      }

      const { error } = await adminClient
        .from("profiles")
        .update({ is_active: isActive })
        .eq("user_id", userId);

      if (error) {
        console.error("toggle-active failed:", error.code ?? "", error.message ?? "");
        return json({ error: "Não foi possível alterar a situação do cliente. Tente novamente." }, 400);
      }
      return json({ success: true });
    }

    // === UPDATE SUBSCRIPTION (somente admin) ===
    if (action === "update-subscription") {
      if (!isAdmin) {
        return json({ error: "Esta ação é permitida somente ao administrador." }, 403);
      }
      const { userId, subscriptionId, planName } = body;
      if (!userId || !subscriptionId || !["Básico", "Premium"].includes(planName)) {
        return json({ error: "Selecione um plano manual e o registro correto." }, 400);
      }

      // Only a legacy manual record can change here; real billing and
      // subscription status are synchronized from Stripe by webhooks.
      const { data, error } = await adminClient
        .from("subscriptions")
        .update({ plan_name: planName })
        .eq("user_id", userId)
        .eq("id", subscriptionId)
        .is("plan_code", null)
        .is("stripe_subscription_id", null)
        .is("stripe_customer_id", null)
        .is("stripe_price_id", null)
        .is("stripe_product_id", null)
        .select("id")
        .maybeSingle();

      if (error || !data) {
        return json({ error: "A assinatura é gerenciada pela Stripe ou não está mais disponível para edição manual." }, 409);
      }

      return json({ success: true });
    }

    // === DETALHES DO CLIENTE (leitura para admin/gestão/suporte) ===
    if (action === "client-details") {
      const { userId } = body;
      if (!userId) return json({ error: "userId é obrigatório" }, 400);

      if (isTech && !(await isClientAccount(userId))) {
        return json({ error: "A Equipe Técnica só pode consultar detalhes de clientes." }, 403);
      }
      const { data, error } = await adminClient.auth.admin.getUserById(userId);
      if (error || !data?.user) {
        return json({ error: "Não foi possível carregar os dados de acesso." }, 400);
      }
      return json({
        email: data.user.email ?? null,
        lastSignInAt: data.user.last_sign_in_at ?? null,
      });
    }

    return json({ error: "Ação não reconhecida" }, 400);
  } catch (e) {
    return json({ error: e.message }, 500);
  }
});

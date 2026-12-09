import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { normalizeInvitation } from "../_shared/staffInvitation.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") return json(405, { error: "Método não permitido." });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json(401, { error: "Entre para continuar." });

  try {
    const serviceUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const publicKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;
    const callerClient = createClient(serviceUrl, publicKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await callerClient.auth.getUser();
    if (authError || !user) return json(401, { error: "Sessão inválida." });

    const values = normalizeInvitation(await req.json().catch(() => null));
    if (!values) return json(400, { error: "Informe nome, login confirmado, perfil e senha temporária forte." });

    const serviceClient = createClient(serviceUrl, serviceKey);
    const { data: preflight, error: preflightError } = await serviceClient.rpc(
      "staff_invitation_preflight",
      { _actor: user.id, _email: values.email },
    );
    if (preflightError) return json(500, { error: "Não foi possível verificar o convite." });
    if (preflight === "forbidden") {
      return json(403, { error: "Somente um proprietário ativo e com e-mail confirmado pode preparar acessos individuais." });
    }
    if (preflight === "exists") {
      return json(409, { error: "Este e-mail já tem uma conta. Use outro e-mail; nenhum acesso existente foi alterado." });
    }
    if (preflight !== "ready") return json(500, { error: "Não foi possível verificar o convite." });

    const nonce = crypto.randomUUID();

    // Provision silently. The owner verifies the recipient and reserves the login out of band. The owner
    // keeps the credential in their approved password manager. Auth receives
    // the secret, never our logs, response, metadata or audit table.
    const { data: invited, error: inviteError } = await serviceClient.auth.admin.createUser({
      email: values.email,
      password: values.temporaryPassword,
      email_confirm: true,
      user_metadata: { full_name: values.fullName },
      app_metadata: { qu4_staff_invitation_nonce: nonce },
    });
    if (inviteError || !invited?.user) {
      if (inviteError?.code === "email_exists" || inviteError?.code === "user_already_exists") {
        return json(409, { error: "Este e-mail já tem uma conta. Nenhum acesso existente foi alterado." });
      }
      return json(502, { error: "A conta não pôde ser preparada." });
    }

    if (invited.user.app_metadata?.qu4_staff_invitation_nonce !== nonce) {
      return json(409, { error: "A conta já existia. Nenhum acesso de equipe foi atribuído." });
    }

    const { error: registerError } = await serviceClient.rpc("register_staff_invitation", {
      _actor: user.id,
      _recipient: invited.user.id,
      _email: values.email,
      _full_name: values.fullName,
      _role: values.role,
      _nonce: nonce,
    });
    if (registerError) {
      return json(500, {
        error: "A conta pode existir sem acesso. Não compartilhe a credencial; confira o cadastro antes de tentar novamente.",
      });
    }

    return json(201, { success: true });
  } catch {
    return json(500, { error: "Não foi possível concluir a preparação do acesso." });
  }
});

import { createClient } from "npm:@supabase/supabase-js@2";
import { adminClient } from "../_shared/provisionClient.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: corsHeaders });

const PRIVATE_BUCKET = "course-videos";

/**
 * Entrega o vídeo de um módulo de minicurso somente para quem tem o direito de
 * acesso (compra confirmada e dentro dos 30 dias). O direito é conferido pelo
 * banco com a sessão do próprio usuário; o cliente nunca recebe o endereço
 * sem a conferência.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const code = typeof body.code === "string" ? body.code : "";
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(code)) return json({ error: "Módulo inválido." }, 400);

    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return json({ error: "Entre na sua conta para continuar." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = adminClientWithToken(supabaseUrl, anonKey, token);
    const { data: { user }, error: authError } = await userClient.auth.getUser(token);
    if (authError || !user) return json({ error: "Sessão inválida." }, 401);

    const { data: allowed, error: accessError } = await userClient.rpc("has_product_access", {
      p_product: "course", p_code: code,
    });
    if (accessError) return json({ error: "Não foi possível verificar o acesso." }, 503);
    if (!allowed) return json({ error: "Este módulo não está liberado para a sua conta." }, 403);

    const admin = adminClient();
    const { data: module, error: moduleError } = await admin.from("course_modules")
      .select("video_url, is_published").eq("code", code).maybeSingle();
    if (moduleError) throw moduleError;
    if (!module?.video_url) return json({ error: "Conteúdo do módulo ainda não disponível." }, 404);

    let videoUrl: string | null = null;
    if (/^https?:\/\//.test(module.video_url)) {
      videoUrl = module.video_url;
    } else {
      // Caminho em armazenamento privado: link temporário (1 hora).
      const { data: signed, error: signError } = await admin.storage.from(PRIVATE_BUCKET)
        .createSignedUrl(module.video_url, 3600);
      if (signError) throw signError;
      videoUrl = signed?.signedUrl ?? null;
    }
    if (!videoUrl) throw new Error("Video URL unavailable");
    return json({ videoUrl });
  } catch (error) {
    console.error("course-media failed", (error as Error).name);
    return json({ error: "Não foi possível carregar o conteúdo." }, 500);
  }
});

function adminClientWithToken(url: string, anonKey: string, token: string) {
  // Cliente com a sessão do usuário: as regras de acesso (RLS/RPC) valem para ele.
  return createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
}

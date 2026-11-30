import { createClient } from "npm:@supabase/supabase-js@2";
import { buildCalculationRecord, CalculationInputError } from "../_shared/calculationRecord.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * Salvamento de cálculo com validação no servidor (motor do PR #1) e consumo de
 * franquia pela função atômica do banco (PR #4).
 * - Só as entradas são aceitas; os resultados são recalculados aqui.
 * - A gravação e o consumo passam pela RPC com a sessão do próprio usuário, então
 *   a regra de direito, o limite do mês e o reenvio idêntico são aplicados no banco.
 */
Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token || !supabaseUrl || !anonKey) return json({ error: "Sessão inválida. Entre novamente." }, 401);
    if (token === anonKey) return json({ error: "Sessão inválida. Entre novamente." }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser(token);
    if (authError || !user) return json({ error: "Sessão inválida. Entre novamente." }, 401);

    const reader = req.body?.getReader();
    if (!reader) return json({ error: "Entradas obrigatórias." }, 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) { await reader.cancel(); return json({ error: "Dados muito extensos." }, 400); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    let payload: unknown;
    try { payload = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { return json({ error: "JSON inválido." }, 400); }

    const requestId = (payload as { requestId?: unknown })?.requestId;
    if (typeof requestId !== "string"
      || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)) {
      return json({ error: "Identificador de tentativa inválido." }, 400);
    }

    let record;
    try {
      record = buildCalculationRecord((payload as { inputs?: unknown })?.inputs
        ? { inputs: (payload as { inputs: unknown }).inputs }
        : payload, user.id);
    } catch (error) {
      if (error instanceof CalculationInputError) return json({ error: error.message }, 400);
      throw error;
    }

    const { data, error } = await userClient.rpc("save_diesel_calculation", {
      p_request_id: requestId, p_calculation: record,
    });
    if (error) {
      const message = String(error.message ?? "");
      const known = ["diesel_quota_exceeded", "diesel_access_denied", "diesel_request_payload_mismatch"]
        .find((code) => message.includes(code));
      if (known) return json({ error: known });
      console.error("save-calculation persistence failed", (error as { code?: string }).code ?? "");
      return json({ error: "Não foi possível salvar o cálculo. Tente novamente." }, 500);
    }
    return json({ id: data?.calculation_id ?? null, duplicate: data?.duplicate === true, used: data?.used ?? null }, 201);
  } catch (error) {
    console.error("save-calculation failed", error instanceof Error ? error.name : "unexpected");
    return json({ error: "Não foi possível salvar o cálculo. Tente novamente." }, 500);
  }
});

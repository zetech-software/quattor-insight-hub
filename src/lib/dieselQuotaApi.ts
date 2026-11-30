import { supabase } from "@/integrations/supabase/client";
import type { DieselUsage } from "@/lib/dieselQuota";

// Funções do banco criadas em 20261110180000_diesel_quota_and_product_rights.sql.
// Tipadas aqui até a regeneração dos tipos no ambiente de homologação.
type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = supabase.rpc.bind(supabase) as unknown as Rpc;

export async function fetchDieselUsage(): Promise<DieselUsage | null> {
  const { data, error } = await rpc("get_diesel_usage");
  return error || !data ? null : (data as DieselUsage);
}

export type SaveCalculationInputs = {
  data: string;
  numeroNF: string;
  placaCT: string;
  municipioBase: string;
  volumeNF: number;
  pesoLiquido: number;
  massaEspecifica20NF: number;
  temperaturaAmostra: number;
  densidadeAmostra: number;
  temperaturaCT: number;
  situacaoSeta: number;
};

/**
 * Envia apenas as entradas. O servidor recalcula os resultados e grava com o
 * consumo de franquia no banco. Erros de regra chegam como código conhecido.
 */
export async function saveDieselCalculation(requestId: string, inputs: SaveCalculationInputs) {
  const { data, error } = await supabase.functions.invoke<{ error?: string }>("save-calculation", {
    body: { requestId, inputs },
  });
  if (error) return { error: { message: "Não foi possível salvar o cálculo. Tente novamente." } };
  return { error: data?.error ? { message: data.error } : null };
}

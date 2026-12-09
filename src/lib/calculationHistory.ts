import { databaseClient as supabase } from "@/lib/databaseClient";
import type { Calculation } from "@/lib/calculationExport";
import type { CalculationStats } from "@/lib/calculationStats";

export const HISTORY_PAGE_SIZE = 25;
export const HISTORY_EXPORT_BATCH_SIZE = 100;
export const HISTORY_SEARCH_MAX = 100;

export type HistoryCursor = { createdAt: string; id: string };
export type HistoryPage = { rows: Calculation[]; nextCursor: HistoryCursor | null };

export function historySearch(value: string): string {
  return value.trim().slice(0, HISTORY_SEARCH_MAX);
}

export async function loadHistoryPage(
  search: string,
  limit: number,
  cursor: HistoryCursor | null,
  signal?: AbortSignal,
): Promise<HistoryPage> {
  const request = supabase.rpc("calculation_history_page", {
    p_search: historySearch(search),
    p_limit: limit,
    ...(cursor ? { p_before_created_at: cursor.createdAt, p_before_id: cursor.id } : {}),
  });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw error;
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.rows)
    || typeof data.has_more !== "boolean") {
    throw new Error("Resposta do histórico inválida.");
  }
  const rows = data.rows as unknown as Calculation[];
  const last = rows[rows.length - 1];
  if (data.has_more && (!last?.id || !last.created_at)) {
    throw new Error("Não foi possível continuar a leitura do histórico.");
  }
  return {
    rows,
    nextCursor: data.has_more && last ? { createdAt: last.created_at, id: last.id } : null,
  };
}

export async function loadHistoryStats(search: string, signal?: AbortSignal): Promise<CalculationStats> {
  const request = supabase.rpc("calculation_history_stats", { p_search: historySearch(search) });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw error;
  if (!data || typeof data !== "object" || Array.isArray(data) || typeof data.total !== "number") {
    throw new Error("Resposta do resumo inválida.");
  }
  return data as unknown as CalculationStats;
}

const csvHeader = "Data;NF;Placa CT;Volume NF;VCT;Diferença;Situação";

function csvText(value: string | null): string {
  const raw = value ?? "";
  // Valores de texto não devem virar fórmulas em leitores de planilhas.
  const safe = /^[\s\uFEFF]*[=+\-@]/u.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function csvNumber(value: number | null): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

function csvRow(row: Calculation): string {
  return [
    csvText(row.data), csvText(row.numero_nf), csvText(row.placa_ct),
    csvNumber(row.volume_nf), csvNumber(row.vct), csvNumber(row.diferenca_volume),
    csvText(row.situacao),
  ].join(";");
}

/** Busca o conjunto filtrado desde a primeira página, sem depender da página aberta. */
export async function exportHistoryCsv(
  search: string,
  signal?: AbortSignal,
  loadPage: typeof loadHistoryPage = loadHistoryPage,
): Promise<{ csv: string; rowCount: number }> {
  const filter = historySearch(search);
  const chunks = [`\uFEFF${csvHeader}\r\n`];
  const seenCursors = new Set<string>();
  let cursor: HistoryCursor | null = null;
  let rowCount = 0;

  do {
    if (signal?.aborted) throw new DOMException("Exportação cancelada.", "AbortError");
    const page = await loadPage(filter, HISTORY_EXPORT_BATCH_SIZE, cursor, signal);
    if (signal?.aborted) throw new DOMException("Exportação cancelada.", "AbortError");
    rowCount += page.rows.length;
    if (page.rows.length) chunks.push(page.rows.map(csvRow).join("\r\n"), "\r\n");
    cursor = page.nextCursor;
    if (cursor) {
      const key = `${cursor.createdAt}:${cursor.id}`;
      if (seenCursors.has(key)) throw new Error("Não foi possível percorrer todo o histórico.");
      seenCursors.add(key);
    }
  } while (cursor);

  return { csv: chunks.join(""), rowCount };
}

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Historico from "@/pages/Historico";
import { exportHistoryCsv, type HistoryCursor, type HistoryPage } from "@/lib/calculationHistory";
import type { Calculation } from "@/lib/calculationExport";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: { user: { id: "pessoa-teste" } }, role: "client" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/lib/pdfReports", () => ({ generateSingleCalculationPDF: vi.fn() }));
vi.mock("@/lib/excelReports", () => ({ generateSingleCalculationXLSX: vi.fn() }));

const time = "2026-12-01T12:00:00Z";
const row = (number: string, extra: Partial<Calculation> = {}) => ({
  id: number,
  created_at: time,
  data: "2026-11-30",
  numero_nf: `NF ${number}`,
  placa_ct: "ABC-1234",
  volume_nf: 100,
  diferenca_volume: -1.5,
  situacao: "Falta de Produto",
  ...extra,
}) as Calculation;

function openHistory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><Historico /></QueryClientProvider>);
}

beforeEach(() => rpc.mockReset());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Histórico da calculadora", () => {
  it("pagina no servidor, volta à primeira página ao filtrar e exporta desde o início do filtro", async () => {
    const createObjectURL = vi.fn(() => "blob:historico");
    const revokeObjectURL = vi.fn();
    class URLTeste extends URL {}
    Object.assign(URLTeste, { createObjectURL, revokeObjectURL });
    vi.stubGlobal("URL", URLTeste);
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    rpc.mockImplementation((name, args) => ({
      abortSignal: async () => {
        if (name === "calculation_history_stats") {
          return { data: { total: 31, faltas: 31, sobras: 0, semDiferenca: 0, volumeTotal: 3100, primeiraData: "2026-11-30", ultimaData: "2026-11-30" } };
        }
        if (args.p_limit === 100) {
          return args.p_before_id
            ? { data: { rows: [row("export-b")], has_more: false } }
            : { data: { rows: [row("export-a")], has_more: true } };
        }
        return args.p_before_id
          ? { data: { rows: [row("página 2")], has_more: false } }
          : { data: { rows: [row(args.p_search || "página 1")], has_more: true } };
      },
    }));
    openHistory();
    expect(await screen.findByText("NF página 1")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(await screen.findByText("NF página 2")).toBeVisible();
    expect(rpc).toHaveBeenCalledWith("calculation_history_page", {
      p_search: "", p_limit: 25, p_before_created_at: time, p_before_id: "página 1",
    });

    fireEvent.change(screen.getByLabelText("Buscar cálculos"), { target: { value: "  município  " } });
    expect(await screen.findByText("NF município")).toBeVisible();
    expect(screen.getByText("Página 1")).toBeVisible();
    expect(screen.getByText("Total no filtro")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(await screen.findByText("NF página 2")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Exportar todos em CSV" }));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls.filter(([, args]) => args.p_limit === 100)).toEqual([
      ["calculation_history_page", { p_search: "município", p_limit: 100 }],
      ["calculation_history_page", { p_search: "município", p_limit: 100, p_before_created_at: time, p_before_id: "export-a" }],
    ]);
  });

  it("percorre mais de mil registros e protege textos sem converter valores numéricos negativos", async () => {
    const rows = Array.from({ length: 1005 }, (_, i) => row(String(i), i === 0 ? {
      numero_nf: " =1+1",
      placa_ct: 'ABC;"123"',
    } : {}));
    const load = vi.fn(async (_search: string, count: number, position: HistoryCursor | null): Promise<HistoryPage> => {
      const offset = position ? Number(position.id) + 1 : 0;
      const batch = rows.slice(offset, offset + count);
      return {
        rows: batch,
        nextCursor: offset + batch.length < rows.length ? { id: batch[batch.length - 1].id, createdAt: time } : null,
      };
    });
    const { csv, rowCount } = await exportHistoryCsv("  NF  ", undefined, load);
    expect(rowCount).toBe(1005);
    expect(load).toHaveBeenCalledTimes(11);
    expect(csv.split("\r\n")).toHaveLength(1007);
    expect(csv).toContain(`"' =1+1";"ABC;""123""";100;;-1.5;`);
    expect(csv).toContain('"NF 1004"');
  });

  it("rejeita exportação incompleta após falha e não retorna o CSV parcial", async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({ rows: [row("1")], nextCursor: { id: "1", createdAt: time } })
      .mockRejectedValueOnce(new Error("Rede indisponível"));
    await expect(exportHistoryCsv("NF", undefined, load)).rejects.toThrow("Rede indisponível");
  });
});

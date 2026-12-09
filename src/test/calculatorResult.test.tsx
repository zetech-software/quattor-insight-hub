import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import Index from "@/pages/Index";
import { calculateDiesel } from "@/lib/dieselCalculations";
import goldenCases from "./fixtures/golden-cases.json";

const { pdf } = vi.hoisted(() => ({ pdf: vi.fn() }));
vi.mock("@/lib/pdfReports", () => ({ generateSingleCalculationPDF: pdf }));
vi.mock("@/lib/excelReports", () => ({ generateSingleCalculationXLSX: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: { user: { id: "pessoa-teste" } } }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("distingue V20, volume atestado e diferença da NF e faz o laudo a partir do mesmo cálculo", () => {
  const values = {
    ...goldenCases[0].inputs,
    temperaturaAmostra: 28,
    temperaturaCT: 28,
    situacaoSeta: -12.75,
  };
  const reference = calculateDiesel({ data: "2026-12-01", numeroNF: "", placaCT: "", ...values });
  render(<Index />);
  expect(screen.queryByRole("button", { name: "Baixar laudo em PDF" })).not.toBeInTheDocument();

  const labels: Record<string, keyof typeof values> = {
    "Volume NF (Litros)": "volumeNF",
    "Peso Líquido (kg)": "pesoLiquido",
    "Massa Específica a 20°C": "massaEspecifica20NF",
    "Temperatura da Amostra - TA (°C)": "temperaturaAmostra",
    "Massa Específica Amostra - DA": "densidadeAmostra",
    "Situação da Seta (L)": "situacaoSeta",
  };
  for (const [label, key] of Object.entries(labels)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value: String(values[key]) } });
  }

  const format = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  expect(screen.getByText("Volume corrigido a 20 °C (V20)").nextElementSibling).toHaveTextContent(`${format.format(reference.v20)} L`);
  expect(screen.getByText("Volume atestado").nextElementSibling).toHaveTextContent(`${format.format(reference.volumeAtestado)} L`);
  expect(screen.getByText("Diferença do volume atestado em relação à NF").nextElementSibling).toHaveTextContent("-12,75 L");
  expect(screen.getByText("Falta de Produto")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Baixar laudo em PDF" }));
  expect(pdf).toHaveBeenCalledWith(expect.objectContaining({
    v20: reference.v20,
    volume_atestado: reference.volumeAtestado,
    diferenca_volume: reference.diferencaVolume,
  }));
});

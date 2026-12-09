import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import AdminDashboard from "@/pages/AdminDashboard";

const { rpc, response } = vi.hoisted(() => ({ rpc: vi.fn(), response: vi.fn() }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const zeroStats = {
  enabledClients: 0,
  disabledClients: 0,
  commercialClients: 0,
  clientsWithUsage: 0,
  calculationsInPeriod: 0,
  accessByPlan: [],
  series: [],
  recentCalculations: [],
};

function openDashboard() {
  const client = new QueryClient();
  return render(<QueryClientProvider client={client}><AdminDashboard /></QueryClientProvider>);
}

beforeEach(() => {
  rpc.mockReset().mockImplementation(() => ({ abortSignal: response }));
  response.mockReset();
});

afterEach(cleanup);

describe("Painel dos Sócios", () => {
  it("mostra zero só depois de um resultado válido", async () => {
    response.mockResolvedValue({ data: zeroStats, error: null });
    openDashboard();
    expect(await screen.findByText("Contas de cliente habilitadas")).toBeVisible();
    expect(screen.getAllByText("0")).toHaveLength(4);
    expect(screen.getByText("Nenhum acesso comercial vigente.")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("mostra a falha e permite tentar novamente", async () => {
    response.mockResolvedValueOnce({ data: null, error: new Error("connection") });
    response.mockResolvedValueOnce({ data: zeroStats, error: null });
    openDashboard();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar os indicadores.");
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Contas de cliente habilitadas")).toBeVisible();
  });

  it("não aceita uma resposta parcial como dados vazios", async () => {
    response.mockResolvedValue({ data: { enabledClients: 0 }, error: null });
    openDashboard();
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("busca o período selecionado e mantém distintos os indicadores comerciais e de uso", async () => {
    response.mockResolvedValue({
      data: {
        ...zeroStats,
        enabledClients: 11,
        commercialClients: 4,
        clientsWithUsage: 6,
        accessByPlan: [{ code: "news", label: "Biblioteca News", clients: 4 }],
      },
      error: null,
    });
    openDashboard();
    expect(await screen.findByText("Biblioteca News")).toBeVisible();
    expect(rpc).toHaveBeenCalledWith("admin_dashboard_stats", { _days: 30 });
    expect(screen.getByText("Clientes com acesso comercial vigente")).toBeVisible();
    expect(screen.getByText("Clientes que fizeram conferências")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Período de uso"), { target: { value: "7" } });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_dashboard_stats", { _days: 7 }));
    expect(await screen.findByRole("heading", { name: "Conferências por dia" })).toBeVisible();
  });
});

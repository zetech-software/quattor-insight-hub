import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import AdminDashboard from "@/pages/AdminDashboard";

const { rpc, response } = vi.hoisted(() => ({ rpc: vi.fn(), response: vi.fn() }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const usageAsOf = "2026-12-09T02:00:00.000Z";

const zeroStats = {
  enabledClients: 0,
  disabledClients: 0,
  commercialClients: 0,
  clientsWithUsage: 0,
  usageAsOf,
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
  it("abre a lista somente no clique e usa a mesma referência dos indicadores nas duas páginas", async () => {
    const firstClient = {
      userId: "00000000-0000-4000-8000-000000000006",
      label: "Empresa Alfa",
      name: "Pessoa Alfa",
      conferenceCount: 12,
      lastConferenceAt: usageAsOf,
    };
    rpc.mockImplementation((fn, args) => ({
      abortSignal: async () => {
        if (fn === "admin_dashboard_stats") {
          return { data: { ...zeroStats, clientsWithUsage: 21 }, error: null };
        }
        const paginatedClient = args._page === 1 ? firstClient : {
          ...firstClient,
          userId: "00000000-0000-4000-8000-000000000007",
          label: "Empresa Beta",
          name: null,
          conferenceCount: 1,
        };
        return {
          data: { page: args._page, pageSize: 20, totalClients: 21, clients: [paginatedClient] },
          error: null,
        };
      },
    }));
    openDashboard();
    const trigger = await screen.findByRole("button", { name: "Clientes que fizeram conferências" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(rpc).toHaveBeenCalledTimes(1);
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const region = screen.getByRole("region", { name: "Clientes com conferências no período" });
    expect(await within(region).findByText("Empresa Alfa")).toBeVisible();
    expect(within(region).getByText("Pessoa Alfa")).toBeVisible();
    expect(within(region).getByText("12 conferências")).toBeVisible();
    expect(rpc).toHaveBeenCalledWith("admin_dashboard_usage_clients", { _days: 30, _page: 1, _as_of: usageAsOf });
    expect(within(region).getByRole("button", { name: "Anterior" })).toBeDisabled();
    fireEvent.click(within(region).getByRole("button", { name: "Próxima" }));
    expect(await within(region).findByText("Empresa Beta")).toBeVisible();
    expect(within(region).getByText("1 conferência")).toBeVisible();
    expect(within(region).getByRole("button", { name: "Próxima" })).toBeDisabled();
    expect(rpc).toHaveBeenCalledWith("admin_dashboard_usage_clients", { _days: 30, _page: 2, _as_of: usageAsOf });

    fireEvent.change(screen.getByLabelText("Período de uso"), { target: { value: "7" } });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith(
      "admin_dashboard_usage_clients", { _days: 7, _page: 1, _as_of: usageAsOf },
    ));
    expect(await screen.findByText("Empresa Alfa")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Clientes que fizeram conferências" }));
    expect(screen.queryByText("Empresa Alfa")).not.toBeInTheDocument();
  });

  it("distingue falha de lista vazia sem ocultar o indicador", async () => {
    response.mockResolvedValueOnce({ data: zeroStats, error: null });
    response.mockResolvedValueOnce({ data: null, error: new Error("network") });
    response.mockResolvedValueOnce({ data: { page: 1, pageSize: 20, totalClients: 0, clients: [] }, error: null });
    openDashboard();
    const trigger = await screen.findByRole("button", { name: "Clientes que fizeram conferências" });
    fireEvent.click(trigger);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar a lista de clientes.");
    expect(trigger).toBeVisible();
    expect(screen.queryByText("Nenhum cliente fez conferências neste período.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Nenhum cliente fez conferências neste período.")).toBeVisible();
  });

});

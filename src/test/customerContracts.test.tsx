import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ from: vi.fn(), invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mock.from, functions: { invoke: mock.invoke } } }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/hooks/useAuth", () => {
  const user = { id: "customer-1", email: "cliente@example.test" };
  return { useAuth: () => ({ user, role: "client", refreshProfile: vi.fn() }) };
});
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

import Perfil from "@/pages/Perfil";

describe("assinaturas na conta do cliente", () => {
  it("mostra os dois contratos e só solicita o cancelamento do contrato escolhido", async () => {
    const contracts = [
      { id: "contract-diesel", plan_name: "Calculadora Diesel", status: "active", current_period_end: "2027-03-08T12:00:00Z", cancel_at_period_end: false, stripe_subscription_id: "sub_1" },
      { id: "contract-news", plan_name: "Biblioteca News", status: "active", current_period_end: "2027-03-12T12:00:00Z", cancel_at_period_end: false, stripe_subscription_id: "sub_2" },
    ];
    mock.from.mockImplementation((table: string) => ({
      select: () => ({ eq: () => table === "profiles"
        ? { maybeSingle: async () => ({ data: { is_active: true }, error: null }) }
        : { eq: () => ({ order: async () => ({ data: contracts, error: null }) }) },
      }),
    }));
    mock.invoke.mockImplementation(async (_functionName, { body }) => {
      const row = contracts.find(item => item.id === body.subscriptionId);
      if (row) row.cancel_at_period_end = true;
      return { data: { cancelAtPeriodEnd: true, accessUntil: row?.current_period_end }, error: null };
    });

    render(<Perfil />);
    const news = await screen.findByText("Biblioteca News");
    expect(screen.getByText("Calculadora Diesel")).toBeInTheDocument();
    const contract = news.parentElement?.parentElement as HTMLElement;
    fireEvent.click(within(contract).getByRole("button", { name: "Cancelar renovação" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Cancelar a renovação de Biblioteca News?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar renovação" }));
    await waitFor(() => expect(mock.invoke).toHaveBeenCalledExactlyOnceWith("cancel-subscription", { body: { subscriptionId: "contract-news" } }));
    expect(await screen.findByText(/Renovação cancelada/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Cancelar renovação" })).toHaveLength(1);
  });
});

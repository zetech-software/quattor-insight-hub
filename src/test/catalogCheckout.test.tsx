import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn(), useAuth: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: mock.invoke } } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: mock.useAuth }));
vi.mock("@/hooks/use-toast", () => ({ toast: mock.toast }));

import Assinatura from "@/pages/Assinatura";

const plan = {
  code: "news_mensal", name: "Biblioteca News", features: [], currency: "brl",
  payment_mode: "subscription", billing_period: "mensal", amount_cents: 1000,
};
const catalog = (plans = [plan]) => ({ data: { environment: "test", billingReady: true, plans } });
const show = (path = "/assinatura") => render(
  <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Assinatura />
  </MemoryRouter>,
);

beforeEach(() => {
  vi.resetAllMocks();
  mock.useAuth.mockReturnValue({ session: {}, role: "client", loading: false });
});

describe("catálogo e retorno do checkout", () => {
  it("mostra erro de conexão e permite recuperar o catálogo sem recarregar", async () => {
    mock.invoke.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(catalog());
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar os planos");
    expect(screen.queryByText("Planos em definição")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Biblioteca News")).toBeInTheDocument();
    expect(mock.invoke).toHaveBeenCalledTimes(2);
  });

  it("não exibe planos de outro ambiente", async () => {
    mock.invoke.mockResolvedValue({ data: { ...catalog().data, environment: "production" } });
    show();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("Biblioteca News")).not.toBeInTheDocument();
  });

  it("explica quando a cobrança não está disponível", async () => {
    const response = new Response(JSON.stringify({ reason: "billing_disabled" }), { status: 503 });
    mock.invoke.mockResolvedValueOnce(catalog()).mockResolvedValueOnce({ error: { context: response } });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Assinar" }));
    await waitFor(() => expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({
      description: expect.stringContaining("Os pagamentos ainda não estão disponíveis"),
    })));
  });

  it("avisa sobre contrato existente sem instruir a repetir o pagamento", async () => {
    const response = new Response(JSON.stringify({ code: "RECURRING_CONTRACT_EXISTS_OR_PENDING" }), { status: 409 });
    mock.invoke.mockResolvedValueOnce(catalog()).mockResolvedValueOnce({ error: { context: response } });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Assinar" }));
    await waitFor(() => expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({
      description: expect.stringContaining("Consulte seu Perfil"),
    })));
  });

  it("exibe o aviso pendente sem prometer e-mail, com acesso ao Perfil e conteúdo para cliente", async () => {
    mock.invoke.mockResolvedValue(catalog([]));
    show("/assinatura?checkout=sucesso");
    expect(screen.getByText("Aguardando a confirmação do pagamento")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver Perfil" })).toHaveAttribute("href", "/perfil");
    expect(screen.getByRole("link", { name: "Meus conteúdos" })).toHaveAttribute("href", "/conteudos");
    expect(screen.queryByText(/instruções.*e-mail/)).not.toBeInTheDocument();
    await screen.findByText("Planos em definição");
  });

  it("desabilita checkout quando o preço não aparece", async () => {
    mock.invoke.mockResolvedValue(catalog([{ ...plan, amount_cents: null }]));
    show();
    expect(await screen.findByRole("button", { name: "Preço indisponível" })).toBeDisabled();
  });
});

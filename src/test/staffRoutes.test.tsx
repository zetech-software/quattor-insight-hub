import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { ProtectedRoute } from "@/components/ProtectedRoute";

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

function show(role: string | null, mustChange: boolean) {
  useAuth.mockReturnValue({
    session: {}, role, loading: false, signOut: vi.fn(),
    profile: { is_active: true, must_change_password: mustChange },
  });
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<ProtectedRoute blockedRoles={["tech"]}><div>Calculadora</div></ProtectedRoute>} />
        <Route path="/definir-nova-senha" element={<ProtectedRoute allowPasswordChange><div>Escolher nova senha</div></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute requiredRole={["admin", "tech"]}><div>Painel interno</div></ProtectedRoute>} />
      </Routes>
    </MemoryRouter>,
  );
}

it("encaminha a conta pendente para trocar a senha sem mostrar a calculadora", () => {
  show(null, true);
  expect(screen.getByText("Escolher nova senha")).toBeInTheDocument();
  expect(screen.queryByText("Calculadora")).not.toBeInTheDocument();
  expect(screen.queryByText("Painel interno")).not.toBeInTheDocument();
});

it("encaminha Equipe Técnica para o painel em vez da calculadora", () => {
  show("tech", false);
  expect(screen.getByText("Painel interno")).toBeInTheDocument();
  expect(screen.queryByText("Calculadora")).not.toBeInTheDocument();
});

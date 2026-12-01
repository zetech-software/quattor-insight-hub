import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ReginaProvider } from "@/hooks/useRegina";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Assinatura from "./pages/Assinatura";

import ResetPassword from "./pages/ResetPassword";
import DefinirSenha from "./pages/DefinirSenha";
import CompletarCadastro from "./pages/CompletarCadastro";

import Historico from "./pages/Historico";
import Perfil from "./pages/Perfil";
import AdminDashboard from "./pages/AdminDashboard";
import AdminClientes from "./pages/AdminClientes";
import AdminRelatorios from "./pages/AdminRelatorios";
import AdminRegina from "./pages/AdminRegina";
import AdminCatalogo from "./pages/AdminCatalogo";
import AdminPagamentos from "./pages/AdminPagamentos";
import Cursos from "./pages/Cursos";
import Noticias from "./pages/Noticias";
import Regina from "./pages/Regina";
import NotFound from "./pages/NotFound";
const DevPerfis = lazy(() => import("./pages/DevPerfis"));
const isDev = import.meta.env.DEV;

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AuthProvider>
            <ReginaProvider>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/assinatura" element={<Assinatura />} />
                <Route path="/reset-password" element={<ResetPassword />} />

                <Route path="/definir-nova-senha" element={<ProtectedRoute allowPasswordChange><DefinirSenha /></ProtectedRoute>} />
                <Route path="/definir-senha" element={<Navigate to="/definir-nova-senha" replace />} />
                <Route path="/completar-cadastro" element={<ProtectedRoute allowProfileCompletion><CompletarCadastro /></ProtectedRoute>} />
                <Route path="/" element={<ProtectedRoute requiresBillingAccess><Index /></ProtectedRoute>} />

                <Route path="/historico" element={<ProtectedRoute requiresBillingAccess><Historico /></ProtectedRoute>} />
                <Route path="/regina" element={<ProtectedRoute blockedRoles={["admin"]}><Regina /></ProtectedRoute>} />
                <Route path="/perfil" element={<ProtectedRoute><Perfil /></ProtectedRoute>} />
                <Route path="/cursos" element={<ProtectedRoute><Cursos /></ProtectedRoute>} />
                <Route path="/cursos/:code" element={<ProtectedRoute><Cursos /></ProtectedRoute>} />
                <Route path="/news" element={<ProtectedRoute><Noticias /></ProtectedRoute>} />
                <Route path="/news/:id" element={<ProtectedRoute><Noticias /></ProtectedRoute>} />
                <Route path="/pet" element={<Navigate to="/regina" replace />} />
                <Route path="/admin" element={<ProtectedRoute requiredRole={["admin", "manager", "support"]}><AdminDashboard /></ProtectedRoute>} />
                <Route path="/admin/clientes" element={<ProtectedRoute requiredRole={["admin", "manager", "support"]}><AdminClientes /></ProtectedRoute>} />
                <Route path="/admin/relatorios" element={<ProtectedRoute requiredRole={["admin", "manager", "support"]}><AdminRelatorios /></ProtectedRoute>} />
                <Route path="/admin/regina" element={<ProtectedRoute requiredRole={["admin", "manager", "support"]}><AdminRegina /></ProtectedRoute>} />
                <Route path="/admin/catalogo" element={<ProtectedRoute requiredRole={["admin"]}><AdminCatalogo /></ProtectedRoute>} />
                <Route path="/admin/pagamentos" element={<ProtectedRoute requiredRole={["admin"]}><AdminPagamentos /></ProtectedRoute>} />

                {isDev && (
                  <Route
                    path="/dev/perfis"
                    element={
                      <Suspense fallback={null}>
                        <DevPerfis />
                      </Suspense>
                    }
                  />
                )}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </ReginaProvider>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Navigate } from "react-router-dom";
import { useAuth, type AppRole } from "@/hooks/useAuth";
import { isClientProfileComplete } from "@/lib/clientProfileValidation";
import { toast } from "@/hooks/use-toast";
import logo from "@/assets/qu4ttuor-logo.svg";
import type { ReactNode } from "react";

interface ProtectedRouteProps {
  children: ReactNode;
  requiresBillingAccess?: boolean;
  /** Uma permissão ou lista de permissões aceitas. Admin sempre tem acesso. */
  requiredRole?: AppRole | AppRole[];
  /** Permissões explicitamente bloqueadas nesta rota (vale até para admin). */
  blockedRoles?: AppRole[];
  /** Tela de definição de senha: exige sessão, mas não aplica o bloqueio de senha temporária. */
  allowPasswordChange?: boolean;
  /** Tela de conclusão de cadastro: exige sessão, mas não aplica o bloqueio de cadastro incompleto. */
  allowProfileCompletion?: boolean;
}

export function ProtectedRoute({
  children,
  requiredRole,
  requiresBillingAccess,
  blockedRoles,
  allowPasswordChange,
  allowProfileCompletion,
}: ProtectedRouteProps) {
  const { session, role, profile, loading, authError, signOut, refreshProfile } = useAuth();

  const checkBilling = !!session && requiresBillingAccess === true && role === "client";
  const billing = useQuery({
    queryKey: ["stripe-access", session?.user.id],
    enabled: checkBilling,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("has_stripe_access", {});
      if (error) throw error;
      return data === true;
    },
  });
  const isBlocked = !!session && profile !== null && profile.is_active === false;

  useEffect(() => {
    if (isBlocked) {
      toast({
        title: "Acesso desativado",
        description: "Sua conta está desativada. Fale com o administrador.",
        variant: "destructive",
      });
      signOut();
    }
  }, [isBlocked, signOut]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <img src={logo} alt="Qu4ttuor" className="h-10 animate-pulse" />
          <p className="text-sm text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!session || isBlocked) {
    return <Navigate to="/login" replace />;
  }

  if (authError || !profile || !role) {
    return (
      <div className="min-h-screen flex flex-col gap-4 items-center justify-center bg-background" role="alert">
        <p>Não foi possível confirmar seu acesso. Tente novamente.</p>
        <button onClick={() => void refreshProfile()} className="underline">Tentar novamente</button>
        <button onClick={() => void signOut()} className="underline">Sair</button>
      </div>
    );
  }

  if (profile?.must_change_password && !allowPasswordChange) {
    return <Navigate to="/definir-nova-senha" replace />;
  }

  if (allowPasswordChange) {
    // Só renderiza o formulário depois que o perfil chegou do banco.
    if (!profile) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-3">
            <img src={logo} alt="Qu4ttuor" className="h-10 animate-pulse" />
            <p className="text-sm text-muted-foreground">Carregando...</p>
          </div>
        </div>
      );
    }
    if (!profile.must_change_password) {
      return <Navigate to="/" replace />;
    }
  }

  // Cliente só usa o sistema com o cadastro empresarial completo.
  const needsProfileCompletion =
    role === "client" && !!profile && !isClientProfileComplete(profile);

  if (needsProfileCompletion && !allowProfileCompletion && !allowPasswordChange) {
    return <Navigate to="/completar-cadastro" replace />;
  }

  if (allowProfileCompletion) {
    if (!profile || !role) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-3">
            <img src={logo} alt="Qu4ttuor" className="h-10 animate-pulse" />
            <p className="text-sm text-muted-foreground">Carregando...</p>
          </div>
        </div>
      );
    }
    if (!needsProfileCompletion) {
      return <Navigate to="/" replace />;
    }
  }


  if (blockedRoles && role && blockedRoles.includes(role)) {
    return <Navigate to="/" replace />;
  }

  if (requiredRole) {
    const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    const isAllowed = role === "admin" || (!!role && allowed.includes(role));
    if (!isAllowed) {
      return <Navigate to="/" replace />;
    }
  }



  if (checkBilling) {
    if (billing.isPending) return <p role="status">Verificando acesso...</p>;
    if (billing.isError) return <p role="alert">Não foi possível verificar o acesso. Tente novamente.</p>;
    if (!billing.data) return <Navigate to="/assinatura" replace />;
  }

  return <>{children}</>;
}

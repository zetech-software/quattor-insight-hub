import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "manager" | "client" | "support" | "tech";

interface AppProfile {
  full_name: string | null;
  company_name: string | null;
  cnpj: string | null;
  municipio: string | null;
  uf: string | null;
  phone: string | null;
  is_active: boolean;
  must_change_password: boolean;
}

interface AuthContextType {
  session: Session | null;
  user: User | null;
  role: AppRole | null;
  profile: AppProfile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<AppRole | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [profile, setProfile] = useState<AppProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const activeUserId = useRef<string | null>(null);

  const fetchUserData = async (userId: string) => {
    const [rolesRes, profileRes] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", userId).limit(1).single(),
      supabase
        .from("profiles")
        .select("full_name, company_name, cnpj, municipio, uf, phone, is_active, must_change_password")
        .eq("user_id", userId)
        .limit(1)
        .single(),
    ]);
    if (activeUserId.current !== userId) return null;
    const loadedRole = rolesRes.data ? rolesRes.data.role as AppRole : null;
    setRole(loadedRole);
    setProfile(profileRes.data ? profileRes.data as AppProfile : null);
    return loadedRole;
  };

  const refreshProfile = async () => {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    return userId ? fetchUserData(userId) : null;
  };


  useEffect(() => {
    let cancelled = false;
    let loadedUserId: string | null = null;
    let dataLoadedFor: string | null = null;

    /**
     * O callback de mudança de sessão precisa ser SINCRONO: chamar o banco
     * dentro dele trava a renovação do token e derruba a sessão sozinha.
     * Por isso apenas guardamos a sessão aqui e buscamos perfil/permissão fora.
     */
    const apply = (session: Session | null) => {
      if (cancelled) return;
      setSession(session);
      setUser(session?.user ?? null);

      const userId = session?.user?.id ?? null;
      activeUserId.current = userId;

      if (!userId) {
        loadedUserId = null;
        dataLoadedFor = null;
        setRole(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      // Renovação de token da mesma conta não precisa recarregar nada.
      if (loadedUserId === userId) {
        // Só libera as telas quando perfil/permissão já estiverem carregados,
        // senão as áreas protegidas redirecionam antes da permissão chegar.
        if (dataLoadedFor === userId) setLoading(false);
        return;
      }

      loadedUserId = userId;
      dataLoadedFor = null;
      setRole(null);
      setProfile(null);
      setLoading(true);
      setTimeout(() => {
        if (cancelled || activeUserId.current !== userId) return;
        fetchUserData(userId).finally(() => {
          if (cancelled || activeUserId.current !== userId) return;
          dataLoadedFor = userId;
          setLoading(false);
        });
      }, 0);
    };


    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        apply(session);
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      apply(session);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);


  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error as Error | null };
  };

  const signOut = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        // Se o encerramento remoto falhar (rede, sessão já expirada),
        // garante o encerramento local para não manter o usuário dentro.
        await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      }
    } catch {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    } finally {
      activeUserId.current = null;
      setSession(null);
      setUser(null);
      setRole(null);
      setProfile(null);
      setLoading(false);
    }
  };

  return (
    <AuthContext.Provider value={{ session, user, role, profile, loading, signIn, signOut, refreshProfile }}>

      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

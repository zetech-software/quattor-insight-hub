import { useState } from "react";
import { Navigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import logo from "@/assets/qu4ttuor-logo.svg";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { PASSWORD_RULE_TEXT, validatePasswordPair } from "@/lib/passwordPolicy";

type Mode = "login" | "signup" | "forgot";

const Login = () => {
  const { session, role, loading } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fullName, setFullName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const forgotMode = mode === "forgot";

  const switchMode = (next: Mode) => {
    setMode(next);
    setSent(false);
    setPassword("");
    setConfirm("");
  };

  if (loading) return null;
  if (session) {
    return <Navigate to={role === "admin" ? "/admin" : "/"} replace />;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setSubmitting(false);
    if (error) {
      toast({ title: "Erro ao entrar", description: "Email ou senha inválidos.", variant: "destructive" });
    } else {
      toast({ title: "Login realizado", description: "Bem-vindo ao sistema Qu4ttuor!" });
    }
  };

  /**
   * Cadastro público. Criar a conta não libera nenhum produto pago: a conta nasce
   * como cliente, sem assinatura e sem contrato, e os produtos são adquiridos na
   * página de assinatura. A mensagem é neutra para não revelar se o e-mail já existe.
   */
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast({ title: "Informe o seu nome", variant: "destructive" });
      return;
    }
    const invalid = validatePasswordPair(password, confirm);
    if (invalid) {
      toast({ title: invalid, variant: "destructive" });
      return;
    }
    setSubmitting(true);
    const { error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { data: { full_name: fullName.trim() } },
    });
    setSubmitting(false);
    if (error && /network|fetch|timeout/i.test(error.message ?? "")) {
      toast({ title: "Falha de conexão", description: "Verifique sua internet e tente novamente.", variant: "destructive" });
      return;
    }
    setSent(true);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = email.trim().toLowerCase();
    if (!target) {
      toast({ title: "Informe seu email", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    const { error } = await supabase.auth.resetPasswordForEmail(target, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setSubmitting(false);

    // Falha de rede é o único caso em que avisamos erro; qualquer outro retorno
    // recebe a mesma mensagem neutra, para não revelar se o e-mail existe.
    if (error && /network|fetch|timeout/i.test(error.message ?? "")) {
      toast({
        title: "Falha de conexão",
        description: "Não conseguimos enviar o pedido. Verifique sua internet e tente novamente.",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Pedido registrado",
      description:
        "Se o e-mail estiver cadastrado, você receberá as instruções para redefinir sua senha.",
    });
    setSent(false);
    setMode("login");
  };

  if (sent) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md space-y-8">
          <div className="text-center space-y-2">
            <img src={logo} alt="Qu4ttuor Consultoria" className="h-14 mx-auto mb-4" />
          </div>
          <Card className="border-0 shadow-xl">
            <CardHeader>
              <CardTitle className="text-xl font-heading text-center">Verifique o seu e-mail</CardTitle>
              <CardDescription className="text-center">
                Enviamos um link de confirmação. Se o e-mail já tiver uma conta, ele não será alterado.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" onClick={() => switchMode("login")}>Voltar ao login</Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center space-y-2">
          <img src={logo} alt="Qu4ttuor Consultoria" className="h-14 mx-auto mb-4" />
          <p className="text-muted-foreground">Sistema de Cálculos</p>
        </div>

        <Card className="border-0 shadow-xl">
          <CardHeader className="space-y-1 pb-4">
            <CardTitle className="text-xl font-heading">
              {mode === "forgot" ? "Recuperar Senha" : mode === "signup" ? "Criar conta" : "Entrar"}
            </CardTitle>
            <CardDescription>
              {mode === "forgot"
                ? "Informe seu email para receber o link de redefinição"
                : mode === "signup"
                ? "Crie a sua conta para contratar os produtos Qu4ttuor"
                : "Insira suas credenciais para acessar o sistema"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={mode === "forgot" ? handleForgotPassword : mode === "signup" ? handleSignUp : handleLogin} className="space-y-4">
              {mode === "signup" && (
                <div className="space-y-2">
                  <Label htmlFor="fullName">Nome completo</Label>
                  <Input
                    id="fullName"
                    autoComplete="name"
                    placeholder="Seu nome"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    maxLength={120}
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="seu@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              {mode !== "forgot" && (
                <div className="space-y-2">
                  <Label htmlFor="password">Senha</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    maxLength={128}
                  />
                  {mode === "signup" && <p className="text-xs text-muted-foreground">{PASSWORD_RULE_TEXT}</p>}
                </div>
              )}
              {mode === "signup" && (
                <div className="space-y-2">
                  <Label htmlFor="confirm">Confirmar senha</Label>
                  <Input
                    id="confirm"
                    type="password"
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                  />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Aguarde..." : mode === "forgot" ? "Enviar link" : mode === "signup" ? "Criar conta" : "Entrar"}
              </Button>
              {mode !== "forgot" && (
                <button
                  type="button"
                  onClick={() => switchMode(mode === "signup" ? "login" : "signup")}
                  className="w-full text-center text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  {mode === "signup" ? "Já tenho conta" : "Criar conta"}
                </button>
              )}
              <button
                type="button"
                onClick={() => switchMode(mode === "forgot" ? "login" : "forgot")}
                className="w-full text-center text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                {mode === "forgot" ? "Voltar ao login" : "Esqueceu a senha?"}
              </button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} Qu4ttuor Consultoria. Todos os direitos reservados.
        </p>
      </div>
    </div>
  );
};

export default Login;

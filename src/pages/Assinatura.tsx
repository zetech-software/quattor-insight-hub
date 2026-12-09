import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import logo from "@/assets/qu4ttuor-logo.svg";
import {
  type PublicPlan,
  fetchPublicPlans,
  formatPlanPrice,
  startCheckout,
  isSinglePurchase,
} from "@/lib/subscriptionPlans";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";

type Period = "mensal" | "anual";

const checkoutMessages = {
  login_required: "Entre com uma conta de cliente com e-mail confirmado.",
  client_required: "Use uma conta ativa de cliente para assinar.",
  contract_exists: "Já existe uma assinatura desta linha ou um pagamento em andamento. Consulte seu Perfil.",
  billing_disabled: "Os pagamentos ainda não estão disponíveis.",
  unavailable: "Tente novamente em alguns instantes.",
};

const benefits = [
  "Cálculo de recebimento de diesel conforme a norma, com laudo pronto para conferência",
  "Histórico completo dos recebimentos, com filtros e exportação",
  "Relatórios de conferência em PDF e Excel",
  "Assistente Regina para dúvidas do dia a dia",
];

const Assinatura = () => {
  const navigate = useNavigate();
  const { session, role, loading: sessionLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [billingReady, setBillingReady] = useState(false);
  const [period, setPeriod] = useState<Period>("mensal");
  const [environment, setEnvironment] = useState<"test" | "production">("test");
  const [startingPlan, setStartingPlan] = useState<string | null>(null);
  const starting = useRef(false);
  const [searchParams] = useSearchParams();
  const isClient = session && role === "client";
  const checkoutResult = searchParams.get("checkout");

  const handleSubscribe = async (plan: PublicPlan) => {
    if (!isSinglePurchase(plan) && !session) {
      navigate("/login", { state: { fromCatalog: true } });
      return;
    }
    if (starting.current) return;
    starting.current = true;
    setStartingPlan(plan.code);
    const result = await startCheckout(plan.code, environment);
    if (result.ok === false) {
      starting.current = false;
      setStartingPlan(null);
      toast({
        title: "Não foi possível iniciar o pagamento",
        description: checkoutMessages[result.reason],
        variant: "destructive",
      });
      return;
    }
    window.location.assign(result.url);
  };

  useEffect(() => {
    let cancelled = false;
    fetchPublicPlans().then((result) => {
      if (cancelled) return;
      setUnavailable(result.unavailable === true);
      setPlans(result.plans);
      setBillingReady(result.billingReady);
      setEnvironment(result.environment);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  const periodsAvailable = useMemo(
    () => Array.from(new Set(plans.filter((p) => !isSinglePurchase(p)).map((p) => p.billing_period))),
    [plans],
  );

  const visiblePlans = useMemo(
    () =>
      periodsAvailable.length > 1
        ? plans.filter((p) => isSinglePurchase(p) || p.billing_period === period)
        : plans,
    [plans, period, periodsAvailable],
  );

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <img src={logo} alt="Qu4ttuor Consultoria" className="h-9" />
          <Button asChild variant="outline" size="sm">
            <Link to={isClient ? "/perfil" : session ? "/admin" : "/login"}>{session ? "Minha conta" : "Entrar"}</Link>
          </Button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-12 space-y-12">
        {checkoutResult === "sucesso" && (
          <Card className="border-primary">
            <CardHeader>
              <CardTitle className="font-heading text-lg">Aguardando a confirmação do pagamento</CardTitle>
              <CardDescription>
                {isClient
                  ? "A liberação é feita após a confirmação da Stripe. Consulte seu Perfil ou Meus conteúdos."
                  : "O retorno do checkout ainda não confirma a compra. Depois da confirmação, entre com o e-mail usado no pagamento. Se ainda não tiver senha, use a opção abaixo."}
              </CardDescription>
            </CardHeader>
            {isClient ? (
              <CardContent className="flex flex-wrap gap-2">
                <Button asChild variant="outline"><Link to="/perfil">Ver Perfil</Link></Button>
                <Button asChild variant="outline"><Link to="/conteudos">Meus conteúdos</Link></Button>
              </CardContent>
            ) : !session && !sessionLoading ? (
              <CardContent className="flex flex-wrap gap-2">
                <Button asChild><Link to="/login?acesso=compra">Ainda não tenho senha</Link></Button>
                <Button asChild variant="outline"><Link to="/login">Já tenho uma conta</Link></Button>
              </CardContent>
            ) : null}
          </Card>
        )}
        {checkoutResult === "cancelado" && (
          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-lg">Pagamento não concluído</CardTitle>
              <CardDescription>Você saiu do checkout. Se já enviou um pagamento, confira o comprovante antes de tentar novamente.</CardDescription>
            </CardHeader>
          </Card>
        )}

        <section className="text-center space-y-4">
          <h1 className="text-3xl sm:text-4xl font-bold font-heading">
            Conferência de recebimento de diesel, sem retrabalho
          </h1>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            A plataforma da Qu4ttuor calcula o volume corrigido do combustível recebido,
            aponta a diferença em relação à nota fiscal e organiza todos os registros da
            sua operação em um só lugar.
          </p>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {benefits.map((benefit) => (
            <div key={benefit} className="flex gap-3 items-start">
              <Check className="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <p className="text-sm">{benefit}</p>
            </div>
          ))}
        </section>

        <section className="space-y-6">
          <div className="text-center space-y-2">
            <h2 className="text-2xl font-bold font-heading">Planos</h2>
            {periodsAvailable.length > 1 && (
              <div className="inline-flex rounded-md border p-1 gap-1">
                {(["mensal", "anual"] as Period[]).map((option) => (
                  <Button
                    key={option}
                    size="sm"
                    variant={period === option ? "default" : "ghost"}
                    aria-pressed={period === option}
                    onClick={() => setPeriod(option)}
                  >
                    {option === "mensal" ? "Mensal" : "Anual"}
                  </Button>
                ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="flex justify-center py-12" role="status" aria-label="Carregando planos">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : unavailable ? (
            <Card className="max-w-2xl mx-auto">
              <CardHeader role="alert">
                <CardTitle className="font-heading text-xl">Não foi possível carregar os planos</CardTitle>
                <CardDescription>Tente novamente para consultar as opções disponíveis.</CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" onClick={() => {
                  setLoading(true);
                  setLoadAttempt((attempt) => attempt + 1);
                }}>Tentar novamente</Button>
              </CardContent>
            </Card>
          ) : visiblePlans.length === 0 ? (
            <Card className="max-w-2xl mx-auto">
              <CardHeader>
                <CardTitle className="font-heading text-xl">Planos em definição</CardTitle>
                <CardDescription>
                  Estamos preparando as opções de assinatura da Qu4ttuor. Os planos e
                  condições comerciais serão disponibilizados em breve.
                </CardDescription>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Já é cliente? <Link to="/login" className="text-primary underline">Acesse sua conta</Link>.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {visiblePlans.map((plan) => {
                const price = formatPlanPrice(plan);
                return (
                  <Card
                    key={plan.code}
                    className={plan.is_recommended ? "border-primary shadow-md" : undefined}
                  >
                    <CardHeader className="space-y-2">
                      {plan.is_recommended && <Badge className="w-fit">Recomendado</Badge>}
                      <CardTitle className="font-heading text-lg">{plan.name}</CardTitle>
                      {plan.description && <CardDescription>{plan.description}</CardDescription>}
                      <p className="text-2xl font-bold font-heading">
                        {price ?? "—"}
                        <span className="text-sm font-normal text-muted-foreground">
                          {isSinglePurchase(plan) ? " · pagamento único" : plan.billing_period === "anual" ? " /ano" : " /mês"}
                        </span>
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <ul className="space-y-2 text-sm">
                        {plan.features.map((feature) => (
                          <li key={feature} className="flex gap-2">
                            <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                      <Button
                        className="w-full"
                        disabled={!billingReady || price === null || startingPlan !== null || sessionLoading}
                        onClick={() => handleSubscribe(plan)}
                      >
                        {startingPlan === plan.code && <Loader2 className="h-4 w-4 animate-spin" />}
                        {!billingReady ? "Em breve" : price === null ? "Preço indisponível" : isSinglePurchase(plan) ? "Comprar" : session ? "Assinar" : "Entrar para assinar"}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <section className="flex items-start gap-3 text-xs text-muted-foreground border-t pt-6">
          <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0" />
          <p>
            Qu4ttuor Consultoria. Os dados informados são usados apenas para identificar a
            conta e organizar os registros e documentos gerados pela plataforma.
          </p>
        </section>
      </main>
    </div>
  );
};

export default Assinatura;

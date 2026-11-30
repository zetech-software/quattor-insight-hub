import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, Loader2, Lock, Play } from "lucide-react";
import { fetchPublicPlans, formatPlanPrice, type PublicPlan } from "@/lib/subscriptionPlans";
import {
  courseAccess,
  fetchCourseContracts,
  fetchCourseModules,
  fetchCourseVideo,
  type CourseContract,
  type CourseModule,
} from "@/lib/contentApi";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/**
 * Minicursos. A lista mostra os módulos publicados e o preço do catálogo; o vídeo
 * só é entregue a quem tem a compra confirmada e dentro do prazo de acesso.
 */
const Cursos = () => {
  const { code } = useParams();
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [contracts, setContracts] = useState<CourseContract[]>([]);
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [mods, ctrs, catalog] = await Promise.all([
        fetchCourseModules(),
        fetchCourseContracts(),
        fetchPublicPlans().then((r) => r.plans.filter((p) => p.checkout_mode === "payment")),
      ]);
      setModules(mods);
      setContracts(ctrs);
      setPlans(catalog);
    } catch {
      setError("Não foi possível carregar os minicursos. Tente novamente em instantes.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const planOf = (m: CourseModule) => plans.find((p) => p.code === m.code);
  const accessOf = (m: CourseModule) => courseAccess(contracts.find((c) => c.plan_code === m.code));

  if (loading) {
    return <AppLayout><div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div></AppLayout>;
  }

  if (error) {
    return (
      <AppLayout>
        <div className="max-w-3xl mx-auto space-y-4 py-8">
          <div className="flex gap-2 items-start text-sm text-destructive"><AlertCircle className="h-4 w-4 mt-0.5 shrink-0" /><p>{error}</p></div>
          <Button variant="outline" onClick={() => void load()}>Tentar novamente</Button>
        </div>
      </AppLayout>
    );
  }

  if (code) {
    return <ModuleView module={modules.find((m) => m.code === code)} planOf={planOf} accessOf={accessOf} />;
  }

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold font-heading">Minicursos Qu4ttuor</h1>
          <p className="text-muted-foreground text-sm mt-1">Cursos curtos, de 15 minutos, com acesso por 30 dias após a compra.</p>
        </div>
        {modules.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground text-sm">Nenhum módulo publicado no momento.</CardContent></Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {modules.map((m) => {
              const plan = planOf(m);
              const access = accessOf(m);
              return (
                <Card key={m.code} className="flex flex-col">
                  <CardHeader className="space-y-2">
                    <Badge variant="outline" className="w-fit">{m.duration_minutes} min</Badge>
                    <CardTitle className="font-heading text-lg">{m.title}</CardTitle>
                    {m.description && <CardDescription>{m.description}</CardDescription>}
                  </CardHeader>
                  <CardContent className="mt-auto space-y-4">
                    <p className="text-xl font-bold font-heading">{plan ? formatPlanPrice(plan) ?? "—" : "—"}<span className="text-sm font-normal text-muted-foreground"> pagamento único</span></p>
                    {access.allowed ? (
                      <>
                        <p className="text-xs text-muted-foreground">Acesso até {fmtDate(access.until)}</p>
                        <Button asChild className="w-full"><Link to={`/cursos/${m.code}`}><Play className="h-4 w-4 mr-1" /> Assistir</Link></Button>
                      </>
                    ) : (
                      <>
                        {contracts.some((c) => c.plan_code === m.code) && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1"><Lock className="h-3 w-3" /> Acesso expirado</p>
                        )}
                        <Button asChild variant="outline" className="w-full" disabled={!plan}>
                          <Link to="/assinatura">{plan ? "Comprar módulo" : "Indisponível"}</Link>
                        </Button>
                      </>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
};

function ModuleView({ module, planOf, accessOf }: {
  module: CourseModule | undefined;
  planOf: (m: CourseModule) => PublicPlan | undefined;
  accessOf: (m: CourseModule) => { allowed: false } | { allowed: true; until: string };
}) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "denied" | "error">("loading");
  const access = module ? accessOf(module) : { allowed: false as const };

  useEffect(() => {
    if (!module || !access.allowed) { setState("denied"); return; }
    let cancelled = false;
    setState("loading");
    fetchCourseVideo(module.code)
      .then((url) => { if (!cancelled) { setVideoUrl(url); setState(url ? "ready" : "error"); } })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, [module, access.allowed]);

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <Button asChild variant="ghost" size="sm"><Link to="/cursos">← Todos os minicursos</Link></Button>
        {!module ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground text-sm">Módulo não encontrado.</CardContent></Card>
        ) : (
          <>
            <div>
              <Badge variant="outline" className="mb-2">{module.duration_minutes} min</Badge>
              <h1 className="text-2xl font-bold font-heading">{module.title}</h1>
              {module.description && <p className="text-muted-foreground text-sm mt-1">{module.description}</p>}
            </div>
            {!access.allowed ? (
              <Card>
                <CardContent className="py-10 text-center space-y-4">
                  <Lock className="h-8 w-8 mx-auto text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Este módulo não está liberado para a sua conta.</p>
                  <Button asChild disabled={!planOf(module)}><Link to="/assinatura">{planOf(module) ? "Comprar módulo" : "Indisponível"}</Link></Button>
                </CardContent>
              </Card>
            ) : state === "loading" ? (
              <div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
            ) : state === "ready" && videoUrl ? (
              <>
                <video controls className="w-full rounded-xl border bg-black" src={videoUrl} />
                <p className="text-xs text-muted-foreground">Acesso até {fmtDate(access.until)}.</p>
              </>
            ) : (
              <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">O conteúdo deste módulo ainda não está disponível.</CardContent></Card>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}

export default Cursos;

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, FileText, GraduationCap, Loader2, PlayCircle, ExternalLink, Clock } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { databaseClient } from "@/lib/databaseClient";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import { catalogEnvironment, fetchPublicPlans } from "@/lib/subscriptionPlans";
import {
  CONTENT_COLUMNS,
  type ContentItem,
  type ContentType,
  contentTypeLabel,
  openContentItem,
} from "@/lib/contentItems";

const typeIcons: Record<ContentType, typeof BookOpen> = {
  ebook: BookOpen,
  video: PlayCircle,
  modulo: GraduationCap,
  arquivo: FileText,
};

const MeusConteudos = () => {
  const { user } = useAuth();
  const environment = catalogEnvironment();
  const [openingId, setOpeningId] = useState<string | null>(null);

  // O banco só devolve itens ativos de planos pagos e vigentes deste cliente.
  const itemsQuery = useQuery({
    queryKey: ["my-content-items", user?.id, environment],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await databaseClient
        .from("content_items")
        .select(CONTENT_COLUMNS)
        .eq("is_active", true)
        .eq("environment", environment)
        .order("plan_code")
        .order("sort_order")
        .order("title");
      if (error) throw error;
      return (data ?? []) as ContentItem[];
    },
  });

  const accessQuery = useQuery({
    queryKey: ["my-one-time-access", user?.id, environment],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("one_time_access")
        .select("plan_code, expires_at")
        .eq("user_id", user!.id)
        .eq("environment", environment)
        .gt("expires_at", new Date().toISOString());
      if (error) throw error;
      return data ?? [];
    },
  });

  const plansQuery = useQuery({
    queryKey: ["public-plan-names", environment],
    queryFn: async () => (await fetchPublicPlans()).plans,
    staleTime: 5 * 60 * 1000,
  });

  const planNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const plan of plansQuery.data ?? []) map.set(plan.code, plan.name);
    return map;
  }, [plansQuery.data]);

  const expiryByPlan = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of accessQuery.data ?? []) {
      const current = map.get(row.plan_code);
      if (!current || row.expires_at > current) map.set(row.plan_code, row.expires_at);
    }
    return map;
  }, [accessQuery.data]);

  const groups = useMemo(() => {
    const map = new Map<string, ContentItem[]>();
    for (const item of itemsQuery.data ?? []) {
      map.set(item.plan_code, [...(map.get(item.plan_code) ?? []), item]);
    }
    return Array.from(map.entries());
  }, [itemsQuery.data]);

  const handleOpen = async (item: ContentItem) => {
    setOpeningId(item.id);
    const ok = await openContentItem(item);
    setOpeningId(null);
    if (!ok) {
      toast({
        title: "Não foi possível abrir o conteúdo",
        description: "Seu acesso pode ter terminado. Atualize a página e tente novamente.",
        variant: "destructive",
      });
    }
  };

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold font-heading">Meus conteúdos</h1>
          <p className="text-sm text-muted-foreground">
            Materiais liberados pelos planos que você tem ativos.
          </p>
        </div>

        {itemsQuery.isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : itemsQuery.isError ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Não foi possível carregar seus conteúdos. Tente novamente em instantes.
            </CardContent>
          </Card>
        ) : groups.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-4">
              <BookOpen className="h-10 w-10 mx-auto text-muted-foreground" />
              <div className="space-y-1">
                <p className="font-medium">Nenhum conteúdo liberado no momento</p>
                <p className="text-sm text-muted-foreground">
                  Os materiais aparecem aqui assim que o pagamento de um plano é confirmado.
                </p>
              </div>
              <Button asChild variant="outline">
                <Link to="/assinatura">Ver planos</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          groups.map(([planCode, items]) => {
            const expiresAt = expiryByPlan.get(planCode);
            return (
              <section key={planCode} className="space-y-3" aria-label={planNames.get(planCode) ?? planCode}>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold font-heading">
                    {planNames.get(planCode) ?? planCode}
                  </h2>
                  {expiresAt && (
                    <Badge variant="secondary" className="gap-1">
                      <Clock className="h-3 w-3" />
                      Acesso até {new Date(expiresAt).toLocaleDateString("pt-BR")}
                    </Badge>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {items.map((item) => {
                    const Icon = typeIcons[item.content_type] ?? FileText;
                    return (
                      <Card key={item.id} data-testid="content-card">
                        <CardHeader className="pb-3">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                              <Icon className="h-5 w-5 text-primary" />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <CardTitle className="text-base font-heading">{item.title}</CardTitle>
                              <Badge variant="outline">{contentTypeLabel(item.content_type)}</Badge>
                            </div>
                          </div>
                          {item.description && (
                            <CardDescription className="pt-2 whitespace-pre-line">
                              {item.description}
                            </CardDescription>
                          )}
                        </CardHeader>
                        <CardContent>
                          <Button
                            size="sm"
                            className="gap-2"
                            disabled={openingId === item.id}
                            onClick={() => handleOpen(item)}
                          >
                            {openingId === item.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <ExternalLink className="h-4 w-4" />
                            )}
                            Abrir
                          </Button>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}
      </div>
    </AppLayout>
  );
};

export default MeusConteudos;

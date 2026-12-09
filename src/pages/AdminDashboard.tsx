import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertCircle, Calculator, ChevronDown, CreditCard, Loader2, TrendingUp, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { useAuth } from "@/hooks/useAuth";
import { databaseClient as supabase } from "@/lib/databaseClient";
import { adminDashboardStatsSchema, adminDashboardUsageClientsSchema, dashboardPeriods, type DashboardPeriod } from "@/lib/adminDashboardStats";
import { formatLocalDate } from "@/lib/calculationExport";

const chartConfig = {
  count: { label: "Conferências", color: "hsl(var(--primary))" },
};

const numberFormat = new Intl.NumberFormat("pt-BR");
const dateTimeFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

const AdminDashboard = () => {
  const { user } = useAuth();
  const [period, setPeriod] = useState<DashboardPeriod>(30);
  const [usageOpen, setUsageOpen] = useState(false);
  const [usagePage, setUsagePage] = useState(1);
  const query = useQuery({
    queryKey: ["admin-dashboard-stats", user?.id, period],
    enabled: !!user?.id,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("admin_dashboard_stats", { _days: period }).abortSignal(signal);
      if (error) throw error;
      // A partial or malformed response should never be presented as zeros.
      return adminDashboardStatsSchema.parse(data);
    },
  });
  const stats = query.data;
  const usageAsOf = stats?.usageAsOf;
  const usageQuery = useQuery({
    queryKey: ["admin-dashboard-usage-clients", user?.id, period, usageAsOf, usagePage],
    enabled: !!user?.id && usageOpen && !!usageAsOf && !query.isError,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!usageAsOf) throw new Error("A consulta de indicadores ainda não foi concluída.");
      const { data, error } = await supabase.rpc("admin_dashboard_usage_clients", {
        _days: period,
        _page: usagePage,
        _as_of: usageAsOf,
      }).abortSignal(signal);
      if (error) throw error;
      const result = adminDashboardUsageClientsSchema.parse(data);
      if (result.page !== usagePage) throw new Error("A resposta retornou uma página diferente da solicitada.");
      return result;
    },
  });
  const usage = usageQuery.data;

  const statCards = stats ? [
    {
      title: "Contas de cliente habilitadas",
      value: stats.enabledClients,
      note: `${numberFormat.format(stats.disabledClients)} desabilitadas no total de contas`,
      icon: Users,
      color: "text-green-600",
    },
    {
      title: "Clientes com acesso comercial vigente",
      value: stats.commercialClients,
      note: "Posição atual em produção; não é saldo recebido",
      icon: CreditCard,
      color: "text-blue-600",
    },
    {
      title: "Clientes que fizeram conferências",
      details: "usage" as const,
      value: stats.clientsWithUsage,
      note: "Contas distintas no período selecionado",
      icon: Activity,
      color: "text-primary",
    },
    {
      title: "Conferências no período",
      value: stats.calculationsInPeriod,
      note: "Pela data do registro, horário de Brasília",
      icon: Calculator,
      color: "text-primary",
    },
  ] : [];

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold font-heading">Painel dos Sócios</h1>
            <p className="text-muted-foreground text-sm mt-1">Uso da plataforma e visão comercial da Qu4ttuor</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium" htmlFor="dashboard-period">Período de uso</label>
            <select
              id="dashboard-period"
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={period}
              onChange={(event) => {
                const selected = Number(event.target.value);
                const nextPeriod = dashboardPeriods.find((option) => option === selected);
                if (nextPeriod !== undefined) {
                  setPeriod(nextPeriod);
                  setUsagePage(1);
                }
              }}
            >
              {dashboardPeriods.map((days) => <option key={days} value={days}>Últimos {days} dias</option>)}
            </select>
          </div>
        </div>

        {query.isPending ? (
          <div role="status" className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            Carregando indicadores…
          </div>
        ) : query.isError || !stats ? (
          <Card>
            <CardContent className="space-y-3 p-6">
              <p role="alert" className="flex items-center gap-2 font-medium">
                <AlertCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
                Não foi possível carregar os indicadores.
              </p>
              <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                {query.isFetching ? "Carregando…" : "Tentar novamente"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {statCards.map((stat) => (
                <Card key={stat.title}>
                  {"details" in stat ? (
                    <button
                      type="button"
                      className="block h-full w-full rounded-lg p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:bg-muted/40"
                      aria-label={stat.title}
                      aria-describedby="dashboard-usage-count"
                      aria-expanded={usageOpen}
                      aria-controls="dashboard-usage-clients"
                      onClick={() => {
                        if (!usageOpen) setUsagePage(1);
                        setUsageOpen(!usageOpen);
                      }}
                    >
                      <span className="mb-3 flex items-center justify-between">
                        <stat.icon className={`h-5 w-5 ${stat.color}`} aria-hidden="true" />
                        <ChevronDown className={`h-4 w-4 transition-transform ${usageOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                      </span>
                      <span className="block font-heading text-2xl font-bold" id="dashboard-usage-count">
                        {numberFormat.format(stat.value)}
                      </span>
                      <span className="mt-1 block text-sm font-medium">{stat.title}</span>
                      <span className="block text-xs text-muted-foreground">{stat.note}</span>
                      <span className="mt-2 block text-xs font-medium text-primary">
                        {usageOpen ? "Ocultar lista de clientes" : "Ver lista de clientes"}
                      </span>
                    </button>
                  ) : (
                    <CardContent className="p-5">
                      <stat.icon className={`mb-3 h-5 w-5 ${stat.color}`} aria-hidden="true" />
                      <p className="font-heading text-2xl font-bold">{numberFormat.format(stat.value)}</p>
                      <p className="mt-1 text-sm font-medium">{stat.title}</p>
                      <p className="text-xs text-muted-foreground">{stat.note}</p>
                    </CardContent>
                  )}
                </Card>
              ))}
            </div>

            <section id="dashboard-usage-clients" hidden={!usageOpen} aria-labelledby="dashboard-usage-title">
              {usageOpen && (
                <Card>
                  <CardHeader>
                    <CardTitle id="dashboard-usage-title" className="text-base font-heading">
                      Clientes com conferências no período
                    </CardTitle>
                    <CardDescription>Últimos {period} dias, incluindo hoje, no horário de Brasília.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {usageQuery.isPending ? (
                      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Carregando lista de clientes…
                      </p>
                    ) : usageQuery.isError || !usage ? (
                      <div className="space-y-3">
                        <p role="alert" className="flex items-center gap-2 text-sm font-medium">
                          <AlertCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
                          Não foi possível carregar a lista de clientes.
                        </p>
                        <Button variant="outline" size="sm" disabled={usageQuery.isFetching} onClick={() => void usageQuery.refetch()}>
                          {usageQuery.isFetching ? "Carregando…" : "Tentar novamente"}
                        </Button>
                      </div>
                    ) : usage.totalClients === 0 ? (
                      <p className="text-sm text-muted-foreground">Nenhum cliente fez conferências neste período.</p>
                    ) : (
                      <div className="space-y-4">
                        {usage.clients.length > 0 ? (
                          <ul className="divide-y">
                            {usage.clients.map((client) => (
                              <li key={client.userId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
                                <div className="min-w-0 flex-1">
                                  <p className="break-words text-sm font-medium">{client.label}</p>
                                  {client.name && <p className="break-words text-xs text-muted-foreground">{client.name}</p>}
                                </div>
                                <div className="text-sm">
                                  <p className="font-medium tabular-nums">
                                    {numberFormat.format(client.conferenceCount)} {client.conferenceCount === 1 ? "conferência" : "conferências"}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    Última: <time dateTime={client.lastConferenceAt}>
                                      {dateTimeFormat.format(new Date(client.lastConferenceAt))}
                                    </time>
                                  </p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-sm text-muted-foreground">Nenhum cliente nesta página.</p>
                        )}
                        <nav aria-label="Paginação da lista de clientes" className="flex flex-wrap items-center justify-between gap-3">
                          <p role="status" className="text-sm text-muted-foreground">
                            {numberFormat.format(usage.totalClients)} {usage.totalClients === 1 ? "cliente" : "clientes"} · Página {usage.page}
                          </p>
                          <div className="flex items-center gap-2">
                            <Button variant="outline" size="sm" disabled={usage.page <= 1} onClick={() => setUsagePage(usage.page - 1)}>
                              Anterior
                            </Button>
                            <Button variant="outline" size="sm" disabled={usage.page * usage.pageSize >= usage.totalClients} onClick={() => setUsagePage(usage.page + 1)}>
                              Próxima
                            </Button>
                          </div>
                        </nav>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </section>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base font-heading">
                  <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
                  Clientes por plano ou produto
                </CardTitle>
                <CardDescription>
                  Assinaturas e compras avulsas com acesso vigente em produção. Um cliente pode aparecer em mais de um produto.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {stats.accessByPlan.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum acesso comercial vigente.</p>
                ) : (
                  <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {stats.accessByPlan.map((plan) => (
                      <div key={plan.code} className="flex items-start justify-between gap-3 rounded-md border px-4 py-3">
                        <dt className="text-sm font-medium">{plan.label}</dt>
                        <dd className="font-semibold tabular-nums">{numberFormat.format(plan.clients)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base font-heading">
                    <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
                    {period === 7 ? "Conferências por dia" : "Conferências em blocos de 7 dias"}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {stats.calculationsInPeriod > 0 ? (
                    <ChartContainer config={chartConfig} className="h-64 w-full">
                      <BarChart data={stats.series.map((row) => ({
                        ...row,
                        label: formatLocalDate(row.startDate).slice(0, 5),
                      }))}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                        <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                        <ChartTooltip content={<ChartTooltipContent />} />
                        <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ChartContainer>
                  ) : (
                    <p className="py-10 text-center text-sm text-muted-foreground">Nenhuma conferência registrada neste período.</p>
                  )}
                </CardContent>
              </Card>

              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base font-heading">
                    <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
                    Conferências recentes
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {stats.recentCalculations.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma atividade de cliente neste período.</p>
                  ) : (
                    <ul className="space-y-3">
                      {stats.recentCalculations.map((item) => (
                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0">
                          <div className="min-w-0">
                            <p className="break-words text-sm font-medium">{item.client}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.status || "Conferência registrada"} · {formatLocalDate(item.date)}
                            </p>
                          </div>
                          <time className="text-xs text-muted-foreground" dateTime={item.createdAt}>
                            {dateTimeFormat.format(new Date(item.createdAt))}
                          </time>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
};

export default AdminDashboard;

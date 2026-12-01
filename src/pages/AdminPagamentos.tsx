import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { formatDateTime } from "@/lib/calculationExport";

type PaymentEvent = {
  event_id: string;
  event_type: string;
  environment: string;
  status: string;
  attempts: number | null;
  error: string | null;
  received_at: string;
  processed_at: string | null;
};

type EventsResult = { events: PaymentEvent[]; counts: Record<string, number> };
type SyncResult = { synced?: number; failures?: { object_id: string; reason: string }[]; error?: string };

const statusLabels: Record<string, string> = {
  pendente: "Pendente", processado: "Processado", falha: "Falha", recusado: "Recusado", ignorado: "Ignorado",
};

/** Monitoramento de pagamentos (somente Dono): eventos e ressincronização dos contratos. */
const AdminPagamentos = () => {
  const [data, setData] = useState<EventsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [filter, setFilter] = useState<string>("todos");

  const load = useCallback(async () => {
    setLoading(true);
    const { data: result, error } = await supabase.functions.invoke<EventsResult>("payments-admin", { body: { action: "events" } });
    if (error || !result) {
      toast({ title: "Não foi possível carregar os eventos", variant: "destructive" });
    } else {
      setData(result);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const sync = async () => {
    setSyncing(true);
    const { data: result, error } = await supabase.functions.invoke<SyncResult>("payments-admin", { body: { action: "sync" } });
    setSyncing(false);
    if (error || !result || result.error) {
      toast({ title: "Não foi possível sincronizar", description: result?.error ?? undefined, variant: "destructive" });
      return;
    }
    toast({
      title: `${result.synced ?? 0} assinatura(s) conferida(s) na Stripe`,
      description: result.failures?.length ? `${result.failures.length} com falha: ${result.failures.map((f) => f.object_id).join(", ")}` : undefined,
      variant: result.failures?.length ? "destructive" : "default",
    });
    void load();
  };

  const failed = data?.counts?.falha ?? 0;
  const pending = data?.counts?.pendente ?? 0;
  const events = (data?.events ?? []).filter((e) => filter === "todos" || e.status === filter);

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold font-heading">Pagamentos</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Eventos recebidos da Stripe e conferência dos contratos com o estado atual no provedor.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={"h-4 w-4 mr-1 " + (loading ? "animate-spin" : "")} /> Atualizar
            </Button>
            <Button size="sm" onClick={() => void sync()} disabled={syncing}>
              {syncing ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}
              Sincronizar assinaturas
            </Button>
          </div>
        </div>

        {(failed > 0 || pending > 0) && (
          <Card className="border-destructive/40">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" /> Atenção necessária
              </CardTitle>
              <CardDescription>
                {failed > 0 && `${failed} evento(s) em falha. `}
                {pending > 0 && `${pending} evento(s) pendente(s). `}
                Corrija a causa e sincronize as assinaturas para alinhar os contratos com a Stripe.
              </CardDescription>
            </CardHeader>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center gap-2">
              {["todos", "falha", "pendente", "processado", "recusado", "ignorado"].map((s) => (
                <Button key={s} size="sm" variant={filter === s ? "default" : "outline"} onClick={() => setFilter(s)}>
                  {s === "todos" ? "Todos" : statusLabels[s]}
                  {s !== "todos" && data?.counts?.[s] ? ` (${data.counts[s]})` : ""}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {loading && !data ? (
              <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : events.length === 0 ? (
              <p className="text-center text-muted-foreground py-12 text-sm">Nenhum evento nesta situação.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Recebido em</TableHead>
                    <TableHead>Evento</TableHead>
                    <TableHead>Ambiente</TableHead>
                    <TableHead>Tentativas</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>Erro</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((e) => (
                    <TableRow key={`${e.environment}-${e.event_id}`}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">{formatDateTime(e.received_at)}</TableCell>
                      <TableCell className="font-mono text-xs">{e.event_type}</TableCell>
                      <TableCell className="text-xs">{e.environment === "production" ? "Produção" : "Teste"}</TableCell>
                      <TableCell className="font-mono text-xs">{e.attempts ?? "—"}</TableCell>
                      <TableCell>
                        <Badge variant={e.status === "falha" ? "destructive" : e.status === "processado" ? "default" : "secondary"}
                          className={e.status === "processado" ? "bg-green-600" : ""}>
                          {statusLabels[e.status] ?? e.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[280px] truncate" title={e.error ?? undefined}>{e.error ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};

export default AdminPagamentos;

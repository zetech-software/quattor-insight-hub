import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";

type CatalogPlan = {
  code: string;
  name: string;
  description: string | null;
  features: string[];
  billing_period: "mensal" | "anual";
  checkout_mode: "subscription" | "payment";
  amount_cents: number | null;
  currency: string;
  product: "diesel" | "news" | "course";
  monthly_calculation_limit: number | null;
  unlimited_calculations: boolean;
  stripe_product_id: string | null;
  stripe_price_id: string | null;
  environment: "test" | "production";
  is_recommended: boolean;
  is_active: boolean;
  sort_order: number;
};

type Result = { data: CatalogPlan[] | null; error: { message: string } | null };
type Query = {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  order(column: string, options: { ascending: boolean }): Promise<Result>;
  upsert(values: Record<string, unknown>[], options: { onConflict: string }): Promise<{ error: { message: string } | null }>;
};
const plans = () => supabase.from("subscription_plans") as unknown as Query;

const empty: CatalogPlan = {
  code: "", name: "", description: null, features: [], billing_period: "mensal", checkout_mode: "subscription",
  amount_cents: null, currency: "brl", product: "diesel", monthly_calculation_limit: null, unlimited_calculations: false,
  stripe_product_id: null, stripe_price_id: null, environment: "production", is_recommended: false, is_active: false, sort_order: 0,
};

const productLabels: Record<CatalogPlan["product"], string> = { diesel: "Calculadora Diesel", news: "Biblioteca News", course: "Minicurso" };

/**
 * Catálogo comercial (somente Dono). Liga cada plano ao produto, à franquia e ao
 * preço cadastrado na Stripe do ambiente correspondente. Nenhum preço é criado
 * ou alterado na Stripe por aqui.
 */
const AdminCatalogo = () => {
  const [rows, setRows] = useState<CatalogPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CatalogPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const [featuresText, setFeaturesText] = useState("");
  const [limitText, setLimitText] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await plans()
      .select("code, name, description, features, billing_period, checkout_mode, amount_cents, currency, product, monthly_calculation_limit, unlimited_calculations, stripe_product_id, stripe_price_id, environment, is_recommended, is_active, sort_order")
      .eq("environment", import.meta.env.PROD ? "production" : "test")
      .order("sort_order", { ascending: true });
    if (error) toast({ title: "Erro ao carregar o catálogo", description: error.message, variant: "destructive" });
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const open = (row: CatalogPlan | null) => {
    const value = row ?? { ...empty, environment: import.meta.env.PROD ? "production" : "test" };
    setEditing(value);
    setFeaturesText(value.features.join("\n"));
    setLimitText(value.monthly_calculation_limit === null ? "" : String(value.monthly_calculation_limit));
  };

  const save = async () => {
    if (!editing) return;
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(editing.code)) { toast({ title: "Código inválido", variant: "destructive" }); return; }
    setSaving(true);
    const { error } = await plans().upsert([{
      ...editing,
      amount_cents: editing.amount_cents === null ? null : Math.round(editing.amount_cents),
      description: editing.description || null,
      features: featuresText.split("\n").map((f) => f.trim()).filter(Boolean),
      monthly_calculation_limit: limitText.trim() === "" ? null : Number(limitText),
      stripe_product_id: editing.stripe_product_id?.trim() || null,
      stripe_price_id: editing.stripe_price_id?.trim() || null,
    }], { onConflict: "environment,code" });
    setSaving(false);
    if (error) { toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Catálogo atualizado" });
    setEditing(null);
    void load();
  };

  const field = (key: keyof CatalogPlan, value: unknown) => setEditing((e) => (e ? { ...e, [key]: value } : e));

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold font-heading">Catálogo</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Planos, franquias e vínculo com os preços da Stripe ({import.meta.env.PROD ? "produção" : "teste"}). Os preços são cadastrados na Stripe.
            </p>
          </div>
          <Button size="sm" onClick={() => open(null)}><Plus className="h-4 w-4 mr-1" /> Novo plano</Button>
        </div>

        <Card>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Plano</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead>Periodicidade</TableHead>
                    <TableHead className="text-right">Preço</TableHead>
                    <TableHead>Limite/mês</TableHead>
                    <TableHead>Preço Stripe</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={`${r.environment}-${r.code}`}>
                      <TableCell>
                        <p className="font-medium">{r.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">{r.code}</p>
                      </TableCell>
                      <TableCell>{productLabels[r.product]}</TableCell>
                      <TableCell>{r.checkout_mode === "payment" ? "Pagamento único" : r.billing_period === "anual" ? "Anual" : "Mensal"}</TableCell>
                      <TableCell className="text-right font-mono">{r.amount_cents === null ? "—" : (r.amount_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: (r.currency || "brl").toUpperCase() })}</TableCell>
                      <TableCell className="font-mono">{r.unlimited_calculations ? "Ilimitado" : r.monthly_calculation_limit ?? "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.stripe_price_id ? <Badge variant="outline" className="font-mono">vinculado</Badge> : <span>sem vínculo</span>}
                      </TableCell>
                      <TableCell><Badge variant={r.is_active ? "default" : "secondary"}>{r.is_active ? "Ativo" : "Inativo"}</Badge></TableCell>
                      <TableCell><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => open(r)} title="Editar"><Pencil className="h-4 w-4" /></Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">Plano do catálogo</DialogTitle>
            <CardDescription>Somente planos ativos, com valor e preço Stripe vinculados, são oferecidos na página de assinatura.</CardDescription>
          </DialogHeader>
          {editing && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5"><Label htmlFor="cat-code">Código</Label><Input id="cat-code" value={editing.code} onChange={(e) => field("code", e.target.value)} placeholder="diesel_basico_mensal" /></div>
              <div className="space-y-1.5"><Label htmlFor="cat-name">Nome</Label><Input id="cat-name" value={editing.name} onChange={(e) => field("name", e.target.value)} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="cat-desc">Descrição</Label><Input id="cat-desc" value={editing.description ?? ""} onChange={(e) => field("description", e.target.value)} /></div>
              <div className="space-y-1.5">
                <Label htmlFor="cat-product">Produto</Label>
                <select id="cat-product" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={editing.product}
                  onChange={(e) => field("product", e.target.value)}>
                  <option value="diesel">Calculadora Diesel</option><option value="news">Biblioteca News</option><option value="course">Minicurso</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cat-mode">Cobrança</Label>
                <select id="cat-mode" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={editing.checkout_mode}
                  onChange={(e) => field("checkout_mode", e.target.value)} disabled={editing.product === "course"}>
                  <option value="subscription">Assinatura</option><option value="payment">Pagamento único</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cat-period">Periodicidade</Label>
                <select id="cat-period" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={editing.billing_period}
                  onChange={(e) => field("billing_period", e.target.value)} disabled={editing.checkout_mode === "payment"}>
                  <option value="mensal">Mensal</option><option value="anual">Anual</option>
                </select>
              </div>
              <div className="space-y-1.5"><Label htmlFor="cat-price">Valor (R$)</Label><Input id="cat-price" type="number" step="0.01" min={0} value={editing.amount_cents === null ? "" : editing.amount_cents / 100} onChange={(e) => field("amount_cents", e.target.value === "" ? null : Math.round(Number(e.target.value) * 100))} /></div>
              <div className="space-y-1.5"><Label htmlFor="cat-limit">Inserções por mês (vazio = sem limite)</Label><Input id="cat-limit" type="number" min={0} value={limitText} onChange={(e) => setLimitText(e.target.value)} disabled={editing.product !== "diesel" || editing.unlimited_calculations} /></div>
              <div className="space-y-1.5"><Label htmlFor="cat-currency">Moeda</Label><Input id="cat-currency" value={editing.currency} onChange={(e) => field("currency", e.target.value.toLowerCase())} /></div>
              <div className="space-y-1.5"><Label htmlFor="cat-sort">Ordem</Label><Input id="cat-sort" type="number" value={editing.sort_order} onChange={(e) => field("sort_order", Number(e.target.value))} /></div>
              <div className="space-y-1.5"><Label htmlFor="cat-prod">ID do produto Stripe</Label><Input id="cat-prod" value={editing.stripe_product_id ?? ""} onChange={(e) => field("stripe_product_id", e.target.value)} placeholder="prod_…" /></div>
              <div className="space-y-1.5"><Label htmlFor="cat-priceid">ID do preço Stripe</Label><Input id="cat-priceid" value={editing.stripe_price_id ?? ""} onChange={(e) => field("stripe_price_id", e.target.value)} placeholder="price_…" /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="cat-features">Diferenciais (um por linha)</Label><textarea id="cat-features" className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[80px]" value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.is_active} onChange={(e) => field("is_active", e.target.checked)} /> Ativo</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.is_recommended} onChange={(e) => field("is_recommended", e.target.checked)} /> Recomendado</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.unlimited_calculations} onChange={(e) => field("unlimited_calculations", e.target.checked)} disabled={editing.product !== "diesel"} /> Inserções ilimitadas</label>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancelar</Button>
                <Button onClick={() => void save()} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null} Salvar</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
};

export default AdminCatalogo;

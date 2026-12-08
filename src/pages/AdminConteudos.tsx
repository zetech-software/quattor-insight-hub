import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import {
  CONTENT_BUCKET,
  CONTENT_COLUMNS,
  CONTENT_TYPES,
  CONTENT_TYPE_LABELS,
  type ContentItem,
  type ContentType,
  buildStoragePath,
  contentTypeLabel,
  openContentItem,
  validateContentForm,
} from "@/lib/contentItems";

interface FormState {
  id: string | null;
  title: string;
  contentType: ContentType;
  description: string;
  planCode: string;
  sortOrder: string;
  isActive: boolean;
  source: "upload" | "link";
  url: string;
  file: File | null;
  storedPath: string | null;
  storedName: string | null;
}

const emptyForm: FormState = {
  id: null,
  title: "",
  contentType: "ebook",
  description: "",
  planCode: "",
  sortOrder: "0",
  isActive: true,
  source: "upload",
  url: "",
  file: null,
  storedPath: null,
  storedName: null,
};

const AdminConteudos = () => {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  // Suporte só acompanha; cadastro, edição e exclusão ficam com administrador e gestor.
  const canManage = role === "admin" || role === "manager";

  const [form, setForm] = useState<FormState | null>(null);
  const [toDelete, setToDelete] = useState<ContentItem | null>(null);

  const itemsQuery = useQuery({
    queryKey: ["admin-content-items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("content_items")
        .select(CONTENT_COLUMNS)
        .order("plan_code")
        .order("sort_order")
        .order("title");
      if (error) throw error;
      return (data ?? []) as ContentItem[];
    },
  });

  const plansQuery = useQuery({
    queryKey: ["admin-content-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subscription_plans")
        .select("code, name, environment, sort_order")
        .order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });

  // O mesmo código existe no catálogo de teste e no real: o conteúdo vale para os dois.
  const plans = useMemo(() => {
    const map = new Map<string, string>();
    for (const plan of plansQuery.data ?? []) {
      if (!map.has(plan.code) || plan.environment === "production") map.set(plan.code, plan.name);
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [plansQuery.data]);

  const planName = (code: string) => plans.find((p) => p.code === code)?.name ?? code;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-content-items"] });
    queryClient.invalidateQueries({ queryKey: ["my-content-items"] });
  };

  const startEdit = (item: ContentItem) =>
    setForm({
      id: item.id,
      title: item.title,
      contentType: item.content_type,
      description: item.description ?? "",
      planCode: item.plan_code,
      sortOrder: String(item.sort_order),
      isActive: item.is_active,
      source: item.storage_path ? "upload" : "link",
      url: item.file_url ?? "",
      file: null,
      storedPath: item.storage_path,
      storedName: item.file_name,
    });

  const saveMutation = useMutation({
    mutationFn: async (current: FormState) => {
      let uploadedPath: string | null = null;
      try {
        let storagePath = current.source === "upload" ? current.storedPath : null;
        let fileName = current.source === "upload" ? current.storedName : null;

        if (current.source === "upload" && current.file) {
          uploadedPath = buildStoragePath(current.file.name);
          const { error: uploadError } = await supabase.storage
            .from(CONTENT_BUCKET)
            .upload(uploadedPath, current.file, { contentType: current.file.type || undefined });
          if (uploadError) throw uploadError;
          storagePath = uploadedPath;
          fileName = current.file.name;
        }

        const sortOrder = Number.parseInt(current.sortOrder, 10);
        const row = {
          title: current.title.trim(),
          content_type: current.contentType,
          description: current.description.trim() || null,
          plan_code: current.planCode,
          sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
          is_active: current.isActive,
          file_url: current.source === "link" ? current.url.trim() : null,
          storage_path: storagePath,
          file_name: fileName,
        };

        const { error } = current.id
          ? await supabase.from("content_items").update(row).eq("id", current.id)
          : await supabase.from("content_items").insert({ ...row, created_by: user?.id ?? null });
        if (error) throw error;

        // Arquivo antigo substituído (ou trocado por link) sai do armazenamento.
        if (current.storedPath && current.storedPath !== storagePath) {
          await supabase.storage.from(CONTENT_BUCKET).remove([current.storedPath]);
        }
        return current.id;
      } catch (err) {
        if (uploadedPath) await supabase.storage.from(CONTENT_BUCKET).remove([uploadedPath]);
        throw err;
      }
    },
    onSuccess: (id) => {
      toast({ title: id ? "Conteúdo atualizado" : "Conteúdo cadastrado" });
      setForm(null);
      refresh();
    },
    onError: (err) => {
      toast({
        title: "Não foi possível salvar",
        description: err instanceof Error ? err.message : "Tente novamente em instantes.",
        variant: "destructive",
      });
    },
  });
  const saving = saveMutation.isPending;

  const handleSave = () => {
    if (!form || !canManage) return;
    const problem = validateContentForm({
      title: form.title,
      planCode: form.planCode,
      source: form.source,
      url: form.url,
      hasFile: !!form.file,
      hasStoredFile: !!form.storedPath,
    });
    if (problem) {
      toast({ title: "Revise o cadastro", description: problem, variant: "destructive" });
      return;
    }
    saveMutation.mutate(form);
  };

  const deleteMutation = useMutation({
    mutationFn: async (item: ContentItem) => {
      const { error } = await supabase.from("content_items").delete().eq("id", item.id);
      if (error) throw error;
      if (item.storage_path) {
        await supabase.storage.from(CONTENT_BUCKET).remove([item.storage_path]);
      }
    },
    onSuccess: () => {
      toast({ title: "Conteúdo excluído" });
      refresh();
    },
    onError: (err) => {
      toast({
        title: "Não foi possível excluir",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    },
    onSettled: () => setToDelete(null),
  });
  const deleting = deleteMutation.isPending;

  const handleDelete = () => {
    if (!toDelete || !canManage) return;
    deleteMutation.mutate(toDelete);
  };

  const handleOpen = async (item: ContentItem) => {
    const ok = await openContentItem(item);
    if (!ok) {
      toast({ title: "Não foi possível abrir o conteúdo", variant: "destructive" });
    }
  };

  const items = itemsQuery.data ?? [];

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold font-heading">Conteúdos</h1>
            <p className="text-sm text-muted-foreground">
              Materiais entregues aos clientes conforme o plano pago.
            </p>
          </div>
          {canManage && (
            <Button className="gap-2" onClick={() => setForm({ ...emptyForm })}>
              <Plus className="h-4 w-4" />
              Novo conteúdo
            </Button>
          )}
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-heading">Itens cadastrados</CardTitle>
          </CardHeader>
          <CardContent>
            {itemsQuery.isLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : itemsQuery.isError ? (
              <p className="text-center text-muted-foreground py-12">
                Não foi possível carregar os conteúdos.
              </p>
            ) : items.length === 0 ? (
              <p className="text-center text-muted-foreground py-12">
                Nenhum conteúdo cadastrado ainda.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ordem</TableHead>
                      <TableHead>Título</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Plano</TableHead>
                      <TableHead>Origem</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-xs">{item.sort_order}</TableCell>
                        <TableCell className="text-sm font-medium max-w-[280px]">
                          <span className="block truncate" title={item.title}>{item.title}</span>
                        </TableCell>
                        <TableCell className="text-sm">{contentTypeLabel(item.content_type)}</TableCell>
                        <TableCell className="text-sm">
                          <span className="block">{planName(item.plan_code)}</span>
                          <span className="block text-xs text-muted-foreground font-mono">{item.plan_code}</span>
                        </TableCell>
                        <TableCell className="text-sm max-w-[200px]">
                          <span className="block truncate" title={item.file_name ?? item.file_url ?? ""}>
                            {item.storage_path ? `Arquivo: ${item.file_name ?? "enviado"}` : "Link"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant={item.is_active ? "default" : "secondary"}>
                            {item.is_active ? "Ativo" : "Inativo"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Abrir ${item.title}`}
                            onClick={() => handleOpen(item)}
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Button>
                          {canManage && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Editar ${item.title}`}
                                onClick={() => startEdit(item)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Excluir ${item.title}`}
                                onClick={() => setToDelete(item)}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!form} onOpenChange={(open) => !open && !saving && setForm(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">
              {form?.id ? "Editar conteúdo" : "Novo conteúdo"}
            </DialogTitle>
            <DialogDescription>
              Só clientes com o plano escolhido pago e vigente enxergam este item.
            </DialogDescription>
          </DialogHeader>

          {form && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="content-title">Título</Label>
                <Input
                  id="content-title"
                  value={form.title}
                  maxLength={200}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="content-type">Tipo</Label>
                  <Select
                    value={form.contentType}
                    onValueChange={(value) => setForm({ ...form, contentType: value as ContentType })}
                  >
                    <SelectTrigger id="content-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONTENT_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {CONTENT_TYPE_LABELS[type]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="content-plan">Plano que libera</Label>
                  <Select
                    value={form.planCode}
                    onValueChange={(value) => setForm({ ...form, planCode: value })}
                  >
                    <SelectTrigger id="content-plan">
                      <SelectValue placeholder="Escolha o plano" />
                    </SelectTrigger>
                    <SelectContent>
                      {plans.map((plan) => (
                        <SelectItem key={plan.code} value={plan.code}>
                          {plan.name} ({plan.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="content-description">Descrição</Label>
                <Textarea
                  id="content-description"
                  rows={3}
                  value={form.description}
                  maxLength={2000}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Origem do material</Label>
                <RadioGroup
                  value={form.source}
                  onValueChange={(value) => setForm({ ...form, source: value as "upload" | "link" })}
                  className="flex gap-6"
                >
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="upload" id="source-upload" />
                    <Label htmlFor="source-upload" className="font-normal">Enviar arquivo</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="link" id="source-link" />
                    <Label htmlFor="source-link" className="font-normal">Usar link</Label>
                  </div>
                </RadioGroup>
              </div>

              {form.source === "upload" ? (
                <div className="space-y-2">
                  <Label htmlFor="content-file">Arquivo</Label>
                  <Input
                    key="content-file"
                    id="content-file"
                    type="file"
                    onChange={(e) => setForm({ ...form, file: e.target.files?.[0] ?? null })}
                  />
                  {form.storedName && !form.file && (
                    <p className="text-xs text-muted-foreground">
                      Arquivo atual: {form.storedName}. Escolha outro apenas para substituir.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="content-url">Link</Label>
                  <Input
                    key="content-url"
                    id="content-url"
                    type="url"
                    placeholder="https://"
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                  />
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 items-end">
                <div className="space-y-2">
                  <Label htmlFor="content-order">Ordem</Label>
                  <Input
                    id="content-order"
                    type="number"
                    value={form.sortOrder}
                    onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                  />
                </div>
                <div className="flex items-center gap-3 pb-2">
                  <Switch
                    id="content-active"
                    checked={form.isActive}
                    onCheckedChange={(checked) => setForm({ ...form, isActive: checked })}
                  />
                  <Label htmlFor="content-active" className="font-normal">Visível para os clientes</Label>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setForm(null)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleSave} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(open) => !open && !deleting && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir conteúdo?</AlertDialogTitle>
            <AlertDialogDescription>
              "{toDelete?.title}" deixará de aparecer para os clientes e o arquivo enviado será removido.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={deleting} onClick={handleDelete}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
};

export default AdminConteudos;

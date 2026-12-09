import { useState, type FormEvent } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { FunctionsHttpError } from "@supabase/supabase-js";

type NewAccountRole = "admin" | "tech" | "client";

export function StaffInviteDialog() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [verifiedRecipient, setVerifiedRecipient] = useState(false);
  const [role, setRole] = useState<NewAccountRole>("admin");
  const [errorText, setErrorText] = useState("");

  const provision = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorText("");
    try {
      const { data, error } = await supabase.functions.invoke<{ success: true }>(
        "manage-staff",
        { body: { fullName, email, role, temporaryPassword, verifiedRecipient } },
      );
      if (error || !data?.success) {
        const response = error instanceof FunctionsHttpError
          ? await error.context.json().catch(() => null)
          : null;
        setErrorText(typeof response?.error === "string" ? response.error : "Não foi possível preparar o acesso.");
        return;
      }

      toast({
        title: "Conta preparada",
        description: "Nenhum e-mail foi enviado. A senha temporária deverá ser trocada no primeiro acesso.",
      });
      setFullName("");
      setEmail("");
      setRole("admin");
      setVerifiedRecipient(false);
      setOpen(false);
    } catch {
      setErrorText("Não foi possível confirmar a preparação. Confira a conta antes de tentar de novo.");
    } finally {
      setTemporaryPassword("");
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (!busy) {
        setErrorText("");
        setTemporaryPassword("");
        setVerifiedRecipient(false);
        setOpen(next);
      }
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"><UserPlus className="mr-1 h-4 w-4" />Preparar acesso sem e-mail</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Preparar acesso individual</DialogTitle>
          <DialogDescription>
            O login não precisa ter caixa de e-mail. Nenhuma mensagem será enviada. Use uma senha temporária exclusiva e entregue ao titular pelo canal seguro combinado.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={provision}>
          <div className="space-y-1">
            <Label htmlFor="staff-full-name">Nome completo</Label>
            <Input id="staff-full-name" autoComplete="off" maxLength={120} value={fullName}
              onChange={(e) => setFullName(e.target.value)} disabled={busy} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-email">Login (formato de e-mail)</Label>
            <Input id="staff-email" type="email" autoComplete="off" maxLength={254} value={email}
              onChange={(e) => { setEmail(e.target.value); setVerifiedRecipient(false); }} disabled={busy} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-role">Perfil</Label>
            <select id="staff-role" value={role} disabled={busy}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              onChange={(e) => setRole(e.target.value === "tech" ? "tech" : e.target.value === "client" ? "client" : "admin")}>
              <option value="admin">Proprietário</option>
              <option value="tech">Equipe Técnica (somente consulta)</option>
              <option value="client">Cliente</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-password">Senha temporária</Label>
            <Input id="staff-password" type="password" autoComplete="new-password" minLength={16} maxLength={72}
              value={temporaryPassword} onChange={(e) => setTemporaryPassword(e.target.value)} disabled={busy} required />
            <p className="text-xs text-muted-foreground">Pelo menos 16 caracteres, com letras, números e símbolos.</p>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={verifiedRecipient} disabled={busy}
              onChange={(e) => setVerifiedRecipient(e.target.checked)} required />
            Confirmei a identidade do titular e que este login foi reservado para ele.
          </label>
          {errorText && <p role="alert" className="text-sm text-destructive">{errorText}</p>}
          <Button type="submit" className="w-full" disabled={busy || !verifiedRecipient}>
            {busy ? "Preparando..." : "Criar acesso individual"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

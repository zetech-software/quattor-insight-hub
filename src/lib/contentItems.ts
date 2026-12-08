import { supabase } from "@/integrations/supabase/client";

/** Conteúdo pago entregue dentro da plataforma. O acesso é decidido no banco (RLS), nunca aqui. */
export const CONTENT_BUCKET = "paid-content";

export const CONTENT_TYPES = ["ebook", "video", "modulo", "arquivo"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  ebook: "E-book",
  video: "Vídeo",
  modulo: "Módulo",
  arquivo: "Arquivo",
};

export interface ContentItem {
  id: string;
  title: string;
  content_type: ContentType;
  description: string | null;
  file_url: string | null;
  storage_path: string | null;
  file_name: string | null;
  plan_code: string;
  sort_order: number;
  is_active: boolean;
}

export const CONTENT_COLUMNS =
  "id, title, content_type, description, file_url, storage_path, file_name, plan_code, sort_order, is_active";

export const contentTypeLabel = (type: string): string =>
  CONTENT_TYPE_LABELS[type as ContentType] ?? type;

export const isValidContentUrl = (value: string): boolean => /^https?:\/\/\S+$/i.test(value.trim());

/** Caminho único por envio; o nome original fica só como referência legível. */
export function buildStoragePath(fileName: string, id: string = crypto.randomUUID()): string {
  const safe = fileName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-120);
  return `${id}/${safe || "arquivo"}`;
}

export interface ContentFormInput {
  title: string;
  planCode: string;
  source: "upload" | "link";
  url: string;
  hasFile: boolean;
  hasStoredFile: boolean;
}

/** Devolve a mensagem de erro do cadastro, ou null quando está tudo certo. */
export function validateContentForm(input: ContentFormInput): string | null {
  if (!input.title.trim()) return "Informe o título do conteúdo.";
  if (!input.planCode.trim()) return "Escolha o plano que libera este conteúdo.";
  if (input.source === "link") {
    if (!isValidContentUrl(input.url)) return "Informe um link válido, começando com http:// ou https://.";
  } else if (!input.hasFile && !input.hasStoredFile) {
    return "Selecione o arquivo para enviar.";
  }
  return null;
}

/** Endereço para abrir o item: link externo ou endereço temporário (10 min) do arquivo privado. */
export async function resolveContentUrl(
  item: Pick<ContentItem, "file_url" | "storage_path">,
): Promise<string | null> {
  if (item.storage_path) {
    const { data, error } = await supabase.storage
      .from(CONTENT_BUCKET)
      .createSignedUrl(item.storage_path, 600);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  }
  return item.file_url && isValidContentUrl(item.file_url) ? item.file_url : null;
}

/** Abre o item em nova aba; a aba é criada antes da espera para não ser bloqueada pelo navegador. */
export async function openContentItem(
  item: Pick<ContentItem, "file_url" | "storage_path">,
): Promise<boolean> {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  const url = await resolveContentUrl(item);
  if (!url) {
    tab?.close();
    return false;
  }
  if (tab) tab.location.href = url;
  else window.location.assign(url);
  return true;
}

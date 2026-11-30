import { supabase } from "@/integrations/supabase/client";

// Tipos locais das tabelas criadas em 20261130120000_consolidation_access_assistant_and_content.sql.
// Devem ser substituídos pelos tipos gerados quando o ambiente de homologação for criado.

export type CourseModule = {
  code: string;
  title: string;
  description: string | null;
  duration_minutes: number;
  is_published: boolean;
  sort_order: number;
};

export type NewsPost = {
  id: string;
  title: string;
  summary: string | null;
  body: string;
  published_at: string | null;
};

export type CourseContract = {
  plan_code: string;
  status: string;
  access_until: string | null;
};

type Rows<T> = Promise<{ data: T[] | null; error: { message: string } | null }>;
type One<T> = Promise<{ data: T | null; error: { message: string } | null }>;
type Chain<T> = {
  select(columns: string): Filter<T>;
  eq(column: string, value: unknown): Filter<T>;
};
type Filter<T> = {
  eq(column: string, value: unknown): Filter<T>;
  order(column: string, options: { ascending: boolean }): Rows<T>;
  single(): One<T>;
};

const table = <T>(name: string): Chain<T> => supabase.from(name as never) as unknown as Chain<T>;

export async function fetchCourseModules(): Promise<CourseModule[]> {
  const { data, error } = await table<CourseModule>("course_modules")
    .select("code, title, description, duration_minutes, is_published, sort_order")
    .eq("is_published", true)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function fetchCourseContracts(): Promise<CourseContract[]> {
  const { data, error } = await table<CourseContract>("stripe_contracts")
    .select("plan_code, status, access_until")
    .eq("mode", "payment")
    .order("plan_code", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export function courseAccess(contract: CourseContract | undefined, now = Date.now()):
  { allowed: false } | { allowed: true; until: string } {
  if (!contract || contract.status !== "paid" || !contract.access_until) return { allowed: false };
  return Date.parse(contract.access_until) > now ? { allowed: true, until: contract.access_until } : { allowed: false };
}

/** O endereço do vídeo só é devolvido pelo servidor, depois de conferir o direito de acesso. */
export async function fetchCourseVideo(code: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke<{ videoUrl: string | null }>("course-media", { body: { code } });
  if (error || !data?.videoUrl) return null;
  return data.videoUrl;
}

export async function hasNewsAccess(): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_product_access", { p_product: "news" });
  return !error && data === true;
}

export async function fetchNewsPosts(): Promise<NewsPost[]> {
  const { data, error } = await table<NewsPost>("news_posts")
    .select("id, title, summary, body, published_at")
    .eq("is_published", true)
    .order("published_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function fetchNewsPost(id: string): Promise<NewsPost | null> {
  const { data, error } = await table<NewsPost>("news_posts")
    .select("id, title, summary, body, published_at").eq("id", id).single();
  if (error || !data) return null;
  return data;
}

export type ContractView = {
  object_id: string;
  plan_code: string;
  plan_name: string | null;
  mode: "subscription" | "payment";
  status: string;
  billing_period: string | null;
  access_until: string | null;
  cancel_at_period_end: boolean;
};

type ContractRow = Omit<ContractView, "plan_name" | "billing_period">;
type PlanName = { code: string; name: string; billing_period: string };

/** Contratos da própria conta (a regra do banco só devolve os do usuário logado). */
export async function fetchContracts(): Promise<{ data: ContractView[] | null; error: { message: string } | null }> {
  const [contracts, catalog] = await Promise.all([
    table<ContractRow>("stripe_contracts")
      .select("object_id, plan_code, mode, status, access_until, cancel_at_period_end")
      .eq("environment", import.meta.env.PROD ? "production" : "test")
      .order("plan_code", { ascending: true }),
    table<PlanName>("subscription_plans").select("code, name, billing_period")
      .eq("environment", import.meta.env.PROD ? "production" : "test")
      .order("sort_order", { ascending: true }),
  ]);
  if (contracts.error) return { data: null, error: contracts.error };
  const names = new Map((catalog.data ?? []).map((p) => [p.code, p]));
  return {
    error: null,
    data: (contracts.data ?? []).map((c) => ({
      ...c,
      plan_name: names.get(c.plan_code)?.name ?? null,
      billing_period: names.get(c.plan_code)?.billing_period ?? null,
    })),
  };
}

export async function openCustomerPortal(returnUrl: string): Promise<{ error: string | null; url: string | null }> {
  const { data, error } = await supabase.functions.invoke<{ portalUrl?: string; error?: string }>("create-portal-session", {
    body: { returnUrl },
  });
  if (error || !data?.portalUrl) {
    return { error: data?.error ?? "Não foi possível abrir o gerenciamento da assinatura.", url: null };
  }
  return { error: null, url: data.portalUrl };
}

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertCircle, Loader2, Lock } from "lucide-react";
import { fetchNewsPost, fetchNewsPosts, hasNewsAccess, type NewsPost } from "@/lib/contentApi";

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

/**
 * Biblioteca News. A leitura depende da assinatura do produto: sem direito de
 * acesso, o banco não devolve os posts e a página apenas oferece a assinatura.
 */
const Noticias = () => {
  const { id } = useParams();
  const [access, setAccess] = useState<"checking" | "yes" | "no">("checking");
  const [posts, setPosts] = useState<NewsPost[]>([]);
  const [post, setPost] = useState<NewsPost | null>(null);
  const [error, setError] = useState(false);

  const load = async () => {
    setAccess("checking");
    setError(false);
    try {
      const allowed = await hasNewsAccess();
      setAccess(allowed ? "yes" : "no");
      if (!allowed) return;
      if (id) setPost(await fetchNewsPost(id));
      else setPosts(await fetchNewsPosts());
    } catch {
      setError(true);
      setAccess("no");
    }
  };

  useEffect(() => { void load(); }, [id]);

  if (access === "checking") {
    return <AppLayout><div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div></AppLayout>;
  }

  if (access === "no") {
    return (
      <AppLayout>
        <div className="max-w-3xl mx-auto">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading flex items-center gap-2"><Lock className="h-5 w-5 text-primary" /> Biblioteca News</CardTitle>
              <CardDescription>
                {error
                  ? "Não foi possível verificar o seu acesso. Tente novamente em instantes."
                  : "A Biblioteca News faz parte da assinatura Qu4ttuor. Assine para ler o conteúdo completo."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2">
              {error ? (
                <Button variant="outline" onClick={() => void load()}>Tentar novamente</Button>
              ) : (
                <Button asChild><Link to="/assinatura">Ver planos</Link></Button>
              )}
            </CardContent>
          </Card>
        </div>
      </AppLayout>
    );
  }

  if (id) {
    return (
      <AppLayout>
        <div className="max-w-3xl mx-auto space-y-6">
          <Button asChild variant="ghost" size="sm"><Link to="/news">← Biblioteca News</Link></Button>
          {!post ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><AlertCircle className="h-4 w-4" /> Publicação não encontrada.</div>
          ) : (
            <article className="space-y-4">
              <div>
                <p className="text-xs text-muted-foreground">{fmtDate(post.published_at)}</p>
                <h1 className="text-2xl font-bold font-heading mt-1">{post.title}</h1>
                {post.summary && <p className="text-muted-foreground text-sm mt-2">{post.summary}</p>}
              </div>
              <Card><CardContent className="py-6 text-sm whitespace-pre-wrap leading-relaxed">{post.body}</CardContent></Card>
            </article>
          )}
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold font-heading">Biblioteca News</h1>
          <p className="text-muted-foreground text-sm mt-1">Conteúdo noticioso da Qu4ttuor.</p>
        </div>
        {posts.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground text-sm">Nenhuma publicação no momento.</CardContent></Card>
        ) : (
          <div className="space-y-4">
            {posts.map((p) => (
              <Card key={p.id} className="hover:shadow-md transition-shadow">
                <CardHeader>
                  <p className="text-xs text-muted-foreground">{fmtDate(p.published_at)}</p>
                  <CardTitle className="font-heading text-lg"><Link to={`/news/${p.id}`} className="hover:underline">{p.title}</Link></CardTitle>
                  {p.summary && <CardDescription>{p.summary}</CardDescription>}
                </CardHeader>
                <CardContent><Button asChild variant="ghost" size="sm"><Link to={`/news/${p.id}`}>Ler publicação</Link></Button></CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
};

export default Noticias;

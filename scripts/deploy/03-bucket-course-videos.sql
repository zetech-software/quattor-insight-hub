-- NÃO faz parte da janela inicial (Minicursos sem conteúdo e inativos no catálogo).
-- Executar somente quando os vídeos dos Minicursos forem carregados.
-- Cria o bucket PRIVADO usado pela função course-media, que entrega o vídeo por URL assinada
-- (1 hora) apenas a quem tem has_product_access('course', código do módulo). Idempotente.
-- Sem políticas de leitura para anon/authenticated: só o service role (função) acessa.
INSERT INTO storage.buckets (id, name, public)
VALUES ('course-videos', 'course-videos', false)
ON CONFLICT (id) DO UPDATE SET public = false;

SELECT id, public FROM storage.buckets WHERE id = 'course-videos'; -- esperado: course-videos | false

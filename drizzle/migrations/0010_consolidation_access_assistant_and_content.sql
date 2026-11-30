-- Consolidação (branch consolidation/release).
-- Trilha Drizzle, depois de 0007..0009 (segurança do PR #2), e depois das migrations
-- Supabase 20261110140546 (contratos Stripe) e 20261110180000 (franquia e direitos
-- por produto). Depende de regina_interactions (Drizzle 0003) e de has_product_access
-- (Supabase 20261110180000), por isso fica depois de ambas as trilhas.
--
-- 1) Cadastro público: toda conta nova recebe o papel 'client'. Nenhuma conta nova
--    recebe assinatura, contrato ou direito pago — isso continua vindo só da Stripe
--    ou da concessão manual do administrador.
-- 2) Regina: limite de uso e telemetria no servidor.
-- 3) Conteúdo dos produtos: módulos de minicurso e posts da Biblioteca News.
--    A leitura depende do direito de acesso por produto (has_product_access).

-- 1. Papel de cliente na criação da conta -----------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, full_name, company_name)
  VALUES (NEW.id, NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'company_name')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'client')
  ON CONFLICT (user_id, role) DO NOTHING;
  RETURN NEW;
END; $$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 2. Limite e telemetria da Regina -------------------------------------------
ALTER TABLE public.regina_interactions
  ADD COLUMN IF NOT EXISTS input_tokens integer,
  ADD COLUMN IF NOT EXISTS output_tokens integer;
CREATE INDEX IF NOT EXISTS regina_interactions_user_time_idx
  ON public.regina_interactions (user_id, created_at);

-- Limite: 10 mensagens por minuto e 100 por dia, por conta (valores ajustáveis aqui).
-- A interface já registra a interação como 'pendente'; o servidor assume essa linha
-- quando ela existe, para não duplicar o registro.
CREATE OR REPLACE FUNCTION public.reserve_regina_interaction(
  _user_id uuid, _question text, _topic text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS
$$
DECLARE
  result uuid;
  ready boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = _user_id AND p.is_active AND NOT p.must_change_password
      AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.user_id)
  ) INTO ready;
  IF NOT ready THEN RAISE EXCEPTION 'Operational access denied' USING ERRCODE = '42501'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_user_id::text, 0));
  IF (SELECT count(*) FROM public.regina_interactions
       WHERE user_id = _user_id AND created_at >= now() - interval '1 minute') >= 10
  OR (SELECT count(*) FROM public.regina_interactions
       WHERE user_id = _user_id AND created_at >= date_trunc('day', now())) >= 100 THEN
    RAISE EXCEPTION 'Assistant quota exceeded' USING ERRCODE = 'P0429';
  END IF;

  SELECT id INTO result FROM public.regina_interactions
  WHERE user_id = _user_id AND status = 'pendente' AND created_at >= now() - interval '2 minutes'
  ORDER BY created_at DESC LIMIT 1
  FOR UPDATE;
  IF result IS NULL THEN
    INSERT INTO public.regina_interactions (user_id, question, topic, origin)
    VALUES (_user_id, left(_question, 2000), left(coalesce(_topic, 'outros'), 40), 'chat')
    RETURNING id INTO result;
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.reserve_regina_interaction(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_regina_interaction(uuid, text, text) TO service_role;

-- 3. Conteúdo dos produtos ------------------------------------------------------
-- Cada módulo de minicurso corresponde a um plano do catálogo com product = 'course'
-- (o código é o mesmo do plano). Vídeo e material ficam em armazenamento privado,
-- servidos somente com o direito de acesso.
CREATE TABLE IF NOT EXISTS public.course_modules (
  code text PRIMARY KEY,                      -- = subscription_plans.code (product = 'course')
  title text NOT NULL,
  description text,
  video_url text,                             -- caminho/URL do vídeo; nunca exposto sem direito
  duration_minutes integer NOT NULL DEFAULT 15 CHECK (duration_minutes > 0),
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.course_modules TO service_role;
REVOKE ALL ON public.course_modules FROM PUBLIC, anon, authenticated;
ALTER TABLE public.course_modules ENABLE ROW LEVEL SECURITY;

-- O catálogo público (títulos) é lido pela interface; o vídeo só é devolvido pela
-- função de servidor que confere has_product_access('course', código).
CREATE POLICY course_modules_public_read ON public.course_modules
  FOR SELECT TO authenticated USING (true);
-- Leitura pelas regras de linha acima (sem o GRANT, o cliente receberia erro em vez de lista vazia).
GRANT SELECT ON public.course_modules TO authenticated;

CREATE TABLE IF NOT EXISTS public.news_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  summary text,
  body text NOT NULL,
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.news_posts TO service_role;
REVOKE ALL ON public.news_posts FROM PUBLIC, anon, authenticated;
ALTER TABLE public.news_posts ENABLE ROW LEVEL SECURITY;
-- Somente assinantes da Biblioteca News leem os posts publicados.
CREATE POLICY news_posts_subscribers_read ON public.news_posts
  FOR SELECT TO authenticated
  USING (is_published AND public.has_product_access('news'));
GRANT SELECT ON public.news_posts TO authenticated;
CREATE TRIGGER update_news_posts_updated_at BEFORE UPDATE ON public.news_posts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_course_modules_updated_at BEFORE UPDATE ON public.course_modules
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. Concessão manual de plano (administrador) ---------------------------------
-- Mantém o comportamento dos clientes convidados até a decisão comercial: o Dono
-- pode registrar, editar ou retirar um plano manual (legado, sem Stripe).
CREATE OR REPLACE FUNCTION public.set_legacy_plan(_user_id uuid, _plan_code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS
$$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Apenas administrador' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role <> 'client') THEN
    RAISE EXCEPTION 'Conta interna não recebe plano de cliente' USING ERRCODE = '42501';
  END IF;
  IF _plan_code IS NULL THEN
    DELETE FROM public.subscriptions
    WHERE user_id = _user_id AND stripe_subscription_id IS NULL;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.subscription_plans WHERE code = _plan_code) THEN
    RAISE EXCEPTION 'Plano não encontrado no catálogo' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.subscriptions (user_id, status, plan_name, plan_code, starts_at)
  SELECT _user_id, 'active', p.name, p.code, now() FROM public.subscription_plans p WHERE p.code = _plan_code
  ON CONFLICT (user_id) DO UPDATE
    SET status = 'active', plan_name = EXCLUDED.plan_name, plan_code = EXCLUDED.plan_code
    WHERE public.subscriptions.stripe_subscription_id IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assinatura gerenciada pela Stripe não pode ser alterada manualmente' USING ERRCODE = '42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_legacy_plan(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_legacy_plan(uuid, text) TO authenticated;

-- Disposable, empty PostgreSQL only. The transaction is rolled back.
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA auth, storage TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE FUNCTION public.has_staff_read_access(actor uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT actor IN ('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000013')
$$;
CREATE FUNCTION public.has_admin_area_access(actor uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT actor = '00000000-0000-0000-0000-000000000012'
$$;
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
CREATE TYPE public.subscription_status AS ENUM ('active', 'cancelled', 'trial', 'expired');
CREATE TABLE public.subscriptions (
  user_id uuid NOT NULL,
  plan_code text NOT NULL,
  status public.subscription_status NOT NULL,
  environment text,
  expires_at timestamptz,
  stripe_subscription_id text
);
CREATE TABLE public.subscription_plans (
  code text NOT NULL,
  environment text NOT NULL,
  payment_mode text NOT NULL,
  UNIQUE (code, environment)
);
CREATE TABLE storage.objects (
  bucket_id text NOT NULL,
  name text NOT NULL
);
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.subscriptions, public.subscription_plans, storage.objects TO authenticated;
CREATE POLICY subscriptions_select ON public.subscriptions FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_staff_read_access(auth.uid()));
CREATE POLICY subscription_plans_select ON public.subscription_plans FOR SELECT TO authenticated USING (true);

\ir ../../drizzle/migrations/0007_create_one_time_access.sql
\ir ../../drizzle/migrations/0009_restrict_subscription_plans_read_access.sql
\ir ../../drizzle/migrations/0010_create_content_items_and_paid_access.sql

INSERT INTO public.content_items (title, plan_code, storage_path)
VALUES ('News produção', 'news', 'production/news.pdf');

\ir ../../drizzle/migrations/0018_apply_skipped_0016_0017.sql
\ir ../../drizzle/migrations/0019_stripe_recovery_reserves_contract_family.sql

-- Old and newly created normal content is production by default.
DO $$
BEGIN
  IF (SELECT environment FROM public.content_items WHERE title = 'News produção') IS DISTINCT FROM 'production' THEN
    RAISE EXCEPTION 'existing content must default to production';
  END IF;
  IF has_function_privilege('anon', 'public.has_paid_plan_access(text,text)', 'EXECUTE')
      OR has_function_privilege('anon', 'public.has_paid_plan_access(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anonymous role must not be able to execute either access function';
  END IF;
END $$;

INSERT INTO public.content_items (title, plan_code, storage_path, environment, is_active) VALUES
  ('News teste', 'news', 'test/news.pdf', 'test', true),
  ('Curso produção', 'course', 'production/course.pdf', 'production', true),
  ('Curso teste', 'course', 'test/course.pdf', 'test', true),
  ('News inativa', 'news', 'production/inactive.pdf', 'production', false),
  ('Modalidade produção', 'split', 'production/split.pdf', 'production', true),
  ('Modalidade teste', 'split', 'test/split.pdf', 'test', true);

INSERT INTO storage.objects (bucket_id, name)
SELECT 'paid-content', storage_path FROM public.content_items;
INSERT INTO storage.objects (bucket_id, name) VALUES ('another-bucket', 'production/news.pdf');

-- The same code may have different payment modes in each catalog.
INSERT INTO public.subscription_plans VALUES
  ('news', 'production', 'subscription'),
  ('news', 'test', 'subscription'),
  ('course', 'production', 'payment'),
  ('course', 'test', 'payment'),
  ('split', 'production', 'subscription'),
  ('split', 'test', 'payment');

INSERT INTO public.subscriptions VALUES
  ('00000000-0000-0000-0000-000000000001', 'news', 'active', 'production', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000000002', 'news', 'active', 'test', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000000005', 'news', 'active', NULL, now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000000006', 'news', 'active', 'production', now() - interval '1 day'),
  ('00000000-0000-0000-0000-000000000007', 'course', 'active', 'production', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000000011', 'news', 'cancelled', 'production', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000000014', 'split', 'active', 'production', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000000015', 'split', 'active', 'test', now() + interval '1 day');

INSERT INTO public.one_time_access (user_id, plan_code, environment, stripe_checkout_session_id, starts_at, expires_at) VALUES
  ('00000000-0000-0000-0000-000000000003', 'course', 'production', 'fixture_live', now() - interval '1 day', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000000004', 'course', 'test', 'fixture_test', now() - interval '1 day', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000000008', 'course', 'production', 'fixture_expired', now() - interval '2 days', now() - interval '1 day'),
  ('00000000-0000-0000-0000-000000000009', 'course', 'production', 'fixture_future', now() + interval '1 day', now() + interval '2 days'),
  ('00000000-0000-0000-0000-000000000014', 'news', 'test', 'fixture_mixed', now() - interval '1 day', now() + interval '1 day');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  scenario record;
  visible_rows text[];
  visible_objects text[];
  expected text[];
  changed integer;
BEGIN
  FOR scenario IN SELECT * FROM (VALUES
    ('01', 'produção recorrente', ARRAY['production/news.pdf']),
    ('02', 'teste recorrente', ARRAY['test/news.pdf']),
    ('03', 'produção avulso', ARRAY['production/course.pdf']),
    ('04', 'teste avulso', ARRAY['test/course.pdf']),
    ('05', 'contrato legado sem ambiente', ARRAY[]::text[]),
    ('06', 'contrato vencido', ARRAY[]::text[]),
    ('07', 'compra avulsa não pode autorizar por assinatura', ARRAY[]::text[]),
    ('08', 'acesso avulso vencido', ARRAY[]::text[]),
    ('09', 'acesso avulso futuro', ARRAY[]::text[]),
    ('10', 'sem contrato', ARRAY[]::text[]),
    ('11', 'contrato cancelado', ARRAY[]::text[]),
    ('12', 'sócio', ARRAY['production/course.pdf','production/inactive.pdf','production/news.pdf','production/split.pdf','test/course.pdf','test/news.pdf','test/split.pdf']),
    ('13', 'suporte', ARRAY['production/course.pdf','production/inactive.pdf','production/news.pdf','production/split.pdf','test/course.pdf','test/news.pdf','test/split.pdf']),
    ('14', 'contrato do mesmo código com modos diferentes e acesso avulso em teste', ARRAY['production/split.pdf','test/news.pdf']),
    ('15', 'contrato de teste não autoriza o modo de produção do mesmo código', ARRAY[]::text[])
  ) AS s(id_suffix, description, paths)
  LOOP
    PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || scenario.id_suffix, true);
    SELECT ARRAY(SELECT storage_path FROM public.content_items ORDER BY storage_path) INTO visible_rows;
    SELECT ARRAY(SELECT name FROM storage.objects ORDER BY name) INTO visible_objects;
    expected := scenario.paths;
    IF visible_rows IS DISTINCT FROM expected OR visible_objects IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'unexpected visibility for %: metadata %, files %, expected %',
        scenario.description, visible_rows, visible_objects, expected;
    END IF;
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
  IF public.has_paid_plan_access('news') IS DISTINCT FROM false
      OR public.has_paid_plan_access('news', 'test') IS DISTINCT FROM true
      OR public.has_paid_plan_access('news', 'unknown') IS DISTINCT FROM false
      OR public.has_paid_plan_access('news', NULL) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'explicit environment and safe default must be enforced';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000013', true);
  UPDATE public.content_items SET title = 'not allowed';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN
    RAISE EXCEPTION 'support must remain read-only';
  END IF;
END $$;
RESET ROLE;
ROLLBACK;

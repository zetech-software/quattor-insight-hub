-- Run only against a fresh disposable PostgreSQL database.
-- psql -X --set=ON_ERROR_STOP=1 --file=tests/sql/staff_first_access.sql
CREATE SCHEMA auth;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY, email text NOT NULL, email_confirmed_at timestamptz,
  encrypted_password text, raw_app_meta_data jsonb
);
CREATE TYPE public.app_role AS ENUM ('admin', 'client', 'manager', 'support');
CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, UNIQUE (user_id,role));
CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY, is_active boolean NOT NULL DEFAULT true, full_name text,
  must_change_password boolean NOT NULL DEFAULT false
);
CREATE TABLE public.calculations (user_id uuid NOT NULL);
CREATE TABLE public.regina_interactions (user_id uuid NOT NULL);
CREATE TABLE public.subscriptions (
  user_id uuid NOT NULL, plan_code text, stripe_subscription_id text,
  stripe_customer_id text, stripe_price_id text, stripe_product_id text
);
GRANT SELECT ON public.user_roles, public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calculations, public.regina_interactions, public.subscriptions TO authenticated;
ALTER TABLE public.calculations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regina_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY calculations_all ON public.calculations TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY regina_all ON public.regina_interactions TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY subscriptions_all ON public.subscriptions TO authenticated USING (true) WITH CHECK (true);

\ir ../../drizzle/migrations/0015_staff_invitations_and_tech_read_only.sql

BEGIN;
INSERT INTO auth.users VALUES
  ('00000000-0000-4000-8000-000000000001', 'owner@example.test', now(), 'synthetic-owner', '{}'),
  ('00000000-0000-4000-8000-000000000002', 'new-tech@example.test', now(), 'synthetic-initial', '{"qu4_staff_invitation_nonce":"00000000-0000-4000-8000-000000000002"}'),
  ('00000000-0000-4000-8000-000000000003', 'old-client@example.test', now(), 'synthetic-client', '{}'),
  ('00000000-0000-4000-8000-000000000004', 'new-owner@example.test', now(), 'synthetic-initial', '{"qu4_staff_invitation_nonce":"00000000-0000-4000-8000-000000000004"}'),
  ('00000000-0000-4000-8000-000000000005', 'new-client@example.test', now(), 'synthetic-initial', '{"qu4_staff_invitation_nonce":"00000000-0000-4000-8000-000000000005"}');
INSERT INTO public.profiles (user_id) SELECT id FROM auth.users;
INSERT INTO public.user_roles VALUES
 ('00000000-0000-4000-8000-000000000001', 'admin'), ('00000000-0000-4000-8000-000000000003', 'client');
INSERT INTO public.subscriptions (user_id, plan_code, stripe_subscription_id) VALUES
 ('00000000-0000-4000-8000-000000000003', 'diesel_a', 'synthetic-stripe');

DO $$
BEGIN
  IF public.staff_invitation_preflight('00000000-0000-4000-8000-000000000003', 'outside@example.test') <> 'forbidden'
     OR public.staff_invitation_preflight('00000000-0000-4000-8000-000000000001', 'old-client@example.test') <> 'exists'
     OR public.staff_invitation_preflight('00000000-0000-4000-8000-000000000001', 'outside@example.test') <> 'ready'
  THEN
    RAISE EXCEPTION 'Actor and duplicate protections failed';
  END IF;
  IF has_table_privilege('authenticated', 'public.staff_invitations', 'SELECT')
    OR has_function_privilege('authenticated', 'public.register_staff_invitation(uuid, uuid, text, text, text, text)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'Enrollment and baseline details must not leak to authenticated callers';
  END IF;
END $$;

SET LOCAL ROLE service_role;
SELECT public.register_staff_invitation('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'new-tech@example.test','Equipe Técnica','tech','00000000-0000-4000-8000-000000000002');
SELECT public.register_staff_invitation('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004', 'new-owner@example.test','Novo Sócio','admin','00000000-0000-4000-8000-000000000004');
SELECT public.register_staff_invitation('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005', 'new-client@example.test','Cliente','client','00000000-0000-4000-8000-000000000005');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$
BEGIN
  BEGIN
    PERFORM public.clear_must_change_password();
    RAISE EXCEPTION 'Activated without rotation';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
    OR NOT (SELECT must_change_password FROM public.profiles WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Temporary access obtained a role';
  END IF;
END $$;
RESET ROLE;

UPDATE auth.users SET encrypted_password = 'synthetic-changed' WHERE id IN (
 '00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005'
);
SET LOCAL ROLE authenticated;
SELECT public.clear_must_change_password();
SELECT public.clear_must_change_password();
DO $$
BEGIN
  IF NOT public.has_staff_read_access(auth.uid())
    OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin')
    OR (SELECT must_change_password FROM public.profiles WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Tech must activate only the read-only role and clear the flag';
  END IF;
  BEGIN
    INSERT INTO public.calculations VALUES (auth.uid());
    RAISE EXCEPTION 'Tech wrote a calculation';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.regina_interactions VALUES (auth.uid());
    RAISE EXCEPTION 'Tech wrote an interaction';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF (SELECT count(*) FROM public.subscriptions) <> 1 THEN
    RAISE EXCEPTION 'Tech could not read the contract';
  END IF;
  UPDATE public.subscriptions SET plan_code = NULL WHERE stripe_subscription_id = 'synthetic-stripe';
  IF NOT EXISTS (SELECT 1 FROM public.subscriptions WHERE plan_code = 'diesel_a') THEN
    RAISE EXCEPTION 'Technical role could edit a contract';
  END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
SELECT public.clear_must_change_password();
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin') THEN
    RAISE EXCEPTION 'Owner did not receive the independent admin role';
  END IF;
END $$;

-- Cliente: nenhum perfil antes da troca (conferido acima para a conta pendente);
-- depois dela recebe apenas o perfil de cliente, sem leitura do painel interno
-- e sem assinatura ou produto pago criado pelo preparo do acesso.
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Client obtained a role before activation';
  END IF;
END $$;
SELECT public.clear_must_change_password();
DO $$
BEGIN
  IF (SELECT array_agg(role::text) FROM public.user_roles WHERE user_id = auth.uid()) IS DISTINCT FROM ARRAY['client']
    OR public.has_staff_read_access(auth.uid()) THEN
    RAISE EXCEPTION 'Client must receive only the client role, without panel access';
  END IF;
END $$;
RESET ROLE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.subscriptions WHERE user_id = '00000000-0000-4000-8000-000000000005') THEN
    RAISE EXCEPTION 'Preparing a client login created a subscription';
  END IF;
END $$;
SET LOCAL ROLE authenticated;
RESET ROLE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.staff_invitations WHERE accepted_at IS NULL OR initial_password_hash IS NOT NULL) THEN
    RAISE EXCEPTION 'Accepted invitation retained the baseline password hash';
  END IF;
END $$;
ROLLBACK;

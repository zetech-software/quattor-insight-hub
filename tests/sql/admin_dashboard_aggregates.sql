-- Run only on a fresh disposable PostgreSQL database:
-- psql -X --set=ON_ERROR_STOP=1 --file=tests/sql/admin_dashboard_aggregates.sql
BEGIN;
CREATE SCHEMA auth;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TYPE public.app_role AS ENUM ('admin', 'manager', 'support', 'tech', 'client');
CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY, is_active boolean NOT NULL, company_name text, full_name text,
  must_change_password boolean NOT NULL DEFAULT false
);
CREATE TABLE public.calculations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
  data date NOT NULL DEFAULT current_date, situacao text, created_at timestamptz NOT NULL
);
CREATE TABLE public.subscriptions (
  user_id uuid NOT NULL, environment text, stripe_subscription_id text, plan_code text, status text,
  starts_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz, current_period_end timestamptz
);
CREATE TABLE public.one_time_access (
  user_id uuid NOT NULL, environment text NOT NULL, plan_code text NOT NULL,
  starts_at timestamptz NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE public.subscription_plans (
  code text NOT NULL, name text NOT NULL, environment text NOT NULL,
  payment_mode text NOT NULL, sort_order integer NOT NULL DEFAULT 0, UNIQUE (code, environment)
);
CREATE FUNCTION public.has_staff_read_access(_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _id AND role IN ('admin', 'manager', 'support', 'tech')
  )
$$;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calculations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.one_time_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_select ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_staff_read_access(auth.uid()));
CREATE POLICY staff_select ON public.profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_staff_read_access(auth.uid()));
CREATE POLICY staff_select ON public.calculations FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_staff_read_access(auth.uid()));
CREATE POLICY staff_select ON public.subscriptions FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_staff_read_access(auth.uid()));
CREATE POLICY staff_select ON public.one_time_access FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_staff_read_access(auth.uid()));
CREATE POLICY staff_select ON public.subscription_plans FOR SELECT TO authenticated
  USING (public.has_staff_read_access(auth.uid()));

\ir ../../drizzle/migrations/0011_admin_dashboard_aggregates.sql
\ir ../../drizzle/migrations/0012_admin_dashboard_usage_drilldown.sql

INSERT INTO public.profiles (user_id, is_active, company_name)
SELECT ('00000000-0000-4000-8000-00000000000' || i)::uuid, i NOT IN (4,5), 'Conta ' || i
FROM generate_series(1,9) i;
INSERT INTO public.user_roles SELECT user_id, 'client' FROM public.profiles;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-4000-8000-000000000001', 'admin'),
  ('00000000-0000-4000-8000-000000000002', 'manager'),
  ('00000000-0000-4000-8000-000000000003', 'tech'),
  ('00000000-0000-4000-8000-000000000004', 'support'),
  ('00000000-0000-4000-8000-000000000009', 'support');

INSERT INTO public.subscription_plans (code, name, environment, payment_mode) VALUES
  ('diesel_a', 'Diesel A', 'production', 'subscription'),
  ('news', 'Notícias', 'production', 'subscription'),
  ('curso', 'Curso', 'production', 'payment'),
  ('news', 'Notícias sandbox', 'test', 'subscription');

INSERT INTO public.subscriptions (user_id,environment,stripe_subscription_id,plan_code,status,expires_at,current_period_end)
SELECT p.user_id, a.environment, a.provider, a.code, a.status, a.expires_at, a.period_end
FROM (VALUES
  (6,'production','sub_1','diesel_a','active',null::timestamptz,now()+interval '6 days'),
  (6,'production','sub_2','news','active',null,now()+interval '8 days'),
  (7,'test','sub_fake','news','active',null,now()+interval '8 days'),
  (7,'production','sub_ended','news','active',null,now()-interval '1 day'),
  (8,'production',null,'news','active',null,now()+interval '8 days'),
  (8,'production','sub_not_one_time','curso','active',null,now()+interval '8 days'),
  (5,'production','sub_disabled','news','active',null,now()+interval '8 days'),
  (3,'production','sub_staff','news','active',null,now()+interval '8 days')
) a(i,environment,provider,code,status,expires_at,period_end)
JOIN public.profiles p ON p.company_name = 'Conta ' || a.i;
INSERT INTO public.one_time_access
SELECT p.user_id, a.environment, 'curso', now() - interval '1 day', now() + a.duration
FROM (VALUES (7,'production',interval '2 days'),(7,'production',interval '3 days'),
             (6,'test',interval '2 days'),(8,'production',interval '-1 hour')) a(i,environment,duration)
JOIN public.profiles p ON p.company_name = 'Conta ' || a.i;

INSERT INTO public.calculations (user_id, created_at)
SELECT p.user_id, CASE WHEN a.days = 0 THEN now() ELSE (
    ((now() AT TIME ZONE 'America/Sao_Paulo')::date - a.days)::timestamp AT TIME ZONE 'America/Sao_Paulo'
  ) END
FROM (VALUES (6,0),(6,6),(7,6),(8,7),(1,0),(3,0)) a(i,days)
JOIN public.profiles p ON p.company_name = 'Conta ' || a.i;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  _data jsonb;
  _viewer integer;
  _usage jsonb;
BEGIN
  FOR _viewer IN SELECT unnest(ARRAY[1,2,3,9]) LOOP
    PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000' || _viewer, true);
    _data := public.admin_dashboard_stats(7);
    IF _data ->> 'enabledClients' IS DISTINCT FROM '3'
      OR _data ->> 'disabledClients' IS DISTINCT FROM '1'
      OR _data ->> 'commercialClients' IS DISTINCT FROM '2'
      OR _data ->> 'clientsWithUsage' IS DISTINCT FROM '2'
      OR _data ->> 'calculationsInPeriod' IS DISTINCT FROM '3'
    THEN RAISE EXCEPTION 'Contagens inesperadas: %', _data; END IF;
    IF jsonb_array_length(_data -> 'accessByPlan') <> 3
      OR NOT (_data -> 'accessByPlan' @> '[{"code":"curso","clients":1},{"code":"news","clients":1},{"code":"diesel_a","clients":1}]')
      OR jsonb_array_length(_data -> 'series') <> 7
      OR _data #>> '{series,0,count}' IS DISTINCT FROM '2'
      OR jsonb_array_length(_data -> 'recentCalculations') <> 3
    THEN RAISE EXCEPTION 'Séries inesperadas: %', _data; END IF;
    _usage := public.admin_dashboard_usage_clients(7, 1, (_data->>'usageAsOf')::timestamptz);
    IF _usage->>'totalClients' IS DISTINCT FROM _data->>'clientsWithUsage'
      OR jsonb_array_length(_usage->'clients') <> 2
      OR _usage #>> '{clients,0,label}' IS DISTINCT FROM 'Conta 6'
      OR _usage #>> '{clients,0,conferenceCount}' IS DISTINCT FROM '2'
      OR _usage #>> '{clients,1,label}' IS DISTINCT FROM 'Conta 7'
    THEN RAISE EXCEPTION 'Detalhamento de 7 dias divergente: %', _usage; END IF;

    _usage := public.admin_dashboard_usage_clients(7, 1, (_data->>'usageAsOf')::timestamptz - interval '1 second');
    IF _usage #>> '{clients,0,conferenceCount}' IS DISTINCT FROM '1'
    THEN RAISE EXCEPTION 'Detalhamento excedeu o instante de referência: %', _usage; END IF;

    _data := public.admin_dashboard_stats(30);
    IF _data ->> 'clientsWithUsage' IS DISTINCT FROM '3' OR _data ->> 'calculationsInPeriod' IS DISTINCT FROM '4'
      OR jsonb_array_length(_data -> 'series') <> 5
    THEN RAISE EXCEPTION 'Período de 30 dias ignorado: %', _data; END IF;
    _usage := public.admin_dashboard_usage_clients(30, 1, (_data->>'usageAsOf')::timestamptz);
    IF _usage->>'totalClients' IS DISTINCT FROM '3'
      OR NOT (_usage->'clients' @> '[{"label":"Conta 8","conferenceCount":1}]')
    THEN RAISE EXCEPTION 'Detalhamento de 30 dias divergente: %', _usage; END IF;
  END LOOP;

  BEGIN
    PERFORM public.admin_dashboard_stats(365);
    RAISE EXCEPTION 'Período inválido aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.admin_dashboard_usage_clients(7, 0, now());
    RAISE EXCEPTION 'Página inválida aceita';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.admin_dashboard_usage_clients(7, 1, 'infinity'::timestamptz);
    RAISE EXCEPTION 'Instante inválido aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  FOR _viewer IN SELECT unnest(ARRAY[4,6]) LOOP
    PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000' || _viewer, true);
    BEGIN
      PERFORM public.admin_dashboard_stats(7);
      RAISE EXCEPTION 'Acesso liberado a perfil não autorizado %', _viewer;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      PERFORM public.admin_dashboard_usage_clients(7, 1, now());
      RAISE EXCEPTION 'Lista liberada a perfil não autorizado %', _viewer;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
END;
$$;
RESET ROLE;

UPDATE public.profiles SET must_change_password = true
WHERE user_id = '00000000-0000-4000-8000-000000000009';
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000009', true);
  BEGIN
    PERFORM public.admin_dashboard_stats(7);
    RAISE EXCEPTION 'Acesso liberado a perfil com senha temporária';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;

SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM public.admin_dashboard_stats(7);
    RAISE EXCEPTION 'Acesso anônimo permitido';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;

INSERT INTO public.profiles (user_id, is_active, company_name)
SELECT ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid, true, 'Cliente página ' || i
FROM generate_series(10,32) i;
INSERT INTO public.user_roles SELECT user_id, 'client' FROM public.profiles WHERE company_name LIKE 'Cliente página %';
INSERT INTO public.calculations (user_id, created_at)
SELECT user_id, now() FROM public.profiles WHERE company_name LIKE 'Cliente página %';

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  _stats jsonb;
  _first jsonb;
  _next jsonb;
  _size integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  _stats := public.admin_dashboard_stats(7);
  _first := public.admin_dashboard_usage_clients(7, 1, (_stats->>'usageAsOf')::timestamptz);
  _next := public.admin_dashboard_usage_clients(7, 2, (_stats->>'usageAsOf')::timestamptz);
  SELECT count(DISTINCT item->>'userId') INTO _size
  FROM jsonb_array_elements((_first->'clients') || (_next->'clients')) item;
  IF _first->>'totalClients' IS DISTINCT FROM _stats->>'clientsWithUsage'
    OR _next->>'totalClients' IS DISTINCT FROM _stats->>'clientsWithUsage'
    OR jsonb_array_length(_first->'clients') <> 20
    OR jsonb_array_length(_next->'clients') <> 5
    OR _size <> 25
  THEN RAISE EXCEPTION 'Paginação não determinística ou contagem divergente'; END IF;
END;
$$;
RESET ROLE;
ROLLBACK;

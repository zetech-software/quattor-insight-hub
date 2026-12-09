-- Shared sources keep the dashboard counter and paginated list on the same
-- eligibility and date rules. These invoker helpers are not Data API RPCs.
CREATE SCHEMA IF NOT EXISTS qu4_dashboard;
--> statement-breakpoint
REVOKE ALL ON SCHEMA qu4_dashboard FROM PUBLIC, anon;
--> statement-breakpoint
GRANT USAGE ON SCHEMA qu4_dashboard TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION qu4_dashboard.require_active_staff()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  _viewer uuid := auth.uid();
BEGIN
  IF _viewer IS NULL OR NOT public.has_staff_read_access(_viewer)
    OR NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE user_id = _viewer AND is_active AND NOT must_change_password
    )
  THEN
    RAISE EXCEPTION 'Acesso restrito à equipe ativa' USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION qu4_dashboard.first_usage_date(_days integer, _as_of timestamptz)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF _days IS NULL OR _days NOT IN (7, 30, 90) THEN
    RAISE EXCEPTION 'Período inválido: escolha 7, 30 ou 90 dias' USING ERRCODE = '22023';
  END IF;

  IF _as_of IS NULL OR NOT isfinite(_as_of) OR _as_of > now() THEN
    RAISE EXCEPTION 'Data de referência inválida' USING ERRCODE = '22023';
  END IF;

  RETURN (_as_of AT TIME ZONE 'America/Sao_Paulo')::date - (_days - 1);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION qu4_dashboard.clients()
RETURNS TABLE (user_id uuid, is_active boolean, label text, full_name text)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT p.user_id, p.is_active,
         COALESCE(NULLIF(btrim(p.company_name), ''), NULLIF(btrim(p.full_name), ''), 'Cliente sem nome'),
         NULLIF(btrim(p.full_name), '')
  FROM public.profiles p
  WHERE EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.user_id AND r.role = 'client')
    AND NOT EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = p.user_id AND r.role::text IN ('admin', 'manager', 'support', 'tech')
    );
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION qu4_dashboard.period_calculations(_first date, _as_of timestamptz)
RETURNS TABLE (id uuid, user_id uuid, data date, situacao text, created_at timestamptz, label text, full_name text)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT c.id, c.user_id, c.data, c.situacao, c.created_at, cl.label, cl.full_name
  FROM public.calculations c
  JOIN qu4_dashboard.clients() cl ON cl.user_id = c.user_id
  WHERE c.created_at >= (_first::timestamp AT TIME ZONE 'America/Sao_Paulo')
    AND c.created_at <= _as_of;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION qu4_dashboard.require_active_staff() FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION qu4_dashboard.first_usage_date(integer, timestamptz) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION qu4_dashboard.clients() FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION qu4_dashboard.period_calculations(date, timestamptz) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION qu4_dashboard.require_active_staff() TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION qu4_dashboard.first_usage_date(integer, timestamptz) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION qu4_dashboard.clients() TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION qu4_dashboard.period_calculations(date, timestamptz) TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.admin_dashboard_stats(_days integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  _now timestamptz := now();
  _first date;
  _bucket_size integer;
BEGIN
  PERFORM qu4_dashboard.require_active_staff();
  _first := qu4_dashboard.first_usage_date(_days, _now);
  _bucket_size := CASE WHEN _days = 7 THEN 1 ELSE 7 END;

  RETURN (
    WITH clients AS MATERIALIZED (
      SELECT * FROM qu4_dashboard.clients()
    ),
    period_calculations AS MATERIALIZED (
      SELECT c.id, c.user_id, c.data, c.situacao, c.created_at, c.label,
             ((c.created_at AT TIME ZONE 'America/Sao_Paulo')::date - _first) / _bucket_size AS bucket
      FROM qu4_dashboard.period_calculations(_first, _now) c
    ),
    commercial_access AS MATERIALIZED (
      -- 'active' is the app entitlement status, not confirmation of the
      -- latest invoice. Only production records backed by Stripe count here.
      SELECT s.user_id, s.plan_code
      FROM public.subscriptions s
      JOIN clients cl ON cl.user_id = s.user_id AND cl.is_active
      WHERE s.environment = 'production'
        AND s.stripe_subscription_id IS NOT NULL
        AND s.plan_code IS NOT NULL
        AND s.status = 'active'
        AND s.starts_at <= _now
        AND (s.expires_at IS NULL OR s.expires_at > _now)
        AND (s.current_period_end IS NULL OR s.current_period_end > _now)
        AND NOT EXISTS (
          SELECT 1 FROM public.subscription_plans p
          WHERE p.code = s.plan_code AND p.environment = s.environment AND p.payment_mode = 'payment'
        )
      UNION
      SELECT a.user_id, a.plan_code
      FROM public.one_time_access a
      JOIN clients cl ON cl.user_id = a.user_id AND cl.is_active
      WHERE a.environment = 'production' AND a.starts_at <= _now AND a.expires_at > _now
    ),
    counts_by_plan AS (
      SELECT a.plan_code AS code, COALESCE(p.name, a.plan_code) AS label,
             count(*) AS clients, COALESCE(p.sort_order, 2147483647) AS sort_order
      FROM commercial_access a
      LEFT JOIN public.subscription_plans p ON p.code = a.plan_code AND p.environment = 'production'
      GROUP BY a.plan_code, p.name, p.sort_order
    ),
    counts_by_bucket AS (
      SELECT bucket, count(*) AS count FROM period_calculations GROUP BY bucket
    )
    SELECT jsonb_build_object(
      'enabledClients', (SELECT count(*) FROM clients WHERE is_active),
      'disabledClients', (SELECT count(*) FROM clients WHERE NOT is_active),
      'commercialClients', (SELECT count(DISTINCT user_id) FROM commercial_access),
      'usageAsOf', _now,
      'clientsWithUsage', (SELECT count(DISTINCT user_id) FROM period_calculations),
      'calculationsInPeriod', (SELECT count(*) FROM period_calculations),
      'accessByPlan', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('code', code, 'label', label, 'clients', clients)
          ORDER BY sort_order, label, code
        ) FROM counts_by_plan
      ), '[]'::jsonb),
      'series', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'startDate', _first + (b.bucket * _bucket_size),
          'count', COALESCE(c.count, 0)
        ) ORDER BY b.bucket)
        FROM generate_series(0, (_days - 1) / _bucket_size) AS b(bucket)
        LEFT JOIN counts_by_bucket c USING (bucket)
      ), '[]'::jsonb),
      'recentCalculations', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', recent.id, 'client', recent.label, 'date', recent.data,
          'status', recent.situacao, 'createdAt', recent.created_at
        ) ORDER BY recent.created_at DESC, recent.id DESC)
        FROM (
          SELECT id, label, data, situacao, created_at
          FROM period_calculations
          ORDER BY created_at DESC, id DESC
          LIMIT 8
        ) recent
      ), '[]'::jsonb)
    )
  );
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION public.admin_dashboard_stats(integer) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_dashboard_stats(integer) TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.admin_dashboard_usage_clients(_days integer, _page integer, _as_of timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  _first date;
  _page_size constant integer := 20;
BEGIN
  PERFORM qu4_dashboard.require_active_staff();
  _first := qu4_dashboard.first_usage_date(_days, _as_of);

  IF _page IS NULL OR _page < 1 THEN
    RAISE EXCEPTION 'Página inválida' USING ERRCODE = '22023';
  END IF;

  RETURN (
    WITH grouped AS MATERIALIZED (
      SELECT user_id, label, full_name, count(*) AS conferences, max(created_at) AS last_conference_at
      FROM qu4_dashboard.period_calculations(_first, _as_of)
      GROUP BY user_id, label, full_name
    ),
    page_rows AS (
      SELECT user_id, label, full_name, conferences, last_conference_at
      FROM grouped
      ORDER BY conferences DESC, last_conference_at DESC, user_id
      LIMIT _page_size
      OFFSET ((_page::bigint - 1) * _page_size)
    )
    SELECT jsonb_build_object(
      'page', _page,
      'pageSize', _page_size,
      'totalClients', (SELECT count(*) FROM grouped),
      'clients', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'userId', user_id,
          'label', label,
          'name', CASE WHEN full_name IS DISTINCT FROM label THEN full_name END,
          'conferenceCount', conferences,
          'lastConferenceAt', last_conference_at
        ) ORDER BY conferences DESC, last_conference_at DESC, user_id)
        FROM page_rows
      ), '[]'::jsonb)
    )
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_dashboard_usage_clients(integer, integer, timestamptz) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_dashboard_usage_clients(integer, integer, timestamptz) TO authenticated;

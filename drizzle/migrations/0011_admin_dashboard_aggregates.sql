-- Aggregate only what existing staff SELECT policies permit. Invoker keeps
-- RLS in effect; this is not a new way to list customer/payment records.
CREATE OR REPLACE FUNCTION public.admin_dashboard_stats(_days integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  _viewer uuid := auth.uid();
  _now timestamptz := now();
  _today date := (_now AT TIME ZONE 'America/Sao_Paulo')::date;
  _first date;
  _bucket_size integer;
BEGIN
  IF _viewer IS NULL
    OR NOT public.has_staff_read_access(_viewer)
    OR NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE user_id = _viewer AND is_active AND NOT must_change_password
    )
  THEN
    RAISE EXCEPTION 'Acesso restrito à equipe ativa' USING ERRCODE = '42501';
  END IF;

  IF _days IS NULL OR _days NOT IN (7, 30, 90) THEN
    RAISE EXCEPTION 'Período inválido: escolha 7, 30 ou 90 dias' USING ERRCODE = '22023';
  END IF;

  _first := _today - (_days - 1);
  _bucket_size := CASE WHEN _days = 7 THEN 1 ELSE 7 END;

  RETURN (
    WITH clients AS MATERIALIZED (
      SELECT p.user_id, p.is_active, COALESCE(NULLIF(p.company_name, ''), NULLIF(p.full_name, ''), '—') AS label
      FROM public.profiles p
      WHERE EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.user_id AND r.role = 'client')
        AND NOT EXISTS (
          SELECT 1 FROM public.user_roles r
          WHERE r.user_id = p.user_id AND r.role::text IN ('admin', 'manager', 'support', 'tech')
        )
    ),
    period_calculations AS MATERIALIZED (
      SELECT c.id, c.user_id, c.data, c.situacao, c.created_at, cl.label,
             ((c.created_at AT TIME ZONE 'America/Sao_Paulo')::date - _first) / _bucket_size AS bucket
      FROM public.calculations c
      JOIN clients cl ON cl.user_id = c.user_id
      WHERE c.created_at >= (_first::timestamp AT TIME ZONE 'America/Sao_Paulo')
        AND c.created_at <= _now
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

-- Preservação do acesso dos clientes antigos e convidados (decisão comercial pendente).
--
-- O PR #4 só aceitava como legado uma assinatura 'active' sem expiry; contas
-- convidadas antes da cobrança ficam em 'trial' e sem expiry, e perderiam o acesso.
-- Até a regra definitiva ser confirmada, permanece válido o contrato legado
-- (sem Stripe) com situação 'active' ou 'trial' e sem vencimento ou com vencimento
-- futuro. Contas novas (cadastro público) continuam sem linha de assinatura e,
-- portanto, sem acesso pago.
--
-- Aplicar depois de 20261110180000_diesel_quota_and_product_rights.sql.

CREATE OR REPLACE FUNCTION public.has_product_access(p_product text, p_code text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN p_product = 'course' THEN p_code IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.stripe_contracts c
      JOIN public.subscription_plans p ON p.environment = c.environment AND p.code = c.plan_code
      WHERE c.user_id = auth.uid() AND c.mode = 'payment' AND p.product = 'course'
        AND c.plan_code = p_code AND c.status = 'paid' AND c.access_until > now())
    WHEN p_product = 'news' THEN EXISTS (
      SELECT 1 FROM public.stripe_contracts c
      JOIN public.subscription_plans p ON p.environment = c.environment AND p.code = c.plan_code
      WHERE c.user_id = auth.uid() AND c.mode = 'subscription' AND p.product = 'news'
        AND c.status IN ('active','trialing') AND c.access_until > now())
    WHEN p_product = 'diesel' THEN
      EXISTS (SELECT 1 FROM public.active_diesel_contracts(auth.uid()))
      OR (
        -- Contrato legado (sem Stripe) só vale enquanto não houver contrato Diesel Stripe.
        NOT EXISTS (
          SELECT 1 FROM public.stripe_contracts c
          JOIN public.subscription_plans p ON p.environment = c.environment AND p.code = c.plan_code
          WHERE c.user_id = auth.uid() AND c.mode = 'subscription' AND p.product = 'diesel')
        AND EXISTS (
          SELECT 1 FROM public.subscriptions l
          WHERE l.user_id = auth.uid() AND l.stripe_subscription_id IS NULL
            AND l.status IN ('active','trial')
            AND l.starts_at <= now() AND (l.expires_at IS NULL OR l.expires_at > now())))
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.diesel_entitlement(p_user uuid)
RETURNS TABLE (plan_code text, plan_name text, monthly_limit integer, unlimited boolean,
               source text, contract_count integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.active_diesel_contracts(p_user);
  IF v_count > 0 THEN
    RETURN QUERY SELECT a.plan_code, a.plan_name, a.monthly_limit, a.unlimited, a.source, v_count
      FROM public.active_diesel_contracts(p_user) a
      ORDER BY a.unlimited DESC, a.monthly_limit DESC NULLS LAST LIMIT 1;
    RETURN;
  END IF;
  -- Legado: plano mapeado no catálogo Diesel recebe o limite do plano; sem mapeamento,
  -- acesso preservado e sem limite (regra comercial pendente).
  RETURN QUERY
    SELECT l.plan_code, coalesce(p.name, l.plan_name),
      p.monthly_calculation_limit,
      CASE WHEN p.code IS NULL THEN true ELSE p.unlimited_calculations END,
      CASE WHEN p.code IS NULL THEN 'legado_sem_mapeamento' ELSE 'legado_mapeado' END,
      1
    FROM public.subscriptions l
    LEFT JOIN LATERAL (
      SELECT sp.* FROM public.subscription_plans sp
      WHERE sp.code = l.plan_code AND sp.product = 'diesel' AND sp.is_active
      ORDER BY (sp.environment = coalesce(l.environment, 'production')) DESC LIMIT 1
    ) p ON true
    WHERE l.user_id = p_user AND l.stripe_subscription_id IS NULL
      AND l.status IN ('active','trial') AND l.starts_at <= now() AND (l.expires_at IS NULL OR l.expires_at > now())
      -- Contrato Diesel Stripe suspenso ou vencido não reativa o legado.
      AND NOT EXISTS (
        SELECT 1 FROM public.stripe_contracts c
        JOIN public.subscription_plans sp
          ON sp.environment = c.environment AND sp.code = c.plan_code
        WHERE c.user_id = p_user AND c.mode = 'subscription' AND sp.product = 'diesel')
    ORDER BY l.starts_at DESC LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.diesel_multiple_contracts()
RETURNS TABLE (user_id uuid, contracts integer, plan_codes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT combined.user_id, count(*)::integer, array_agg(combined.code ORDER BY combined.code)
  FROM (
    SELECT c.user_id, c.plan_code AS code
    FROM public.stripe_contracts c
    JOIN public.subscription_plans p ON p.environment = c.environment AND p.code = c.plan_code
    WHERE c.mode = 'subscription' AND p.product = 'diesel'
      AND c.status IN ('active','trialing') AND c.access_until > now()
    UNION ALL
    SELECT l.user_id, coalesce(l.plan_code, l.plan_name) AS code
    FROM public.subscriptions l
    WHERE l.stripe_subscription_id IS NULL AND l.status IN ('active','trial')
      AND l.starts_at <= now() AND (l.expires_at IS NULL OR l.expires_at > now())
  ) combined
  WHERE auth.uid() IS NULL OR public.has_staff_read_access(auth.uid())
  GROUP BY combined.user_id
  HAVING count(*) > 1;
$$;

CREATE OR REPLACE FUNCTION public.has_stripe_access(p_course_code text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT CASE WHEN p_course_code IS NULL THEN public.has_product_access('diesel')
    ELSE public.has_product_access('course', p_course_code) END;
$$;
REVOKE EXECUTE ON FUNCTION public.has_stripe_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_stripe_access(text) TO authenticated;

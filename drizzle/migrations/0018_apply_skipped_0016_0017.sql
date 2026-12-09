-- Catch-up for 0016_scope_paid_content_by_environment and
-- 0017_independent_recurring_contracts. Their journal timestamps are older
-- than the newest applied migration, so the migrator skips them on databases
-- that already ran 0014. Every statement is idempotent: on a fresh database,
-- where 0016 and 0017 do run, this file changes nothing.

-- ===== 0016_scope_paid_content_by_environment =====
ALTER TABLE public.content_items
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'production';
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'content_items_environment_check'
      AND conrelid = 'public.content_items'::regclass
  ) THEN
    ALTER TABLE public.content_items
      ADD CONSTRAINT content_items_environment_check CHECK (environment IN ('test', 'production'));
  END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.has_paid_plan_access(_plan_code text, _environment text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(_environment IN ('test', 'production'), false)
    AND auth.uid() IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.subscriptions AS s
        JOIN public.subscription_plans AS p
          ON p.code = s.plan_code
          AND p.environment = s.environment
          AND p.payment_mode = 'subscription'
        WHERE s.user_id = auth.uid()
          AND s.plan_code = _plan_code
          AND s.environment = _environment
          AND s.status = 'active'::public.subscription_status
          AND (s.expires_at IS NULL OR s.expires_at > now())
      )
      OR EXISTS (
        SELECT 1
        FROM public.one_time_access AS o
        WHERE o.user_id = auth.uid()
          AND o.plan_code = _plan_code
          AND o.environment = _environment
          AND o.starts_at <= now()
          AND o.expires_at > now()
      )
    )
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.has_paid_plan_access(text, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.has_paid_plan_access(text, text) TO authenticated, service_role;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.has_paid_plan_access(_plan_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.has_paid_plan_access(_plan_code, 'production')
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.has_paid_plan_access(text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.has_paid_plan_access(text) TO authenticated, service_role;
--> statement-breakpoint
ALTER POLICY content_items_select ON public.content_items
  USING (
    public.has_staff_read_access(auth.uid())
    OR (is_active AND public.has_paid_plan_access(plan_code, environment))
  );
--> statement-breakpoint
ALTER POLICY paid_content_read ON storage.objects
  USING (
    bucket_id = 'paid-content'
    AND (
      public.has_staff_read_access(auth.uid())
      OR EXISTS (
        SELECT 1
        FROM public.content_items AS ci
        WHERE ci.storage_path = storage.objects.name
          AND ci.is_active
          AND public.has_paid_plan_access(ci.plan_code, ci.environment)
      )
    )
  );
--> statement-breakpoint

-- ===== 0017_independent_recurring_contracts =====
CREATE OR REPLACE FUNCTION public.recurring_product_family(_plan_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN left(lower(_plan_code), 7) = 'diesel_' THEN 'diesel'
    WHEN left(lower(_plan_code), 5) = 'news_' THEN 'news'
    WHEN NULLIF(btrim(_plan_code), '') IS NULL THEN 'legacy'
    ELSE 'plan:' || lower(_plan_code)
  END
$$;
--> statement-breakpoint
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS product_family text GENERATED ALWAYS AS (public.recurring_product_family(plan_code)) STORED;
--> statement-breakpoint
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_user_id_key;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_environment_stripe_contract_key
  ON public.subscriptions (environment, stripe_subscription_id);
--> statement-breakpoint
DROP INDEX IF EXISTS public.subscriptions_stripe_subscription_id_key;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_active_family_environment_key
  ON public.subscriptions (user_id, environment, product_family)
  WHERE status IN ('active', 'trial') AND environment IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.recurring_checkout_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  environment text NOT NULL CHECK (environment IN ('test', 'production')),
  product_family text NOT NULL,
  expires_at timestamptz NOT NULL,
  UNIQUE (user_id, environment, product_family)
);
--> statement-breakpoint
ALTER TABLE public.recurring_checkout_holds ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.recurring_checkout_holds FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_checkout_holds TO service_role;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.reserve_recurring_checkout(_user_id uuid, _environment text, _plan_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  family text := public.recurring_product_family(_plan_code);
  hold_id uuid;
BEGIN
  -- Serialize the family check and hold while separate browser tabs request
  -- Checkout at the same time. The scoped unique index protects fulfillment.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    _user_id::text || ':' || _environment || ':' || family, 0));
  IF EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.user_id = _user_id
      AND (s.environment = _environment OR (_environment = 'production' AND s.environment IS NULL))
      AND s.product_family = family
      AND s.status IN ('active', 'trial')
  ) THEN
    RETURN NULL;
  END IF;

  -- The timestamp is for operations, never an automatic release: a payment
  -- can succeed before expiry while its webhook is still being delivered.
  -- Only confirmed fulfillment/expiration or reviewed reconciliation releases.
  INSERT INTO public.recurring_checkout_holds (user_id, environment, product_family, expires_at)
    VALUES (_user_id, _environment, family, now() + interval '35 minutes')
    ON CONFLICT (user_id, environment, product_family) DO NOTHING
    RETURNING id INTO hold_id;

  RETURN hold_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reserve_recurring_checkout(uuid, text, text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.reserve_recurring_checkout(uuid, text, text) TO service_role;
-- Keep a recoverable contract from freeing its slot when paid access is suspended.
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS stripe_recovery_pending boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_reserved_family_environment_key
  ON public.subscriptions (user_id, environment, product_family)
  WHERE (status IN ('active', 'trial') OR stripe_recovery_pending) AND environment IS NOT NULL;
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
      AND (s.status IN ('active', 'trial') OR s.stripe_recovery_pending)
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

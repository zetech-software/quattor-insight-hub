-- Keep every existing row and the original Stripe linkage. Never reconstruct
-- a missing contract from the catalogue: reconcile legacy Stripe subscriptions
-- before enabling the new Checkout flow.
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
  ADD COLUMN product_family text GENERATED ALWAYS AS (public.recurring_product_family(plan_code)) STORED;
--> statement-breakpoint
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_user_id_key;
--> statement-breakpoint

-- Nullable legacy environments are left untouched. New contracts always carry
-- an environment. A legacy contract marked active/trial cannot be guessed.
CREATE UNIQUE INDEX subscriptions_environment_stripe_contract_key
  ON public.subscriptions (environment, stripe_subscription_id);
--> statement-breakpoint
DROP INDEX IF EXISTS public.subscriptions_stripe_subscription_id_key;
--> statement-breakpoint
CREATE UNIQUE INDEX subscriptions_active_family_environment_key
  ON public.subscriptions (user_id, environment, product_family)
  WHERE status IN ('active', 'trial') AND environment IS NOT NULL;
--> statement-breakpoint

CREATE TABLE public.recurring_checkout_holds (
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

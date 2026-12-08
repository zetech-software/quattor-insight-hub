ALTER TABLE public.subscription_plans
  ADD CONSTRAINT subscription_plans_code_environment_key UNIQUE (code, environment);

ALTER TABLE public.subscription_plans
  DROP CONSTRAINT subscription_plans_code_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.subscription_plans'::regclass
      AND c.contype = 'u'
      AND pg_get_constraintdef(c.oid) = 'UNIQUE (code, environment)'
  ) THEN
    RAISE EXCEPTION 'subscription_plans must be unique on (code, environment)';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.subscription_plans'::regclass
      AND c.contype = 'u'
      AND pg_get_constraintdef(c.oid) = 'UNIQUE (code)'
  ) THEN
    RAISE EXCEPTION 'subscription_plans must not remain unique on code alone';
  END IF;
END $$;
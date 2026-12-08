CREATE TABLE public.one_time_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  plan_code text NOT NULL,
  environment text NOT NULL,
  stripe_checkout_session_id text NOT NULL UNIQUE,
  stripe_payment_intent_id text,
  stripe_customer_id text,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX one_time_access_user_idx ON public.one_time_access (user_id, plan_code, expires_at);

GRANT SELECT ON public.one_time_access TO authenticated;
GRANT ALL ON public.one_time_access TO service_role;

ALTER TABLE public.one_time_access ENABLE ROW LEVEL SECURITY;

CREATE POLICY one_time_access_select ON public.one_time_access
  FOR SELECT TO authenticated
  USING ((auth.uid() = user_id) OR public.has_staff_read_access(auth.uid()));
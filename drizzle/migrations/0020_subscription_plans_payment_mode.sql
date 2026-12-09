-- 0010 references subscription_plans.payment_mode, but no migration in the
-- repo creates that column. In production the column exists (added outside
-- the migrations), so a fresh database from the repo fails at 0010 with
-- "column p.payment_mode does not exist". Create it here, before any
-- migration that depends on it is re-run on a fresh database.
-- Default 'subscription': existing plans are recurring, and the app treats
-- plans without payment_mode as recurring (src/lib/subscriptionPlans.ts).
ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'subscription'
  CHECK (payment_mode IN ('payment', 'subscription'));

-- Run only on a fresh disposable PostgreSQL database. All evidence is synthetic.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
CREATE TYPE public.subscription_status AS ENUM ('active', 'trial', 'expired', 'cancelled');
CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users ON DELETE CASCADE,
  environment text,
  plan_code text,
  stripe_subscription_id text,
  status public.subscription_status NOT NULL DEFAULT 'trial'
);
CREATE UNIQUE INDEX subscriptions_stripe_subscription_id_key
  ON public.subscriptions (stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL;

\ir ../../drizzle/migrations/0017_independent_recurring_contracts.sql
\ir ../../drizzle/migrations/0019_stripe_recovery_reserves_contract_family.sql

BEGIN;

DO $test$
DECLARE
  customer_id uuid := gen_random_uuid();
  hold uuid;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (customer_id, 'recorrencia@example.test');

  INSERT INTO public.subscriptions
    (user_id, environment, stripe_subscription_id, plan_code, status)
  VALUES
    (customer_id, 'production', 'sub_diesel', 'diesel_1_30_mensal', 'active'),
    (customer_id, 'production', 'sub_news', 'news_mensal', 'active'),
    (customer_id, 'test', 'sub_diesel', 'diesel_31_100_mensal', 'active');

  IF (SELECT count(*) FROM public.subscriptions WHERE user_id = customer_id) <> 3 THEN
    RAISE EXCEPTION 'Contratos coexistentes não foram preservados';
  END IF;
  IF public.reserve_recurring_checkout(customer_id, 'production', 'diesel_31_100_mensal') IS NOT NULL THEN
    RAISE EXCEPTION 'Permitiu uma segunda compra Diesel antes de finalizar o contrato anterior';
  END IF;
  IF public.reserve_recurring_checkout(customer_id, 'production', 'news_anual') IS NOT NULL THEN
    RAISE EXCEPTION 'Permitiu comprar uma segunda assinatura da Biblioteca antes de finalizar a primeira';
  END IF;
  IF NOT EXISTS (
    SELECT FROM public.subscriptions WHERE user_id = customer_id
      AND product_family = 'news' AND environment = 'production'
  ) THEN
    RAISE EXCEPTION 'Biblioteca não foi classificada independentemente';
  END IF;

  BEGIN
    INSERT INTO public.subscriptions
      (user_id, environment, stripe_subscription_id, plan_code, status)
    VALUES (customer_id, 'production', 'sub_diesel_2', 'diesel_31_100_anual', 'active');
    RAISE EXCEPTION 'Permitiu duas assinaturas Diesel ativas na mesma conta e ambiente';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  UPDATE public.subscriptions SET status = 'expired', stripe_recovery_pending = true
    WHERE user_id = customer_id AND stripe_subscription_id = 'sub_diesel' AND environment = 'production';
  IF public.reserve_recurring_checkout(customer_id, 'production', 'diesel_31_100_mensal') IS NOT NULL THEN
    RAISE EXCEPTION 'Recusa com possível recuperação abriu um segundo Checkout Diesel';
  END IF;
  BEGIN
    INSERT INTO public.subscriptions (user_id, environment, stripe_subscription_id, plan_code, status)
    VALUES (customer_id, 'production', 'sub_diesel_nova', 'diesel_31_100_anual', 'active');
    RAISE EXCEPTION 'Índice permitiu um contrato novo com uma recuperação pendente';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  UPDATE public.subscriptions SET status = 'active', stripe_recovery_pending = false
    WHERE user_id = customer_id AND stripe_subscription_id = 'sub_diesel' AND environment = 'production';
  IF public.reserve_recurring_checkout(customer_id, 'production', 'diesel_31_100_mensal') IS NOT NULL THEN
    RAISE EXCEPTION 'Contrato recuperado deixou outra contratação passar';
  END IF;

  UPDATE public.subscriptions SET status = 'cancelled'
    WHERE user_id = customer_id AND stripe_subscription_id = 'sub_diesel' AND environment = 'production';
  hold := public.reserve_recurring_checkout(customer_id, 'production', 'diesel_31_100_mensal');
  IF hold IS NULL THEN RAISE EXCEPTION 'Não aceitou reserva depois de encerramento'; END IF;

  -- Uma reserva antiga pode representar pagamento com aviso atrasado.
  UPDATE public.recurring_checkout_holds SET expires_at = now() - interval '1 day'
    WHERE id = hold;
  IF public.reserve_recurring_checkout(customer_id, 'production', 'diesel_1_30_mensal') IS NOT NULL THEN
    RAISE EXCEPTION 'Liberou automaticamente a reserva sem verificar o pagamento';
  END IF;

  IF has_function_privilege('authenticated', 'public.reserve_recurring_checkout(uuid,text,text)', 'execute')
    OR has_table_privilege('authenticated', 'public.recurring_checkout_holds', 'delete') THEN
    RAISE EXCEPTION 'Cliente recebeu controle direto sobre a reserva';
  END IF;
END;
$test$;

ROLLBACK;

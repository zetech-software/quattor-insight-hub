-- Run only against a disposable database after 0013. All evidence is synthetic.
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

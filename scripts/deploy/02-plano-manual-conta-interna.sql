-- JANELA DE MANUTENÇÃO — logo após 01-catalogo-producao.sql. Requer autorização do responsável.
-- Preserva o acesso da(s) conta(s) INTERNA(S) com papel 'client' que hoje não têm registro em
-- public.subscriptions, concedendo um plano MANUAL (legado, sem Stripe) — mesmo efeito de
-- public.set_legacy_plan(), que exige sessão de administrador e por isso não roda no SQL editor.
-- NÃO altera nem apaga cálculos, perfis, papéis ou contas. Idempotente.
-- Plano escolhido: ajustar v_plan se o responsável decidir outro (ex.: 'diesel_superior_mensal').
BEGIN;
-- Antes: quem será afetado e quantos cálculos tem (só leitura)
SELECT r.user_id, (SELECT count(*) FROM public.calculations c WHERE c.user_id = r.user_id) AS calculos
FROM public.user_roles r
WHERE r.role = 'client'
  AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = r.user_id)
  AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id = r.user_id AND x.role <> 'client');

WITH v AS (SELECT 'diesel_basico_mensal'::text AS v_plan),
alvo AS (
  SELECT r.user_id FROM public.user_roles r
  WHERE r.role = 'client'
    AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = r.user_id)
    AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id = r.user_id AND x.role <> 'client')
)
INSERT INTO public.subscriptions (user_id, status, plan_name, plan_code, starts_at)
SELECT a.user_id, 'active', p.name, p.code, now()
FROM alvo a CROSS JOIN v JOIN public.subscription_plans p
  ON p.code = v.v_plan AND p.environment = 'production'
ON CONFLICT (user_id) DO NOTHING;

-- Depois: conferir plano e cálculos inalterados
SELECT s.user_id, s.plan_code, s.status, s.stripe_subscription_id IS NULL AS manual,
       (SELECT count(*) FROM public.calculations c WHERE c.user_id = s.user_id) AS calculos
FROM public.subscriptions s ORDER BY s.created_at;
COMMIT;

-- JANELA DE MANUTENÇÃO — passo 8. Executar no SQL editor da Lovable SOMENTE após as migrations 0007→0013.
-- Catálogo de PRODUÇÃO (Stripe live, conta Qu4ttuor acct_1UGjr2C9Hplquc9G). IDs conferidos em
-- docs/STRIPE-PRECOS-VERIFICADOS.md. Idempotente: pode ser reexecutado.
-- Calculadora Diesel: ATIVA (comercializável).
-- Biblioteca News e Minicurso: estrutura preservada, INATIVOS (is_active=false) até haver conteúdo.
--   Plano inativo não aparece em public-plans e o create-checkout recusa (404 "Plano indisponível").
-- Franquia: renovação MENSAL das inserções também nos planos anuais (regra provisória, aguardando
--   confirmação comercial). "Superior" = ilimitado.
BEGIN;
INSERT INTO public.subscription_plans
  (code, name, environment, product, checkout_mode, billing_period, amount_cents, currency,
   monthly_calculation_limit, unlimited_calculations, stripe_product_id, stripe_price_id, is_active, sort_order)
VALUES
  ('diesel_basico_mensal','Diesel Básico','production','diesel','subscription','mensal',10000,'brl',30,false,'prod_VZDoUZuw5DcTNL','price_1UY5NFC9Hplquc9Gv3tImZJA',true,1),
  ('diesel_basico_anual','Diesel Básico','production','diesel','subscription','anual',100000,'brl',30,false,'prod_VZDoUZuw5DcTNL','price_1UY5OkC9Hplquc9GwHMz9oOQ',true,2),
  ('diesel_intermediario_mensal','Diesel Intermediário','production','diesel','subscription','mensal',30000,'brl',100,false,'prod_VZDoUZuw5DcTNL','price_1UY5OkC9Hplquc9G5MDSknOn',true,3),
  ('diesel_intermediario_anual','Diesel Intermediário','production','diesel','subscription','anual',300000,'brl',100,false,'prod_VZDoUZuw5DcTNL','price_1UY5OkC9Hplquc9G8D5I139D',true,4),
  ('diesel_superior_mensal','Diesel Superior','production','diesel','subscription','mensal',50000,'brl',NULL,true,'prod_VZDoUZuw5DcTNL','price_1UY5OkC9Hplquc9GlE5oVraF',true,5),
  ('diesel_superior_anual','Diesel Superior','production','diesel','subscription','anual',500000,'brl',NULL,true,'prod_VZDoUZuw5DcTNL','price_1UY5OkC9Hplquc9GPpuuWqS5',true,6),
  ('news_mensal','Biblioteca News','production','news','subscription','mensal',1000,'brl',NULL,false,'prod_VZDckPYXzty0kz','price_1UY5B4C9Hplquc9GHG64Bdh6',false,7),
  ('news_anual','Biblioteca News','production','news','subscription','anual',10000,'brl',NULL,false,'prod_VZDckPYXzty0kz','price_1UY5BaC9Hplquc9GFs7TZx64',false,8),
  ('minicurso_modulo','Minicurso Qu4ttuor (módulo)','production','course','payment','mensal',1500,'brl',NULL,false,'prod_VZDrmh5DnUOKvj','price_1UY5PlC9Hplquc9Gn8X4Os5j',false,9)
ON CONFLICT (environment, code) DO UPDATE SET
  name = EXCLUDED.name, product = EXCLUDED.product, checkout_mode = EXCLUDED.checkout_mode,
  billing_period = EXCLUDED.billing_period, amount_cents = EXCLUDED.amount_cents, currency = EXCLUDED.currency,
  monthly_calculation_limit = EXCLUDED.monthly_calculation_limit, unlimited_calculations = EXCLUDED.unlimited_calculations,
  stripe_product_id = EXCLUDED.stripe_product_id, stripe_price_id = EXCLUDED.stripe_price_id,
  is_active = EXCLUDED.is_active, sort_order = EXCLUDED.sort_order;

-- Conferência (deve retornar 6 ativos diesel e 3 inativos news/course):
SELECT product, is_active, count(*) FROM public.subscription_plans WHERE environment = 'production'
GROUP BY 1, 2 ORDER BY 1, 2;
COMMIT;

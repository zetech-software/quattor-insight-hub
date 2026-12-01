-- Catálogo de HOMOLOGAÇÃO (Stripe modo de teste). Aplicar somente na pilha Supabase local.
-- IDs de teste criados em 01/12/2026; ver docs/STRIPE-PRECOS-VERIFICADOS.md.
-- O código "minicurso_teste_01" é sintético: o conteúdo real dos módulos ainda não foi definido.
INSERT INTO public.subscription_plans
  (code, name, environment, product, checkout_mode, billing_period, amount_cents, currency,
   monthly_calculation_limit, unlimited_calculations, stripe_product_id, stripe_price_id, is_active, sort_order)
VALUES
  ('diesel_basico_mensal','Diesel Básico','test','diesel','subscription','mensal',10000,'brl',30,false,'prod_VjKQtwoG6hyi2k','price_1UhrlKC9Hplquc9Gj10QRPI8',true,1),
  ('diesel_basico_anual','Diesel Básico','test','diesel','subscription','anual',100000,'brl',30,false,'prod_VjKQtwoG6hyi2k','price_1UhrmDC9Hplquc9GTWPfkz7u',true,2),
  ('diesel_intermediario_mensal','Diesel Intermediário','test','diesel','subscription','mensal',30000,'brl',100,false,'prod_VjKQtwoG6hyi2k','price_1UhrmSC9Hplquc9GHehQ4Nb3',true,3),
  ('diesel_intermediario_anual','Diesel Intermediário','test','diesel','subscription','anual',300000,'brl',100,false,'prod_VjKQtwoG6hyi2k','price_1UhrmiC9Hplquc9G7S7K4Th2',true,4),
  ('diesel_superior_mensal','Diesel Superior','test','diesel','subscription','mensal',50000,'brl',NULL,true,'prod_VjKQtwoG6hyi2k','price_1UhrmxC9Hplquc9GJJZinvS0',true,5),
  ('diesel_superior_anual','Diesel Superior','test','diesel','subscription','anual',500000,'brl',NULL,true,'prod_VjKQtwoG6hyi2k','price_1UhrnCC9Hplquc9GVyYbViwY',true,6),
  ('news_mensal','Biblioteca News','test','news','subscription','mensal',1000,'brl',NULL,false,'prod_VjKOGgT4mRPZej','price_1UhrjHC9Hplquc9GPaNViIr5',true,7),
  ('news_anual','Biblioteca News','test','news','subscription','anual',10000,'brl',NULL,false,'prod_VjKOGgT4mRPZej','price_1UhrkIC9Hplquc9GxNfIoxVd',true,8),
  ('minicurso_teste_01','Minicurso (módulo de teste)','test','course','payment','mensal',1500,'brl',NULL,false,'prod_VjKNaIpW4TL6xj','price_1UhriiC9Hplquc9GkXSdJSPG',true,9)
ON CONFLICT (environment, code) DO UPDATE SET
  stripe_product_id = EXCLUDED.stripe_product_id, stripe_price_id = EXCLUDED.stripe_price_id,
  amount_cents = EXCLUDED.amount_cents, is_active = EXCLUDED.is_active;

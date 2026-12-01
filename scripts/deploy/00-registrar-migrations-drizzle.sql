-- JANELA DE MANUTENÇÃO — passo 3b. Executar SOMENTE se as migrations 0007→0013 foram aplicadas
-- manualmente pelo SQL editor (o SQL editor não registra migrations). Sem este registro, a Lovable
-- tentaria reaplicá-las na próxima alteração de estrutura. Se a própria Lovable aplicou as
-- migrations (pelo chat), NÃO executar: ela já registra.
-- Hash e data gerados a partir dos arquivos versionados (sha256 do conteúdo; "when" do journal).
BEGIN;
SELECT count(*) AS antes, max(created_at) AS ultima FROM drizzle.__drizzle_migrations; -- esperado: 7
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
SELECT v.hash, v.created_at FROM (VALUES
  ('cb95c2bc55b20c954d32de74ccf26f17ed4ad3a82775984722459ccdcf2cb2a6', 1792431293211), -- 0007_protect_profile_administration
  ('cac9cd9b88ea4288d28c5be3d44abb5064384eb96a7903881a11f283681e13f7', 1792431293212), -- 0008_enforce_account_access
  ('d2dbd2b8ad167167528d1022f5a4767146e19ce2f43a8ae553ce290792a6a039', 1792431293213), -- 0009_verify_password_change
  ('dc204a6c390370fe7af0efc9deca02573f9028d061bc6c842c38930147d0d1bd', 1792444800000), -- 0010_stripe_contracts_and_webhook_recovery
  ('89798fe84314321b8677488297065dfd1c0a3e0fb972b4dd22bac5b836c41299', 1792444801000), -- 0011_diesel_quota_and_product_rights
  ('6a6193f862b77d8fa3afd7e71480e5990918b13e99abc4a047da0045bf748230', 1792444802000), -- 0012_preserve_legacy_access
  ('a5e13050f614afb21e7e0ce79f6d64be06a7c267c6808b0592315952edf3e657', 1792444803000) -- 0013_consolidation_access_assistant_and_content
) AS v(hash, created_at)
WHERE NOT EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations m WHERE m.hash = v.hash);
SELECT count(*) AS depois, max(created_at) AS ultima FROM drizzle.__drizzle_migrations; -- esperado: 14 / 1792444803000
COMMIT;

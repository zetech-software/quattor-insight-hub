-- Ensaio de implantação: clientes EXISTENTES sintéticos no estado da main (produção atual).
-- Uso exclusivo em banco descartável local.
DO $$
DECLARE u record;
BEGIN
  FOR u IN SELECT * FROM (VALUES
    ('11111111-1111-4111-8111-111111111111'::uuid, 'legado.ativo@homolog.test'),
    ('22222222-2222-4222-8222-222222222222'::uuid, 'legado.semassinatura@homolog.test'),
    ('33333333-3333-4333-8333-333333333333'::uuid, 'legado.vencido@homolog.test'),
    ('44444444-4444-4444-8444-444444444444'::uuid, 'admin@homolog.test')) AS t(id, email)
  LOOP
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      crypt('Rehearsal-Only-Local-9', gen_salt('bf')), now() - interval '200 days',
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.email), now() - interval '200 days', now())
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
    VALUES (gen_random_uuid(), u.id, u.id::text, 'email', jsonb_build_object('sub', u.id::text, 'email', u.email), now(), now())
    ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

UPDATE public.profiles SET is_active = true WHERE user_id IN (
  '11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444');

INSERT INTO public.user_roles (user_id, role) VALUES
  ('11111111-1111-4111-8111-111111111111','client'),
  ('22222222-2222-4222-8222-222222222222','client'),
  ('33333333-3333-4333-8333-333333333333','client'),
  ('44444444-4444-4444-8444-444444444444','admin')
ON CONFLICT DO NOTHING;

INSERT INTO public.subscriptions (user_id, plan_name, status, starts_at, expires_at) VALUES
  ('11111111-1111-4111-8111-111111111111','Contrato antigo','active', now() - interval '200 days', NULL),
  ('33333333-3333-4333-8333-333333333333','Contrato antigo','active', now() - interval '400 days', now() - interval '10 days');

INSERT INTO public.calculations (user_id, data, numero_nf, volume_nf, peso_liquido, massa_especifica_20_nf,
  temperatura_amostra, densidade_amostra, temperatura_ct, situacao)
SELECT '11111111-1111-4111-8111-111111111111', current_date - g, 'NF-' || g, 1000, 840, 0.84, 25, 0.84, 25, 'OK'
FROM generate_series(1,2) g;

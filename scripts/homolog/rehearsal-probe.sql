-- Mede, para cada cliente existente, o que ele enxerga/faz com a sessão dele (RLS real).
\pset format unaligned
\pset tuples_only on
CREATE OR REPLACE FUNCTION pg_temp.probe(p_user uuid, p_label text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n int; ins text; prof text; acc text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.calculations;
  SELECT coalesce(string_agg(is_active::text, ','), 'nenhum') INTO prof FROM public.profiles WHERE user_id = p_user;
  BEGIN
    INSERT INTO public.calculations (user_id, data, numero_nf, volume_nf, peso_liquido, massa_especifica_20_nf,
      temperatura_amostra, densidade_amostra, temperatura_ct, situacao)
    VALUES (p_user, current_date, 'ENSAIO', 1, 1, 1, 1, 1, 1, 'OK');
    ins := 'insert direto PERMITIDO';
  EXCEPTION WHEN OTHERS THEN ins := 'insert direto negado (' || SQLSTATE || ')';
  END;
  BEGIN
    EXECUTE 'SELECT public.has_product_access(''diesel'')::text' INTO acc;
  EXCEPTION WHEN OTHERS THEN acc := 'n/d';
  END;
  RESET ROLE;
  RETURN format('%s | cálculos visíveis=%s | perfil ativo=%s | %s | acesso diesel=%s', p_label, n, prof, ins, acc);
END $$;
BEGIN;
SELECT pg_temp.probe('11111111-1111-4111-8111-111111111111', 'L1 legado ativo      ');
SELECT pg_temp.probe('22222222-2222-4222-8222-222222222222', 'L2 sem assinatura    ');
SELECT pg_temp.probe('33333333-3333-4333-8333-333333333333', 'L3 legado vencido    ');
SELECT pg_temp.probe('44444444-4444-4444-8444-444444444444', 'A1 admin             ');
ROLLBACK;

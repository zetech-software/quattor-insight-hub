-- Run only on a disposable database: psql -X -v ON_ERROR_STOP=1 -f tests/sql/calculation_history_pagination.sql
BEGIN;
CREATE SCHEMA auth;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;

CREATE TABLE public.calculations (
  id uuid PRIMARY KEY, user_id uuid NOT NULL, created_at timestamptz NOT NULL,
  data date NOT NULL, numero_nf text, placa_ct text, municipio_base text,
  diferenca_volume numeric, volume_nf numeric NOT NULL, volume_atestado numeric, situacao text
);
GRANT SELECT ON public.calculations TO authenticated;
ALTER TABLE public.calculations ENABLE ROW LEVEL SECURITY;
CREATE POLICY calculations_select ON public.calculations FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR auth.uid() = '00000000-0000-4000-8000-000000000001'::uuid);

\ir ../../drizzle/migrations/0013_calculation_history_pagination.sql

INSERT INTO public.calculations (id, user_id, created_at, data, numero_nf, placa_ct, municipio_base, diferenca_volume, volume_nf)
SELECT
  ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  '00000000-0000-4000-8000-000000000001', '2026-12-01T12:00:00Z', '2026-11-30',
  CASE WHEN n = 1 THEN 'NF_LITERAL_%' ELSE 'NF-' || n END,
  CASE WHEN n = 2 THEN 'AAA-1111' ELSE NULL END,
  'Paulínia', CASE n % 3 WHEN 0 THEN NULL WHEN 1 THEN -1 ELSE 0.1 END, 100
FROM generate_series(1, 1005) n;

INSERT INTO public.calculations (id, user_id, created_at, data, numero_nf, municipio_base, diferenca_volume, volume_nf, volume_atestado)
VALUES ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002',
        '2026-12-02T12:00:00Z', '2026-11-30', 'NF_LITERAL_%', 'Paulínia', 0.05, 200, 300);

DO $$
BEGIN
  IF has_function_privilege('anon', 'public.calculation_history_page(text,integer,timestamptz,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.calculation_history_stats(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Funções de histórico acessíveis à internet anônima';
  END IF;
END $$;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  _page jsonb;
  _row jsonb;
  _stats jsonb;
  _last_time timestamptz;
  _last_id uuid;
  _seen uuid[] := '{}';
  _count integer := 0;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  -- The simulated viewer can read other tenants as staff; the client endpoints still must not.
  IF (SELECT count(*) FROM public.calculations) <> 1006 THEN
    RAISE EXCEPTION 'A fixture requer RLS de leitura ampliada para o primeiro usuário';
  END IF;
  _stats := public.calculation_history_stats('30/11/2026');
  IF _stats IS DISTINCT FROM '{"total":1005,"sobras":335,"faltas":335,"semDiferenca":335,"volumeTotal":100500,"primeiraData":"2026-11-30","ultimaData":"2026-11-30"}'::jsonb THEN
    RAISE EXCEPTION 'Resumo histórico incorreto: %', _stats;
  END IF;
  LOOP
    _page := public.calculation_history_page('Paulínia', 100, _last_time, _last_id);
    FOR _row IN SELECT * FROM jsonb_array_elements(_page->'rows') LOOP
      IF _row->>'user_id' <> '00000000-0000-4000-8000-000000000001' THEN
        RAISE EXCEPTION 'Linha de outro usuário no histórico';
      END IF;
      IF (_row->>'id')::uuid = ANY(_seen) THEN RAISE EXCEPTION 'Linha duplicada no cursor'; END IF;
      IF _last_id IS NOT NULL AND (_row->>'id')::uuid >= _last_id THEN RAISE EXCEPTION 'Ordenação instável'; END IF;
      _last_id := (_row->>'id')::uuid;
      _last_time := (_row->>'created_at')::timestamptz;
      _seen := array_append(_seen, _last_id);
      _count := _count + 1;
    END LOOP;
    EXIT WHEN NOT (_page->>'has_more')::boolean;
    IF _count > 1005 THEN RAISE EXCEPTION 'Cursor não encerrou'; END IF;
  END LOOP;
  IF _count <> 1005 OR cardinality(_seen) <> 1005 THEN
    RAISE EXCEPTION 'Exportação truncada: % de 1005 linhas', _count;
  END IF;
  IF public.calculation_history_stats('literal_%')->>'total' <> '1'
    OR public.calculation_history_stats('aaa-1111')->>'total' <> '1'
    OR public.calculation_history_stats('2026-11-30')->>'total' <> '1005'
    OR jsonb_array_length(public.calculation_history_page('', 10000)->'rows') <> 100
  THEN RAISE EXCEPTION 'Filtro literal ou limite de histórico incorreto'; END IF;

  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
  _stats := public.calculation_history_stats('literal_%');
  IF _stats->>'total' <> '1' OR _stats->>'semDiferenca' <> '1' OR _stats->>'volumeTotal' <> '300' THEN
    RAISE EXCEPTION 'Isolamento, tolerância ou volume atestado incorreto: %', _stats;
  END IF;
  IF public.calculation_history_page('literal_%') #>> '{rows,0,user_id}' <> '00000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'Cliente não recebeu a linha própria';
  END IF;
END $$;
ROLLBACK;

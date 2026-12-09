-- Client history is always personal, even if staff have wider table access.
-- The row cap applies to each bounded batch, not the total matching history.
CREATE INDEX IF NOT EXISTS idx_calculations_user_created_id
  ON public.calculations (user_id, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION public.calculation_history_page(
  p_search text DEFAULT '',
  p_limit integer DEFAULT 25,
  p_before_created_at timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH params AS (
    SELECT lower(left(btrim(coalesce(p_search, '')), 100)) AS needle,
           greatest(1, least(100, coalesce(p_limit, 25))) AS page_size
  ), candidates AS MATERIALIZED (
    SELECT c.*
    FROM public.calculations c
    CROSS JOIN params p
    WHERE c.user_id = (SELECT auth.uid())
      AND (
        (p_before_created_at IS NULL AND p_before_id IS NULL)
        OR (p_before_created_at IS NOT NULL AND p_before_id IS NOT NULL
            AND (c.created_at, c.id) < (p_before_created_at, p_before_id))
      )
      AND (
        p.needle = ''
        OR strpos(lower(coalesce(c.numero_nf, '')), p.needle) > 0
        OR strpos(lower(coalesce(c.placa_ct, '')), p.needle) > 0
        OR strpos(lower(coalesce(c.municipio_base, '')), p.needle) > 0
        OR strpos(to_char(c.data, 'YYYY-MM-DD'), p.needle) > 0
        OR strpos(to_char(c.data, 'DD/MM/YYYY'), p.needle) > 0
      )
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT (SELECT page_size + 1 FROM params)
  ), page AS (
    SELECT * FROM candidates ORDER BY created_at DESC, id DESC
    LIMIT (SELECT page_size FROM params)
  )
  SELECT jsonb_build_object(
    'rows', coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY created_at DESC, id DESC) FROM page), '[]'::jsonb),
    'has_more', (SELECT count(*) FROM candidates) > (SELECT page_size FROM params)
  );
$$;

CREATE OR REPLACE FUNCTION public.calculation_history_stats(p_search text DEFAULT '')
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH params AS (
    SELECT lower(left(btrim(coalesce(p_search, '')), 100)) AS needle
  )
  SELECT jsonb_build_object(
    'total', count(*),
    'sobras', count(*) FILTER (WHERE c.diferenca_volume > 0.05),
    'faltas', count(*) FILTER (WHERE c.diferenca_volume < -0.05),
    'semDiferenca', count(*) FILTER (WHERE abs(coalesce(c.diferenca_volume, 0)) <= 0.05),
    'volumeTotal', coalesce(sum(coalesce(c.volume_atestado, c.volume_nf)), 0),
    'primeiraData', to_char(min(c.data), 'YYYY-MM-DD'),
    'ultimaData', to_char(max(c.data), 'YYYY-MM-DD')
  )
  FROM public.calculations c
  CROSS JOIN params p
  WHERE c.user_id = (SELECT auth.uid())
    AND (
      p.needle = ''
      OR strpos(lower(coalesce(c.numero_nf, '')), p.needle) > 0
      OR strpos(lower(coalesce(c.placa_ct, '')), p.needle) > 0
      OR strpos(lower(coalesce(c.municipio_base, '')), p.needle) > 0
      OR strpos(to_char(c.data, 'YYYY-MM-DD'), p.needle) > 0
      OR strpos(to_char(c.data, 'DD/MM/YYYY'), p.needle) > 0
    );
$$;

REVOKE ALL ON FUNCTION public.calculation_history_page(text, integer, timestamptz, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.calculation_history_stats(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calculation_history_page(text, integer, timestamptz, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calculation_history_stats(text) TO authenticated;

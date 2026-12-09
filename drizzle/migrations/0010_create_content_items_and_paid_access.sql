-- 0010 references subscription_plans.payment_mode, but no earlier migration
-- creates that column. In production it exists (added outside the migrations),
-- so a fresh database from the repo fails here with
-- "column p.payment_mode does not exist". Create it first, idempotently.
-- Default 'subscription': existing plans are recurring, and the app treats
-- plans without payment_mode as recurring (src/lib/subscriptionPlans.ts).
ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'subscription'
  CHECK (payment_mode IN ('payment', 'subscription'));

CREATE OR REPLACE FUNCTION public.has_paid_plan_access(_plan_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.user_id = auth.uid()
        AND s.plan_code = _plan_code
        AND s.status = 'active'::public.subscription_status
        AND (s.expires_at IS NULL OR s.expires_at > now())
        -- Planos de pagamento único só liberam pelo acesso com prazo (one_time_access).
        AND NOT EXISTS (
          SELECT 1 FROM public.subscription_plans p
          WHERE p.code = s.plan_code AND p.payment_mode = 'payment'
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.one_time_access o
      WHERE o.user_id = auth.uid()
        AND o.plan_code = _plan_code
        AND o.starts_at <= now()
        AND o.expires_at > now()
    )
  )
$$;

REVOKE EXECUTE ON FUNCTION public.has_paid_plan_access(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_paid_plan_access(text) TO authenticated, service_role;

CREATE TABLE public.content_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  content_type text NOT NULL DEFAULT 'arquivo',
  description text,
  file_url text,
  storage_path text,
  file_name text,
  plan_code text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_items_type_check CHECK (content_type IN ('ebook', 'video', 'modulo', 'arquivo')),
  CONSTRAINT content_items_title_check CHECK (length(btrim(title)) > 0),
  CONSTRAINT content_items_plan_code_check CHECK (length(btrim(plan_code)) > 0),
  CONSTRAINT content_items_source_check CHECK (file_url IS NOT NULL OR storage_path IS NOT NULL),
  CONSTRAINT content_items_url_check CHECK (file_url IS NULL OR file_url ~* '^https?://')
);

CREATE INDEX content_items_plan_code_idx ON public.content_items (plan_code, sort_order);
CREATE UNIQUE INDEX content_items_storage_path_key ON public.content_items (storage_path) WHERE storage_path IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.content_items TO authenticated;
GRANT ALL ON public.content_items TO service_role;

ALTER TABLE public.content_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY content_items_select ON public.content_items
  FOR SELECT TO authenticated
  USING (
    public.has_staff_read_access(auth.uid())
    OR (is_active AND public.has_paid_plan_access(plan_code))
  );

CREATE POLICY content_items_insert ON public.content_items
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_area_access(auth.uid()));

CREATE POLICY content_items_update ON public.content_items
  FOR UPDATE TO authenticated
  USING (public.has_admin_area_access(auth.uid()))
  WITH CHECK (public.has_admin_area_access(auth.uid()));

CREATE POLICY content_items_delete ON public.content_items
  FOR DELETE TO authenticated
  USING (public.has_admin_area_access(auth.uid()));

CREATE TRIGGER update_content_items_updated_at
  BEFORE UPDATE ON public.content_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY paid_content_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'paid-content'
    AND (
      public.has_staff_read_access(auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.content_items ci
        WHERE ci.storage_path = storage.objects.name
          AND ci.is_active
          AND public.has_paid_plan_access(ci.plan_code)
      )
    )
  );

CREATE POLICY paid_content_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'paid-content' AND public.has_admin_area_access(auth.uid()));

CREATE POLICY paid_content_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'paid-content' AND public.has_admin_area_access(auth.uid()))
  WITH CHECK (bucket_id = 'paid-content' AND public.has_admin_area_access(auth.uid()));

CREATE POLICY paid_content_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'paid-content' AND public.has_admin_area_access(auth.uid()));
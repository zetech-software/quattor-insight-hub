-- Existing materials and new uploads from the existing admin UI are production
-- by default. Sandbox fixtures must explicitly opt in to the test environment.
ALTER TABLE public.content_items
  ADD COLUMN environment text NOT NULL DEFAULT 'production',
  ADD CONSTRAINT content_items_environment_check CHECK (environment IN ('test', 'production'));
--> statement-breakpoint
CREATE FUNCTION public.has_paid_plan_access(_plan_code text, _environment text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(_environment IN ('test', 'production'), false)
    AND auth.uid() IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.subscriptions AS s
        JOIN public.subscription_plans AS p
          ON p.code = s.plan_code
          AND p.environment = s.environment
          AND p.payment_mode = 'subscription'
        WHERE s.user_id = auth.uid()
          AND s.plan_code = _plan_code
          AND s.environment = _environment
          AND s.status = 'active'::public.subscription_status
          AND (s.expires_at IS NULL OR s.expires_at > now())
      )
      OR EXISTS (
        SELECT 1
        FROM public.one_time_access AS o
        WHERE o.user_id = auth.uid()
          AND o.plan_code = _plan_code
          AND o.environment = _environment
          AND o.starts_at <= now()
          AND o.expires_at > now()
      )
    )
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.has_paid_plan_access(text, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.has_paid_plan_access(text, text) TO authenticated, service_role;
--> statement-breakpoint
-- Keep the existing function contract for older callers, with a safe default:
-- an omitted environment authorizes only production entitlement.
CREATE OR REPLACE FUNCTION public.has_paid_plan_access(_plan_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.has_paid_plan_access(_plan_code, 'production')
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.has_paid_plan_access(text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.has_paid_plan_access(text) TO authenticated, service_role;
--> statement-breakpoint
-- Neither policy trusts a query parameter or the browser's build mode: it
-- authorizes against the environment stored on the content itself.
ALTER POLICY content_items_select ON public.content_items
  USING (
    public.has_staff_read_access(auth.uid())
    OR (is_active AND public.has_paid_plan_access(plan_code, environment))
  );
--> statement-breakpoint
ALTER POLICY paid_content_read ON storage.objects
  USING (
    bucket_id = 'paid-content'
    AND (
      public.has_staff_read_access(auth.uid())
      OR EXISTS (
        SELECT 1
        FROM public.content_items AS ci
        WHERE ci.storage_path = storage.objects.name
          AND ci.is_active
          AND public.has_paid_plan_access(ci.plan_code, ci.environment)
      )
    )
  );

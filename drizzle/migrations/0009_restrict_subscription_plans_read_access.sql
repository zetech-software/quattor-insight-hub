ALTER POLICY subscription_plans_select
ON public.subscription_plans
TO authenticated
USING (
  public.has_staff_read_access(auth.uid())
  OR EXISTS (
    SELECT 1
    FROM public.subscriptions AS own_subscription
    WHERE own_subscription.user_id = auth.uid()
      AND own_subscription.plan_code = subscription_plans.code
      AND own_subscription.environment = subscription_plans.environment
  )
);

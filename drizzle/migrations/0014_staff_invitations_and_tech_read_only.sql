ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'tech';

-- Supports staff operating the panel without granting the write policies
-- backed by has_admin_area_access() or has_role(..., 'admin').
CREATE OR REPLACE FUNCTION public.has_staff_read_access(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.user_id = _user_id
      AND (
        r.role::text IN ('admin', 'manager', 'support')
        OR (r.role::text = 'tech' AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = _user_id AND p.is_active AND NOT p.must_change_password
        ))
      )
  )
$$;

-- The technical account can read operational data, not create an
-- operational calculation or send a message under the guise of a client.
CREATE POLICY calculations_insert_without_tech ON public.calculations
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'tech'
  ));
CREATE POLICY calculations_update_without_tech ON public.calculations
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'tech'
  ))
  WITH CHECK (NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'tech'
  ));
CREATE POLICY calculations_delete_without_tech ON public.calculations
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'tech'
  ));
CREATE POLICY regina_insert_without_tech ON public.regina_interactions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'tech'
  ));
CREATE POLICY regina_update_without_tech ON public.regina_interactions
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'tech'
  ))
  WITH CHECK (NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'tech'
  ));

-- Private audit trail and initial password fingerprint (cleared at acceptance).
CREATE TABLE public.staff_invitations (
  user_id uuid PRIMARY KEY,
  invited_by uuid NOT NULL,
  invited_role text NOT NULL CHECK (invited_role IN ('admin', 'tech', 'client')),
  initial_password_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz
);

ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_invitations FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.staff_invitation_preflight(_actor uuid, _email text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM public.user_roles r
      JOIN public.profiles p ON p.user_id = r.user_id
      JOIN auth.users u ON u.id = r.user_id
      WHERE r.user_id = _actor
        AND r.role::text = 'admin'
        AND p.is_active AND NOT p.must_change_password
        AND u.email_confirmed_at IS NOT NULL
    ) THEN 'forbidden'
    WHEN EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = lower(_email)) THEN 'exists'
    ELSE 'ready'
  END
$$;

CREATE OR REPLACE FUNCTION public.register_staff_invitation(
  _actor uuid, _recipient uuid, _email text, _full_name text, _role text, _nonce text
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _initial_password_hash text;
BEGIN
  -- Recheck the actor immediately before granting any durable capability.
  IF _actor IS NULL OR _recipient IS NULL OR _actor = _recipient
    OR _role NOT IN ('admin', 'tech', 'client')
    OR length(_nonce) < 32
    OR public.staff_invitation_preflight(_actor, _email) = 'forbidden'
  THEN
    RAISE EXCEPTION 'Staff invitation refused' USING ERRCODE = '42501';
  END IF;

  -- The marker is in app metadata, writable only by Auth administration.
  -- Bind the activation to this new Auth user, never an existing account.
  SELECT u.encrypted_password INTO _initial_password_hash
  FROM auth.users u
  WHERE u.id = _recipient AND lower(u.email) = lower(_email)
    AND u.raw_app_meta_data->>'qu4_staff_invitation_nonce' = _nonce;

  IF COALESCE(_initial_password_hash, '') = ''
    OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _recipient) THEN
    RAISE EXCEPTION 'Account activation refused' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.staff_invitations (user_id, invited_by, invited_role, initial_password_hash)
  VALUES (_recipient, _actor, _role, _initial_password_hash);

  UPDATE public.profiles
  SET full_name = _full_name, must_change_password = true
  WHERE user_id = _recipient;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff invitation profile not found';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.is_pending_staff_invitation(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff_invitations
    WHERE user_id = _user_id AND accepted_at IS NULL
  )
$$;

REVOKE ALL ON FUNCTION public.staff_invitation_preflight(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.register_staff_invitation(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_pending_staff_invitation(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_invitation_preflight(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.register_staff_invitation(uuid, uuid, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.is_pending_staff_invitation(uuid) TO service_role;

-- The existing reset/first-login screens call this after setting a password.
-- Provisioned accounts receive no role until Auth has replaced the initial
-- password. Never return or log the stored hash, and clear it upon activation.
CREATE OR REPLACE FUNCTION public.clear_must_change_password()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _invitation public.staff_invitations%ROWTYPE;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO _invitation
  FROM public.staff_invitations
  WHERE user_id = _user_id AND accepted_at IS NULL
  FOR UPDATE;

  IF FOUND THEN
    IF NOT EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id = _user_id
        AND u.email_confirmed_at IS NOT NULL
        AND COALESCE(u.encrypted_password, '') <> ''
        AND _invitation.initial_password_hash IS NOT NULL
        AND u.encrypted_password <> _invitation.initial_password_hash
    ) OR NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.user_id = _user_id AND p.is_active
    ) THEN
      RAISE EXCEPTION 'Set a password before activating the staff account' USING ERRCODE = '42501';
    END IF;

    IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id) THEN
      RAISE EXCEPTION 'Account already has a role' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.user_roles (user_id, role)
    VALUES (_user_id, _invitation.invited_role::public.app_role);

    UPDATE public.staff_invitations SET accepted_at = now(), initial_password_hash = NULL WHERE user_id = _user_id;
  END IF;

  PERFORM set_config('qu4ttuor.password_change_user_id', _user_id::text, true);
  UPDATE public.profiles SET must_change_password = false WHERE user_id = _user_id;
END
$$;

-- A signed-in browser can change only legacy manual plans. Provider-linked
-- subscriptions, where state comes from the webhook, are never overwritten
-- through a user session. The webhook continues to use its trusted role.
CREATE POLICY subscriptions_manual_insert_only ON public.subscriptions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    plan_code IS NULL AND stripe_subscription_id IS NULL AND stripe_customer_id IS NULL
    AND stripe_price_id IS NULL AND stripe_product_id IS NULL
  );
CREATE POLICY subscriptions_manual_update_only ON public.subscriptions
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    plan_code IS NULL AND stripe_subscription_id IS NULL AND stripe_customer_id IS NULL
    AND stripe_price_id IS NULL AND stripe_product_id IS NULL
  )
  WITH CHECK (
    plan_code IS NULL AND stripe_subscription_id IS NULL AND stripe_customer_id IS NULL
    AND stripe_price_id IS NULL AND stripe_product_id IS NULL
  );
CREATE POLICY subscriptions_manual_delete_only ON public.subscriptions
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    plan_code IS NULL AND stripe_subscription_id IS NULL AND stripe_customer_id IS NULL
    AND stripe_price_id IS NULL AND stripe_product_id IS NULL
  );

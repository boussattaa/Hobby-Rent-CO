-- Lock down Row-Level Security for HobbyRent public tables.
-- Idempotent: safe to re-run. Drops every existing public policy (including
-- dashboard-created ones) and installs least-privilege replacements.

-- ---------------------------------------------------------------------------
-- Private helpers (not exposed through the Data API)
-- ---------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO postgres, service_role, authenticated;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT p.is_admin
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, service_role, postgres;

CREATE OR REPLACE FUNCTION private.is_privileged_db_role()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT
    current_user IN ('postgres', 'supabase_admin', 'service_role', 'supabase_auth_admin')
    OR COALESCE(auth.role(), '') = 'service_role';
$$;

REVOKE ALL ON FUNCTION private.is_privileged_db_role() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_privileged_db_role() TO postgres, service_role;

-- Prevent privilege escalation and tampering with system-managed profile fields.
CREATE OR REPLACE FUNCTION private.protect_profile_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_is_admin boolean := COALESCE(private.is_admin(), false);
BEGIN
  IF private.is_privileged_db_role() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.is_admin := false;
    NEW.stripe_account_id := NULL;
    NEW.stripe_details_submitted := COALESCE(NEW.stripe_details_submitted, false);
    IF NEW.stripe_details_submitted IS TRUE THEN
      NEW.stripe_details_submitted := false;
    END IF;
    NEW.is_verified := false;
    NEW.id_verified := false;
    IF NEW.id_verified_status IS NULL OR NEW.id_verified_status NOT IN ('unverified', 'pending') THEN
      NEW.id_verified_status := 'unverified';
    END IF;
    RETURN NEW;
  END IF;

  -- Users (including admins) cannot grant admin or rewrite Stripe identity.
  NEW.is_admin := OLD.is_admin;
  NEW.stripe_account_id := OLD.stripe_account_id;
  NEW.stripe_details_submitted := OLD.stripe_details_submitted;
  NEW.email := OLD.email;
  NEW.id := OLD.id;

  IF NOT actor_is_admin THEN
    NEW.is_verified := OLD.is_verified;
    NEW.id_verified := OLD.id_verified;

    -- Owners may submit verification for review, but cannot self-approve.
    IF NEW.id_verified_status IS DISTINCT FROM OLD.id_verified_status THEN
      IF NEW.id_verified_status IS DISTINCT FROM 'pending' THEN
        NEW.id_verified_status := OLD.id_verified_status;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.protect_profile_columns() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.protect_profile_columns() TO postgres, service_role;

DROP TRIGGER IF EXISTS protect_profile_columns ON public.profiles;
CREATE TRIGGER protect_profile_columns
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.protect_profile_columns();

-- ---------------------------------------------------------------------------
-- Drop every existing public policy so dashboard leftovers cannot linger
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Enable RLS on every public table
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rentals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phone_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_private_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Grants: remove anonymous access to private tables; keep least privilege
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.phone_otps FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.phone_otps TO service_role, postgres;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.profiles TO authenticated;
-- Table-level UPDATE would override column revokes, so grant only safe columns.
-- Admins still update verification flags; the trigger blocks non-admins.
REVOKE UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT UPDATE (
  first_name,
  last_name,
  phone,
  notification_email,
  notification_sms,
  bio,
  social_links,
  updated_at,
  id_photo_url,
  id_verified_status,
  is_verified,
  id_verified
) ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role, postgres;

REVOKE ALL ON TABLE public.messages FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.messages TO authenticated;
GRANT ALL ON TABLE public.messages TO service_role, postgres;

REVOKE ALL ON TABLE public.notifications FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.notifications TO service_role, postgres;

REVOKE ALL ON TABLE public.rentals FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.rentals TO authenticated;
GRANT ALL ON TABLE public.rentals TO service_role, postgres;

REVOKE ALL ON TABLE public.leads FROM PUBLIC, anon, authenticated;
GRANT INSERT ON TABLE public.leads TO anon, authenticated;
GRANT SELECT ON TABLE public.leads TO authenticated;
GRANT ALL ON TABLE public.leads TO service_role, postgres;

REVOKE ALL ON TABLE public.item_private_details FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.item_private_details TO authenticated;
GRANT ALL ON TABLE public.item_private_details TO service_role, postgres;

REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.bookings FROM PUBLIC, anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.items FROM PUBLIC, anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.item_availability FROM PUBLIC, anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.reviews FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

CREATE POLICY profiles_select_own_or_admin
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

CREATE POLICY profiles_insert_own
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    id = (SELECT auth.uid())
    AND COALESCE(is_admin, false) = false
  );

CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY profiles_update_admin
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

-- ---------------------------------------------------------------------------
-- messages: participants only
-- ---------------------------------------------------------------------------

CREATE POLICY messages_select_participants
  ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    sender_id = (SELECT auth.uid())
    OR receiver_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

CREATE POLICY messages_insert_sender
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (sender_id = (SELECT auth.uid()));

CREATE POLICY messages_update_receiver
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (receiver_id = (SELECT auth.uid()))
  WITH CHECK (receiver_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- notifications: owning user only
-- ---------------------------------------------------------------------------

CREATE POLICY notifications_select_own
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

CREATE POLICY notifications_update_own
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- rentals: renter, listing owner, admin
-- ---------------------------------------------------------------------------

CREATE POLICY rentals_select_participants_or_admin
  ON public.rentals
  FOR SELECT
  TO authenticated
  USING (
    renter_id = (SELECT auth.uid())
    OR owner_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

CREATE POLICY rentals_insert_renter
  ON public.rentals
  FOR INSERT
  TO authenticated
  WITH CHECK (renter_id = (SELECT auth.uid()));

CREATE POLICY rentals_update_participants_or_admin
  ON public.rentals
  FOR UPDATE
  TO authenticated
  USING (
    renter_id = (SELECT auth.uid())
    OR owner_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  )
  WITH CHECK (
    renter_id = (SELECT auth.uid())
    OR owner_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

-- ---------------------------------------------------------------------------
-- phone_otps: no anon/authenticated policies (service_role only)
-- ---------------------------------------------------------------------------

-- Intentionally no policies for anon/authenticated. RLS denies by default.

-- ---------------------------------------------------------------------------
-- leads
-- ---------------------------------------------------------------------------

CREATE POLICY leads_insert_anyone
  ON public.leads
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY leads_select_admin
  ON public.leads
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_admin()));

-- ---------------------------------------------------------------------------
-- items / availability / private details / reviews / bookings
-- ---------------------------------------------------------------------------

CREATE POLICY items_select_public
  ON public.items
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY items_insert_own
  ON public.items
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = (SELECT auth.uid()));

CREATE POLICY items_update_own
  ON public.items
  FOR UPDATE
  TO authenticated
  USING (owner_id = (SELECT auth.uid()) OR (SELECT private.is_admin()))
  WITH CHECK (owner_id = (SELECT auth.uid()) OR (SELECT private.is_admin()));

CREATE POLICY items_delete_own
  ON public.items
  FOR DELETE
  TO authenticated
  USING (owner_id = (SELECT auth.uid()) OR (SELECT private.is_admin()));

CREATE POLICY item_availability_select_public
  ON public.item_availability
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY item_availability_manage_owner
  ON public.item_availability
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.items
      WHERE items.id = item_availability.item_id
        AND items.owner_id = (SELECT auth.uid())
    )
    OR (SELECT private.is_admin())
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.items
      WHERE items.id = item_availability.item_id
        AND items.owner_id = (SELECT auth.uid())
    )
    OR (SELECT private.is_admin())
  );

CREATE POLICY item_private_details_select_owner_or_renter
  ON public.item_private_details
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.items
      WHERE items.id = item_private_details.item_id
        AND items.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.rentals
      WHERE rentals.item_id = item_private_details.item_id
        AND rentals.renter_id = (SELECT auth.uid())
        AND rentals.status = ANY (ARRAY['approved'::text, 'active'::text])
    )
    OR (SELECT private.is_admin())
  );

CREATE POLICY item_private_details_insert_owner
  ON public.item_private_details
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.items
      WHERE items.id = item_private_details.item_id
        AND items.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY item_private_details_update_owner
  ON public.item_private_details
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.items
      WHERE items.id = item_private_details.item_id
        AND items.owner_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.items
      WHERE items.id = item_private_details.item_id
        AND items.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY reviews_select_public
  ON public.reviews
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY reviews_insert_renter
  ON public.reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reviewer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.rentals
      WHERE rentals.id = reviews.rental_id
        AND rentals.renter_id = (SELECT auth.uid())
        AND rentals.status = 'completed'
    )
  );

CREATE POLICY bookings_select_participants
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR owner_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

CREATE POLICY bookings_insert_renter
  ON public.bookings
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY bookings_update_owner_or_admin
  ON public.bookings
  FOR UPDATE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  )
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

-- ---------------------------------------------------------------------------
-- Restricted views for public / counterpart display data
-- security_invoker = false so these can project safe columns without opening
-- the underlying tables. Access is limited by GRANT + view definition.
-- ---------------------------------------------------------------------------

DROP VIEW IF EXISTS public.public_profiles;
CREATE VIEW public.public_profiles
WITH (security_invoker = false, security_barrier = true)
AS
SELECT
  id,
  first_name,
  last_name,
  is_verified,
  bio,
  social_links,
  created_at,
  id_verified_status
FROM public.profiles;

REVOKE ALL ON TABLE public.public_profiles FROM PUBLIC;
GRANT SELECT ON TABLE public.public_profiles TO anon, authenticated, service_role;

DROP VIEW IF EXISTS public.related_profiles;
CREATE VIEW public.related_profiles
WITH (security_invoker = false, security_barrier = true)
AS
SELECT
  p.id,
  p.first_name,
  p.last_name,
  p.email,
  p.is_verified
FROM public.profiles AS p
WHERE
  p.id = (SELECT auth.uid())
  OR (SELECT private.is_admin())
  OR EXISTS (
    SELECT 1
    FROM public.messages AS m
    WHERE
      (m.sender_id = (SELECT auth.uid()) AND m.receiver_id = p.id)
      OR (m.receiver_id = (SELECT auth.uid()) AND m.sender_id = p.id)
  )
  OR EXISTS (
    SELECT 1
    FROM public.rentals AS r
    WHERE
      (r.renter_id = (SELECT auth.uid()) AND r.owner_id = p.id)
      OR (r.owner_id = (SELECT auth.uid()) AND r.renter_id = p.id)
  );

REVOKE ALL ON TABLE public.related_profiles FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.related_profiles TO authenticated, service_role;

DROP VIEW IF EXISTS public.item_booked_dates;
CREATE VIEW public.item_booked_dates
WITH (security_invoker = false, security_barrier = true)
AS
SELECT
  item_id,
  start_date,
  end_date
FROM public.rentals
WHERE status = ANY (ARRAY['approved'::text, 'active'::text, 'completed'::text])
  AND item_id IS NOT NULL;

REVOKE ALL ON TABLE public.item_booked_dates FROM PUBLIC;
GRANT SELECT ON TABLE public.item_booked_dates TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Supporting indexes for policy predicates
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_rentals_renter_id ON public.rentals (renter_id);
CREATE INDEX IF NOT EXISTS idx_rentals_owner_id ON public.rentals (owner_id);
CREATE INDEX IF NOT EXISTS idx_rentals_item_id ON public.rentals (item_id);
CREATE INDEX IF NOT EXISTS idx_profiles_is_admin ON public.profiles (is_admin);

-- Harden trigger helpers so they are not a public RPC surface.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_new_booking() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_booking_status_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_new_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_new_rental() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_rental_status_change() FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.notify_on_new_booking() SET search_path = public;
ALTER FUNCTION public.notify_on_booking_status_change() SET search_path = public;
ALTER FUNCTION public.notify_on_new_message() SET search_path = public;
ALTER FUNCTION public.notify_on_new_rental() SET search_path = public;
ALTER FUNCTION public.notify_on_rental_status_change() SET search_path = public;

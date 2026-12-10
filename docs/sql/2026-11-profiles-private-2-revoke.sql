-- Profiles privacy, PART 2 of 2: hide the private columns from other users.
--
-- Apply ONLY after the app code that uses get_my_profile() / admin_* is live
-- on the website AND in the TestFlight build testers have installed: older
-- builds read profiles with select("*"), which fails once this is applied.
--
-- After this, signed-in users can read only the columns granted below, on any
-- row (the row filter is still the "Users can view all profiles" policy).
-- Private, not granted: email, birth_date, birth_place, marketing_consent,
-- email_notify_chat, email_notify_group_activity, push_enabled,
-- push_notify_chat, push_notify_social. Edge functions use the service role
-- and SECURITY DEFINER functions run as the owner, so neither is affected.
--
-- RULE FOR FUTURE MIGRATIONS: a new profiles column is NOT readable by the app
-- until it is added here with GRANT SELECT (<column>) ON public.profiles TO
-- authenticated. Never re-grant SELECT on the whole table.

REVOKE SELECT ON public.profiles FROM anon, authenticated;

GRANT SELECT (
  id,
  user_id,
  name,
  last_name,
  avatar_url,
  location,
  bio,
  search_visibility,
  has_insurance,
  insurance_provider,
  freediving_since,
  instructor_brevetto_label,
  preferred_language,
  preferred_language_chosen,
  created_at,
  updated_at
) ON public.profiles TO authenticated;

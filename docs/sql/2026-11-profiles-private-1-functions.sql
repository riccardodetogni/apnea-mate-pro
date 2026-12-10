-- Profiles privacy, PART 1 of 2: add the functions. Nothing is revoked yet,
-- so this is safe to apply while older app builds are still installed.
--
-- Why: profiles' only SELECT policy is USING (true), so every signed-in user
-- can read every column of every profile, including email, birth date and
-- birth place. PART 2 hides those columns with column-level privileges.
-- Column privileges are not row-aware, so a user then reads their OWN private
-- columns through get_my_profile(), and admins read emails through the
-- admin_* functions below (each checks has_role(..., 'admin')).

-- The signed-in user's own full profile row.
CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.profiles
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.profiles WHERE user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

-- Admin only: email addresses for a set of users (feedback list).
CREATE OR REPLACE FUNCTION public.admin_profile_emails(p_user_ids uuid[])
RETURNS TABLE (user_id uuid, email text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT p.user_id, p.email::text
      FROM public.profiles p
     WHERE p.user_id = ANY (p_user_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_profile_emails(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_profile_emails(uuid[]) TO authenticated;

-- Admin only: the paginated user list, searching name, last name and email.
-- Returns {"total": <int>, "rows": [<full profile row>, ...]}, newest first.
CREATE OR REPLACE FUNCTION public.admin_search_profiles(
  p_search text,
  p_offset integer,
  p_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q     text := nullif(btrim(coalesce(p_search, '')), '');
  v_like  text := '%' || coalesce(nullif(btrim(coalesce(p_search, '')), ''), '') || '%';
  v_total bigint;
  v_rows  jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_total
    FROM public.profiles p
   WHERE v_q IS NULL
      OR p.name ILIKE v_like
      OR p.last_name ILIKE v_like
      OR p.email ILIKE v_like;

  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM (
      SELECT p.*
        FROM public.profiles p
       WHERE v_q IS NULL
          OR p.name ILIKE v_like
          OR p.last_name ILIKE v_like
          OR p.email ILIKE v_like
       ORDER BY p.created_at DESC
      OFFSET greatest(coalesce(p_offset, 0), 0)
       LIMIT least(greatest(coalesce(p_limit, 20), 1), 100)
    ) x;

  RETURN jsonb_build_object('total', v_total, 'rows', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_search_profiles(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_profiles(text, integer, integer) TO authenticated;

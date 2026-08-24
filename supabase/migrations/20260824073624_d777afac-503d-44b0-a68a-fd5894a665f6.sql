
CREATE INDEX IF NOT EXISTS idx_sessions_status_date_time ON public.sessions (status, date_time);
CREATE INDEX IF NOT EXISTS idx_group_members_group_status ON public.group_members (group_id, status);
CREATE INDEX IF NOT EXISTS idx_group_members_user ON public.group_members (user_id);
CREATE INDEX IF NOT EXISTS idx_session_participants_session_status ON public.session_participants (session_id, status);
CREATE INDEX IF NOT EXISTS idx_session_participants_user ON public.session_participants (user_id);
CREATE INDEX IF NOT EXISTS idx_event_participants_event_status ON public.event_participants (event_id, status);
CREATE INDEX IF NOT EXISTS idx_course_participants_course_status ON public.course_participants (course_id, status);
CREATE INDEX IF NOT EXISTS idx_events_status_end_date ON public.events (status, end_date);
CREATE INDEX IF NOT EXISTS idx_courses_status_end_date ON public.courses (status, end_date);
CREATE INDEX IF NOT EXISTS idx_group_tags_group ON public.group_tags (group_id);

CREATE OR REPLACE FUNCTION public.group_member_counts(_ids uuid[])
RETURNS TABLE(group_id uuid, member_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT gm.group_id, count(*)::int
  FROM public.group_members gm
  WHERE gm.group_id = ANY(_ids) AND gm.status = 'approved'
  GROUP BY gm.group_id
$$;

CREATE OR REPLACE FUNCTION public.session_participant_counts(_ids uuid[])
RETURNS TABLE(session_id uuid, confirmed_count integer, reserved_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT sp.session_id,
         count(*) FILTER (WHERE sp.status = 'confirmed')::int,
         count(*) FILTER (WHERE sp.status IN ('pending','confirmed'))::int
  FROM public.session_participants sp
  WHERE sp.session_id = ANY(_ids) AND sp.status IN ('pending','confirmed')
  GROUP BY sp.session_id
$$;

CREATE OR REPLACE FUNCTION public.event_participant_counts(_ids uuid[])
RETURNS TABLE(event_id uuid, confirmed_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ep.event_id, count(*)::int
  FROM public.event_participants ep
  WHERE ep.event_id = ANY(_ids) AND ep.status = 'confirmed'
  GROUP BY ep.event_id
$$;

CREATE OR REPLACE FUNCTION public.course_participant_counts(_ids uuid[])
RETURNS TABLE(course_id uuid, confirmed_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT cp.course_id, count(*)::int
  FROM public.course_participants cp
  WHERE cp.course_id = ANY(_ids) AND cp.status = 'confirmed'
  GROUP BY cp.course_id
$$;

REVOKE ALL ON FUNCTION public.group_member_counts(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.session_participant_counts(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.event_participant_counts(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.course_participant_counts(uuid[]) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.group_member_counts(uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.session_participant_counts(uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_participant_counts(uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.course_participant_counts(uuid[]) TO anon, authenticated, service_role;

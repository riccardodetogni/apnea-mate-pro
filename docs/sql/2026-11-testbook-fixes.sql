-- Testbook 1.1 (8), 2026-11-05 — DB fixes for staging.
-- Apply through Lovable (it records the migration). Idempotent.

-- ---------------------------------------------------------------------------
-- 1. Push queue: drop the backlog before the dispatcher works again.
--    The cron lost its credential (vault secret email_queue_service_role_key is
--    gone), so nothing has been delivered since 2026-10-12 and ~360 messages
--    are queued. Delivering them now would push month-old notifications.
-- ---------------------------------------------------------------------------
DELETE FROM pgmq.q_push_notifications WHERE enqueued_at < now() - interval '1 hour';

-- The queue helpers were executable by anon/authenticated: anyone holding the
-- public key could read (and so burn the retry budget of) or delete pushes.
REVOKE EXECUTE ON FUNCTION public.read_push_batch(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_push(bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.archive_push_to_dlq(bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_push_batch(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_push(bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.archive_push_to_dlq(bigint, jsonb) TO service_role;

-- ---------------------------------------------------------------------------
-- 2. SESS-08: participants keep seeing an event/course after its group is
--    deleted. delete_group_internal cancels them and sets group_id = NULL, so
--    for members-only ones the "Cancelled" notification led to an error page.
--    Same rule sessions got in 0007 (is_session_participant).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_event_participant(_user_id uuid, _event_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.event_participants ep
    WHERE ep.event_id = _event_id AND ep.user_id = _user_id
      AND ep.status IN ('confirmed', 'pending')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_course_participant(_user_id uuid, _course_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.course_participants cp
    WHERE cp.course_id = _course_id AND cp.user_id = _user_id
      AND cp.status IN ('confirmed', 'pending')
  );
$$;

DROP POLICY IF EXISTS "Anyone can view public events" ON public.events;
CREATE POLICY "Anyone can view public events" ON public.events FOR SELECT USING (
  (is_public = true)
  OR (creator_id = auth.uid())
  OR ((group_id IS NOT NULL) AND public.is_group_member(auth.uid(), group_id))
  OR public.is_event_participant(auth.uid(), id)
);

DROP POLICY IF EXISTS "Anyone can view public courses" ON public.courses;
CREATE POLICY "Anyone can view public courses" ON public.courses FOR SELECT USING (
  (is_public = true)
  OR (creator_id = auth.uid())
  OR ((group_id IS NOT NULL) AND public.is_group_member(auth.uid(), group_id))
  OR public.is_course_participant(auth.uid(), id)
);

-- ---------------------------------------------------------------------------
-- 3. SESS-11: admins were never told about a verification request. The client
--    looked admins up in user_roles, which RLS hides from non-admins, so the
--    list was always empty. Notify from the database instead, in each admin's
--    language (push follows through trg_notifications_push).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notify_admins_group_verification_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.verification_requested
     AND NOT COALESCE(OLD.verification_requested, false)
     AND NOT COALESCE(NEW.verified, false) THEN
    INSERT INTO public.notifications (user_id, type, title, message, metadata)
    SELECT DISTINCT ur.user_id,
           'group_verification_request',
           CASE WHEN p.preferred_language = 'en' THEN 'Verification request' ELSE 'Richiesta di verifica' END,
           NEW.name,
           jsonb_build_object('group_id', NEW.id, 'group_name', NEW.name)
    FROM public.user_roles ur
    LEFT JOIN public.profiles p ON p.user_id = ur.user_id
    WHERE ur.role = 'admin';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_groups_verification_request ON public.groups;
CREATE TRIGGER trg_groups_verification_request
AFTER UPDATE OF verification_requested ON public.groups
FOR EACH ROW EXECUTE FUNCTION public.notify_admins_group_verification_request();

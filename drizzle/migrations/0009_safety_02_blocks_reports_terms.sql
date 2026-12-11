-- UGC safety (App Store guideline 1.2), part 2 of 2:
-- block users, report content, accept the community terms.
-- Needs part 1 (notification_type 'content_report') applied first.

-- ===== Blocks ==============================================================
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT user_blocks_not_self CHECK (blocker_id <> blocked_id)
);
GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;
GRANT ALL ON public.user_blocks TO service_role;
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON public.user_blocks (blocked_id);

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

-- A user sees and manages only the blocks they made. Who blocked you stays private.
CREATE POLICY "Users see their own blocks" ON public.user_blocks
  FOR SELECT TO authenticated USING (blocker_id = auth.uid());
CREATE POLICY "Users block for themselves" ON public.user_blocks
  FOR INSERT TO authenticated WITH CHECK (blocker_id = auth.uid());
CREATE POLICY "Users unblock for themselves" ON public.user_blocks
  FOR DELETE TO authenticated USING (blocker_id = auth.uid());

-- True when either user has blocked the other. Definer, so it can see both directions.
CREATE OR REPLACE FUNCTION public.is_blocked_between(_a uuid, _b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE (blocker_id = _a AND blocked_id = _b) OR (blocker_id = _b AND blocked_id = _a)
  );
$$;

-- No direct messages between two users when either has blocked the other.
-- Group, session and event chats stay writable; the blocker's app hides the
-- blocked user's messages there, and push/email skip the blocker (below).
CREATE OR REPLACE FUNCTION public.prevent_blocked_dm()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.conversations c
    JOIN public.conversation_participants cp
      ON cp.conversation_id = c.id AND cp.user_id <> NEW.sender_id
    WHERE c.id = NEW.conversation_id
      AND c.type = 'dm'
      AND public.is_blocked_between(NEW.sender_id, cp.user_id)
  ) THEN
    RAISE EXCEPTION 'user_blocked' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_prevent_blocked_dm ON public.messages;
CREATE TRIGGER trg_messages_prevent_blocked_dm
  BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.prevent_blocked_dm();

-- Push for chat messages: skip participants who blocked the sender.
CREATE OR REPLACE FUNCTION public.enqueue_push_for_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
begin
  begin
    perform pgmq.send('push_notifications', jsonb_build_object(
      'kind',            'chat',
      'user_id',         cp.user_id,
      'conversation_id', new.conversation_id,
      'title',           coalesce(nullif(trim(coalesce(p.name,'')), ''), 'Apnea Mate'),
      'body',            left(coalesce(new.content, ''), 140),
      'route',           '/messages/' || new.conversation_id
    ))
    from public.conversation_participants cp
    left join public.profiles p on p.user_id = new.sender_id
    where cp.conversation_id = new.conversation_id
      and cp.user_id <> new.sender_id
      and not exists (
        select 1 from public.user_blocks b
        where b.blocker_id = cp.user_id and b.blocked_id = new.sender_id
      );
  exception when others then
    raise warning 'push enqueue failed for message %: %', new.id, sqlerrm;
  end;
  return new;
end $function$;

-- Chat email digests: same rule.
CREATE OR REPLACE FUNCTION public.enqueue_chat_email_notifications()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.pending_chat_email_notifications
    (conversation_id, user_id, first_unread_message_id, first_unread_at, scheduled_for)
  SELECT
    NEW.conversation_id,
    cp.user_id,
    NEW.id,
    NEW.created_at,
    NEW.created_at + interval '12 minutes'
  FROM public.conversation_participants cp
  WHERE cp.conversation_id = NEW.conversation_id
    AND cp.user_id <> NEW.sender_id
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE b.blocker_id = cp.user_id AND b.blocked_id = NEW.sender_id
    )
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;

-- ===== Reports =============================================================
CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  target_type text NOT NULL
    CHECK (target_type IN ('user','message','session','spot','group','event','course')),
  target_id uuid NOT NULL,
  reported_user_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  reason text NOT NULL
    CHECK (reason IN ('spam','harassment','hate','sexual','violence','dangerous','other')),
  details text CHECK (details IS NULL OR char_length(details) <= 1000),
  snapshot text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.content_reports TO authenticated;
GRANT ALL ON public.content_reports TO service_role;
CREATE INDEX IF NOT EXISTS content_reports_status_idx ON public.content_reports (status, created_at DESC);
-- One open report per reporter and target; reporting again while open is a no-op for the UI.
CREATE UNIQUE INDEX IF NOT EXISTS content_reports_one_open
  ON public.content_reports (reporter_id, target_type, target_id) WHERE status = 'open';

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users file reports as themselves" ON public.content_reports
  FOR INSERT TO authenticated WITH CHECK (reporter_id = auth.uid());
CREATE POLICY "Reporters see their reports, admins see all" ON public.content_reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins handle reports" ON public.content_reports
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins delete reports" ON public.content_reports
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));

-- The server, not the client, decides status, owner and snapshot: a reporter
-- cannot pre-resolve a report or blame the wrong user, and the admin still sees
-- what was reported after the author edits or deletes it.
CREATE OR REPLACE FUNCTION public.content_reports_before_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _owner uuid;
  _snap text;
BEGIN
  NEW.status := 'open';
  NEW.admin_notes := NULL;
  NEW.resolved_at := NULL;
  NEW.resolved_by := NULL;
  NEW.created_at := now();

  CASE NEW.target_type
    WHEN 'user' THEN
      SELECT p.user_id, concat_ws(' ', p.name, p.last_name) INTO _owner, _snap
      FROM public.profiles p WHERE p.user_id = NEW.target_id;
    WHEN 'message' THEN
      -- Only a participant of the conversation can report (and so read back) a message.
      SELECT m.sender_id, left(m.content, 1000) INTO _owner, _snap
      FROM public.messages m
      WHERE m.id = NEW.target_id
        AND EXISTS (SELECT 1 FROM public.conversation_participants cp
                    WHERE cp.conversation_id = m.conversation_id AND cp.user_id = NEW.reporter_id);
    WHEN 'session' THEN
      SELECT s.creator_id, s.title INTO _owner, _snap FROM public.sessions s WHERE s.id = NEW.target_id;
    WHEN 'spot' THEN
      SELECT s.created_by, s.name INTO _owner, _snap FROM public.spots s WHERE s.id = NEW.target_id;
    WHEN 'group' THEN
      SELECT g.created_by, g.name INTO _owner, _snap FROM public.groups g WHERE g.id = NEW.target_id;
    WHEN 'event' THEN
      SELECT e.creator_id, e.title INTO _owner, _snap FROM public.events e WHERE e.id = NEW.target_id;
    WHEN 'course' THEN
      SELECT c.creator_id, c.title INTO _owner, _snap FROM public.courses c WHERE c.id = NEW.target_id;
  END CASE;

  IF _owner IS NULL AND _snap IS NULL THEN
    RAISE EXCEPTION 'report_target_not_found' USING ERRCODE = 'P0001';
  END IF;
  IF _owner = NEW.reporter_id THEN
    RAISE EXCEPTION 'report_own_content' USING ERRCODE = 'P0001';
  END IF;

  NEW.reported_user_id := _owner;
  NEW.snapshot := _snap;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_content_reports_before_insert ON public.content_reports;
CREATE TRIGGER trg_content_reports_before_insert
  BEFORE INSERT ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION public.content_reports_before_insert();

-- Every admin gets an in-app notification (and, through the existing
-- notifications trigger, a push) for each new report.
CREATE OR REPLACE FUNCTION public.notify_admins_content_report()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  SELECT DISTINCT ur.user_id,
         'content_report'::public.notification_type,
         CASE WHEN p.preferred_language = 'en' THEN 'New report' ELSE 'Nuova segnalazione' END,
         left(coalesce(NEW.snapshot, ''), 140),
         jsonb_build_object('report_id', NEW.id, 'target_type', NEW.target_type,
                            'target_id', NEW.target_id, 'reason', NEW.reason)
  FROM public.user_roles ur
  LEFT JOIN public.profiles p ON p.user_id = ur.user_id
  WHERE ur.role = 'admin';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_content_reports_notify_admins ON public.content_reports;
CREATE TRIGGER trg_content_reports_notify_admins
  AFTER INSERT ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION public.notify_admins_content_report();

-- Push deep link for the new type (twin of src/lib/notificationRoute.ts).
CREATE OR REPLACE FUNCTION public.notification_route(p_type text, p_meta jsonb)
RETURNS text LANGUAGE sql IMMUTABLE AS $function$
  select case
    when p_type in ('signature_request','signature_reminder','dive_log_signed',
                    'dive_log_created','register_closed')
      then case when p_meta ? 'dive_log_id'
                then '/logbook/' || (p_meta->>'dive_log_id')
                else '/logbook' end
    when p_type = 'group_verification_request' then '/admin'
    when p_type = 'content_report' then '/admin?tab=reports'
    when p_type = 'training_shared' then
      case when p_meta ? 'share_id' then '/training?share=' || (p_meta->>'share_id') else '/training' end
    when p_type = 'group_activity_published' then
      case
        when p_meta ? 'session_id' then '/sessions/' || (p_meta->>'session_id')
        when p_meta ? 'event_id'   then '/events/'   || (p_meta->>'event_id')
        when p_meta ? 'course_id'  then '/courses/'  || (p_meta->>'course_id')
        when p_meta ? 'group_id'   then '/groups/'   || (p_meta->>'group_id')
        else '/community'
      end
    when p_type like 'session_%' and p_meta ? 'session_id' then '/sessions/' || (p_meta->>'session_id')
    when p_type like 'group_%'   and p_meta ? 'group_id'   then '/groups/'   || (p_meta->>'group_id')
    when p_type like 'course_%'  and p_meta ? 'course_id'  then '/courses/'  || (p_meta->>'course_id')
    when p_type like 'event_%'   and p_meta ? 'event_id'   then '/events/'   || (p_meta->>'event_id')
    when p_type = 'new_follower' and p_meta ? 'user_id'    then '/users/'    || (p_meta->>'user_id')
    else '/community'
  end
$function$;

-- ===== Terms acceptance ====================================================
-- Separate from profiles so profiles' column privileges stay untouched.
CREATE TABLE IF NOT EXISTS public.terms_acceptances (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.terms_acceptances TO authenticated;
GRANT ALL ON public.terms_acceptances TO service_role;
ALTER TABLE public.terms_acceptances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read their acceptance" ON public.terms_acceptances
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users accept for themselves" ON public.terms_acceptances
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users re-accept a new version" ON public.terms_acceptances
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

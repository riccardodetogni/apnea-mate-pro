-- =====================================================================
-- Apnea Mate — fixes from the E2E pass of 2026-10-25 (staging first).
--
-- Apply through Lovable as ONE migration. Every block is idempotent, so a
-- partial re-run is safe. The app code that depends on it is on staging
-- `main`; nothing in the app breaks if this is applied later, but the
-- fixes below only take effect once it is in.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Realtime: nothing updated live on staging. A probe with the anon key
--    on 2026-10-25 had Supabase reject EVERY postgres_changes subscription
--    ("Unable to subscribe to changes ... check Realtime is enabled"), even
--    for sessions, in the publication since January; prod accepts them
--    (except group_members, which was never added). The staging publication
--    is empty or gone: (re)create it and add every table the app uses.
-- ---------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
  FOREACH t IN ARRAY ARRAY[
    'messages', 'conversation_participants', 'notifications',
    'sessions', 'session_participants', 'events', 'event_participants',
    'courses', 'course_participants', 'group_members'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

-- Filtered UPDATE/DELETE events need the old row.
ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.conversation_participants REPLICA IDENTITY FULL;
ALTER TABLE public.session_participants REPLICA IDENTITY FULL;
ALTER TABLE public.event_participants REPLICA IDENTITY FULL;
ALTER TABLE public.course_participants REPLICA IDENTITY FULL;
ALTER TABLE public.group_members REPLICA IDENTITY FULL;


-- ---------------------------------------------------------------------
-- 2. Session / event / group chats: members were only added when they
--    opened the chat themselves, so a confirmed participant never saw
--    earlier messages in /messages, had no unread badge and got no email.
--    Now membership follows participation. New members start "read", so
--    nobody is emailed about messages from before they joined.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_conversation_member(_conversation_id uuid, _user_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
  SELECT _conversation_id, _user_id, now()
  WHERE _conversation_id IS NOT NULL AND _user_id IS NOT NULL
  ON CONFLICT (conversation_id, user_id) DO NOTHING;
$$;

CREATE OR REPLACE FUNCTION public.conversations_seed_members()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.session_id IS NOT NULL THEN
    PERFORM public.add_conversation_member(NEW.id, s.creator_id)
      FROM public.sessions s WHERE s.id = NEW.session_id;
    PERFORM public.add_conversation_member(NEW.id, sp.user_id)
      FROM public.session_participants sp
      WHERE sp.session_id = NEW.session_id AND sp.status = 'confirmed';
  ELSIF NEW.event_id IS NOT NULL THEN
    PERFORM public.add_conversation_member(NEW.id, e.creator_id)
      FROM public.events e WHERE e.id = NEW.event_id;
    PERFORM public.add_conversation_member(NEW.id, ep.user_id)
      FROM public.event_participants ep
      WHERE ep.event_id = NEW.event_id AND ep.status = 'confirmed';
  ELSIF NEW.group_id IS NOT NULL THEN
    PERFORM public.add_conversation_member(NEW.id, gm.user_id)
      FROM public.group_members gm
      WHERE gm.group_id = NEW.group_id AND gm.status = 'approved';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_conversations_seed_members ON public.conversations;
CREATE TRIGGER trg_conversations_seed_members
AFTER INSERT ON public.conversations
FOR EACH ROW EXECUTE FUNCTION public.conversations_seed_members();

CREATE OR REPLACE FUNCTION public.sync_chat_membership()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row jsonb := to_jsonb(COALESCE(NEW, OLD));
  _user uuid := (_row ->> 'user_id')::uuid;
  _conv uuid;
  _owner uuid;
  _active boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'session_participants' THEN
    SELECT c.id, s.creator_id INTO _conv, _owner
      FROM public.conversations c JOIN public.sessions s ON s.id = c.session_id
      WHERE c.session_id = (_row ->> 'session_id')::uuid LIMIT 1;
    _active := TG_OP <> 'DELETE' AND NEW.status = 'confirmed';
  ELSIF TG_TABLE_NAME = 'event_participants' THEN
    SELECT c.id, e.creator_id INTO _conv, _owner
      FROM public.conversations c JOIN public.events e ON e.id = c.event_id
      WHERE c.event_id = (_row ->> 'event_id')::uuid LIMIT 1;
    _active := TG_OP <> 'DELETE' AND NEW.status = 'confirmed';
  ELSE -- group_members
    SELECT c.id, g.created_by INTO _conv, _owner
      FROM public.conversations c JOIN public.groups g ON g.id = c.group_id
      WHERE c.group_id = (_row ->> 'group_id')::uuid LIMIT 1;
    _active := TG_OP <> 'DELETE' AND NEW.status = 'approved';
  END IF;

  IF _conv IS NULL OR _user IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF _active THEN
    PERFORM public.add_conversation_member(_conv, _user);
  ELSIF _user IS DISTINCT FROM _owner THEN
    DELETE FROM public.conversation_participants
      WHERE conversation_id = _conv AND user_id = _user;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_session_participants_chat ON public.session_participants;
CREATE TRIGGER trg_session_participants_chat
AFTER INSERT OR UPDATE OF status OR DELETE ON public.session_participants
FOR EACH ROW EXECUTE FUNCTION public.sync_chat_membership();

DROP TRIGGER IF EXISTS trg_event_participants_chat ON public.event_participants;
CREATE TRIGGER trg_event_participants_chat
AFTER INSERT OR UPDATE OF status OR DELETE ON public.event_participants
FOR EACH ROW EXECUTE FUNCTION public.sync_chat_membership();

DROP TRIGGER IF EXISTS trg_group_members_chat ON public.group_members;
CREATE TRIGGER trg_group_members_chat
AFTER INSERT OR UPDATE OF status OR DELETE ON public.group_members
FOR EACH ROW EXECUTE FUNCTION public.sync_chat_membership();

-- Backfill existing chats (marked read: no emails about old messages).
INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, s.creator_id, now()
FROM public.conversations c JOIN public.sessions s ON s.id = c.session_id
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, sp.user_id, now()
FROM public.conversations c
JOIN public.session_participants sp ON sp.session_id = c.session_id AND sp.status = 'confirmed'
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, e.creator_id, now()
FROM public.conversations c JOIN public.events e ON e.id = c.event_id
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, ep.user_id, now()
FROM public.conversations c
JOIN public.event_participants ep ON ep.event_id = c.event_id AND ep.status = 'confirmed'
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, gm.user_id, now()
FROM public.conversations c
JOIN public.group_members gm ON gm.group_id = c.group_id AND gm.status = 'approved'
ON CONFLICT (conversation_id, user_id) DO NOTHING;


-- ---------------------------------------------------------------------
-- 3. Instructor badge: user_roles was readable only by its owner (and
--    admins), so other users always saw an instructor as "Freediver".
--    Instructor and certified roles are public profile facts; admin stays
--    private.
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can view instructor and certified roles" ON public.user_roles;
CREATE POLICY "Anyone can view instructor and certified roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (role IN ('instructor'::public.app_role, 'certified'::public.app_role));


-- ---------------------------------------------------------------------
-- 4. Place of birth: the register and logbooks print "Luogo e data di
--    nascita" (L. 70/2026), but registered users were never asked for it.
-- ---------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS birth_place text;


-- ---------------------------------------------------------------------
-- 5. Some older profiles carry the sign-up email as their name, which the
--    directory showed to everyone. Blank it; the app asks for a name again.
-- ---------------------------------------------------------------------
UPDATE public.profiles SET name = '' WHERE name ~ '\S+@\S+\.\S+';
UPDATE public.profiles SET last_name = NULL WHERE last_name ~ '\S+@\S+\.\S+';


-- ---------------------------------------------------------------------
-- 6. Registers and logbooks.
--  a) Sign only after the register is closed. Closing copies end time and
--     max depth into the participants' logbooks, but only into UNSIGNED
--     ones: signing first locked libretti without end time and depth.
--  b) The register's date and spot follow a rescheduled session/event into
--     its unsigned logbooks (dive_date was only ever filled when empty, so
--     a moved session left participants with the old date).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sign_participants(_register_id uuid, _participant_ids uuid[] DEFAULT NULL::uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _brevetto text;
  _count integer := 0;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  IF NOT (public.is_dive_register_manager(_uid, _register_id) OR public.has_role(_uid, 'admin')) THEN
    RAISE EXCEPTION 'not_authorized';
  END IF;

  IF NOT public.register_has_started(_register_id) THEN
    RAISE EXCEPTION 'session_not_started';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.dive_registers WHERE id = _register_id AND status = 'chiuso') THEN
    RAISE EXCEPTION 'register_not_closed';
  END IF;

  SELECT brevetto_label INTO _brevetto
  FROM public.dive_register_responsibles
  WHERE register_id = _register_id AND instructor_user_id = _uid
  LIMIT 1;

  IF _brevetto IS NULL THEN
    SELECT instructor_brevetto_label INTO _brevetto
    FROM public.profiles WHERE user_id = _uid;
  END IF;

  WITH inserted AS (
    INSERT INTO public.dive_log_signatures (dive_log_id, verifier_user_id, verifier_brevetto_label, method, credential_confirmed_at)
    SELECT p.dive_log_id, _uid, _brevetto, 'credential', now()
    FROM public.dive_register_participants p
    JOIN public.dive_logs l ON l.id = p.dive_log_id
    WHERE p.register_id = _register_id
      AND p.dive_log_id IS NOT NULL
      AND p.attendance_status = 'present'
      AND l.verification_status <> 'verified'
      AND (_participant_ids IS NULL OR p.id = ANY(_participant_ids))
    ON CONFLICT (dive_log_id) DO NOTHING
    RETURNING dive_log_id
  )
  UPDATE public.dive_logs
  SET verification_status = 'verified'
  WHERE id IN (SELECT dive_log_id FROM inserted);

  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sign_libretti_group(_register_id uuid, _group_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _brevetto text;
  _found boolean;
  _count integer := 0;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  SELECT true, brevetto_label INTO _found, _brevetto
  FROM public.dive_register_responsibles
  WHERE id = _group_id AND register_id = _register_id AND instructor_user_id = _uid;

  IF NOT COALESCE(_found, false) THEN
    RAISE EXCEPTION 'not_assigned_responsible';
  END IF;

  IF NOT public.register_has_started(_register_id) THEN
    RAISE EXCEPTION 'session_not_started';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.dive_registers WHERE id = _register_id AND status = 'chiuso') THEN
    RAISE EXCEPTION 'register_not_closed';
  END IF;

  WITH inserted AS (
    INSERT INTO public.dive_log_signatures (dive_log_id, verifier_user_id, verifier_brevetto_label, method, credential_confirmed_at)
    SELECT p.dive_log_id, _uid, _brevetto, 'credential', now()
    FROM public.dive_register_participants p
    JOIN public.dive_logs l ON l.id = p.dive_log_id
    WHERE p.register_id = _register_id
      AND p.assigned_responsible_id = _group_id
      AND p.dive_log_id IS NOT NULL
      AND p.attendance_status = 'present'
      AND l.verification_status <> 'verified'
    ON CONFLICT (dive_log_id) DO NOTHING
    RETURNING dive_log_id
  )
  UPDATE public.dive_logs
  SET verification_status = 'verified'
  WHERE id IN (SELECT dive_log_id FROM inserted);

  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.dive_registers_propagate_to_logs()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _instructor text;
BEGIN
  SELECT COALESCE(NULLIF(TRIM(BOTH ' ' FROM CONCAT_WS(' ', pr.name, pr.last_name)), ''), NULL)
    INTO _instructor
  FROM public.dive_register_responsibles rr
  JOIN public.profiles pr ON pr.user_id = rr.instructor_user_id
  WHERE rr.register_id = NEW.id
  ORDER BY rr.created_at
  LIMIT 1;

  UPDATE public.dive_logs l
  SET start_time      = COALESCE(NEW.start_time, l.start_time),
      end_time        = COALESCE(NEW.end_time, l.end_time),
      planned_depth_m = COALESCE(NEW.planned_depth_m, l.planned_depth_m),
      center_label    = COALESCE(NEW.center_label, l.center_label),
      reached_depth_m = COALESCE(l.reached_depth_m, NEW.max_depth_m),
      -- '' counts as missing: a blank label showed "Signed by" with no name.
      instructor_label = COALESCE(NULLIF(l.instructor_label, ''), _instructor),
      -- The register is authoritative for where and when its outing was.
      spot_id         = COALESCE(NEW.spot_id, l.spot_id),
      spot_label      = COALESCE(NEW.spot_label, l.spot_label),
      dive_date       = COALESCE(NEW.register_date, l.dive_date),
      updated_at      = now()
  FROM public.dive_register_participants p
  WHERE p.register_id = NEW.id
    AND l.id = p.dive_log_id
    AND l.verification_status <> 'verified'
    AND NOT EXISTS (SELECT 1 FROM public.dive_log_signatures s WHERE s.dive_log_id = l.id);

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_dive_registers_propagate ON public.dive_registers;
CREATE TRIGGER trg_dive_registers_propagate
AFTER UPDATE ON public.dive_registers
FOR EACH ROW
WHEN (
  OLD.start_time IS DISTINCT FROM NEW.start_time
  OR OLD.end_time IS DISTINCT FROM NEW.end_time
  OR OLD.planned_depth_m IS DISTINCT FROM NEW.planned_depth_m
  OR OLD.center_label IS DISTINCT FROM NEW.center_label
  OR OLD.max_depth_m IS DISTINCT FROM NEW.max_depth_m
  OR OLD.status IS DISTINCT FROM NEW.status
  OR OLD.register_date IS DISTINCT FROM NEW.register_date
  OR OLD.spot_id IS DISTINCT FROM NEW.spot_id
  OR OLD.spot_label IS DISTINCT FROM NEW.spot_label
)
EXECUTE FUNCTION public.dive_registers_propagate_to_logs();

-- Backfill: unsigned register logbooks still carrying an old date.
UPDATE public.dive_logs l
SET dive_date = r.register_date, updated_at = now()
FROM public.dive_register_participants p
JOIN public.dive_registers r ON r.id = p.register_id
WHERE l.id = p.dive_log_id
  AND r.register_date IS NOT NULL
  AND l.dive_date IS DISTINCT FROM r.register_date
  AND l.verification_status <> 'verified'
  AND NOT EXISTS (SELECT 1 FROM public.dive_log_signatures s WHERE s.dive_log_id = l.id);


-- ---------------------------------------------------------------------
-- 7. Account deletion. It failed for anyone with a dive log:
--    dive_logs.user_id (and four other register columns) referenced
--    auth.users with no ON DELETE rule, and the closed-register guards
--    blocked the anonymisation. The edge function also ran step by step,
--    so a failure left a half-deleted user who could still sign in.
--    Now: records with legal retention keep their rows with the link to
--    the person set to NULL, the guards allow exactly that while an
--    account is being deleted, and everything runs in ONE transaction.
-- ---------------------------------------------------------------------
ALTER TABLE public.dive_logs ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.dive_logs DROP CONSTRAINT IF EXISTS dive_logs_user_id_fkey;
ALTER TABLE public.dive_logs
  ADD CONSTRAINT dive_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_log_signatures ALTER COLUMN verifier_user_id DROP NOT NULL;
ALTER TABLE public.dive_log_signatures DROP CONSTRAINT IF EXISTS dive_log_signatures_verifier_user_id_fkey;
ALTER TABLE public.dive_log_signatures
  ADD CONSTRAINT dive_log_signatures_verifier_user_id_fkey FOREIGN KEY (verifier_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_register_responsibles ALTER COLUMN instructor_user_id DROP NOT NULL;
ALTER TABLE public.dive_register_responsibles DROP CONSTRAINT IF EXISTS dive_register_responsibles_instructor_user_id_fkey;
ALTER TABLE public.dive_register_responsibles
  ADD CONSTRAINT dive_register_responsibles_instructor_user_id_fkey FOREIGN KEY (instructor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_register_participants DROP CONSTRAINT IF EXISTS dive_register_participants_user_id_fkey;
ALTER TABLE public.dive_register_participants
  ADD CONSTRAINT dive_register_participants_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_registers ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE public.dive_registers DROP CONSTRAINT IF EXISTS dive_registers_created_by_fkey;
ALTER TABLE public.dive_registers
  ADD CONSTRAINT dive_registers_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

-- A deleted group or event must not take a closed register with it.
ALTER TABLE public.dive_registers DROP CONSTRAINT IF EXISTS dive_registers_org_group_id_fkey;
ALTER TABLE public.dive_registers
  ADD CONSTRAINT dive_registers_org_group_id_fkey FOREIGN KEY (org_group_id) REFERENCES public.groups(id) ON DELETE SET NULL;
ALTER TABLE public.dive_registers DROP CONSTRAINT IF EXISTS dive_registers_event_id_fkey;
ALTER TABLE public.dive_registers
  ADD CONSTRAINT dive_registers_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;

ALTER TABLE public.certifications DROP CONSTRAINT IF EXISTS certifications_reviewed_by_fkey;
ALTER TABLE public.certifications
  ADD CONSTRAINT certifications_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

-- Guards: while app.allow_register_detach is on (set only inside the
-- functions below, transaction-local), a closed register may lose its links
-- to people/sessions/events/groups and a locked logbook may lose its owner
-- and personal notes. Nothing else about either changes.
CREATE OR REPLACE FUNCTION public.dive_registers_before_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.status = 'chiuso' THEN
    IF current_setting('app.allow_register_detach', true) = 'on'
       AND (to_jsonb(NEW) - ARRAY['session_id','event_id','org_group_id','created_by','updated_at'])
         = (to_jsonb(OLD) - ARRAY['session_id','event_id','org_group_id','created_by','updated_at']) THEN
      NEW.updated_at := now();
      RETURN NEW;
    END IF;
    -- Once closed, only the Legge 70 outing fields can still be completed.
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.register_date IS DISTINCT FROM OLD.register_date
       OR NEW.spot_id IS DISTINCT FROM OLD.spot_id
       OR NEW.spot_label IS DISTINCT FROM OLD.spot_label
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.org_group_id IS DISTINCT FROM OLD.org_group_id
       OR NEW.session_id IS DISTINCT FROM OLD.session_id
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at
       OR NEW.retention_until IS DISTINCT FROM OLD.retention_until THEN
      RAISE EXCEPTION 'register_chiuso_immutable';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.status = 'chiuso' AND OLD.status <> 'chiuso' THEN
    NEW.closed_at := now();
    NEW.retention_until := (current_date + interval '15 months')::date;
  END IF;
  IF NEW.status = 'aperto' AND OLD.status = 'da_aprire' AND NEW.opened_at IS NULL THEN
    NEW.opened_at := now();
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.dive_logs_guard_closed_register()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _rid uuid;
BEGIN
  IF TG_OP = 'UPDATE'
     AND current_setting('app.allow_register_detach', true) = 'on'
     AND (to_jsonb(NEW) - ARRAY['user_id','notes','updated_at'])
       = (to_jsonb(OLD) - ARRAY['user_id','notes','updated_at']) THEN
    RETURN NEW;
  END IF;

  -- The signing step itself: sign_participants / sign_libretti_group insert
  -- the signature and flip verification_status in one statement, and this
  -- trigger already sees the new signature, so it used to reject the flip.
  -- Signing after closing therefore never worked. Allow exactly that flip.
  IF TG_OP = 'UPDATE'
     AND NEW.verification_status = 'verified'
     AND OLD.verification_status IS DISTINCT FROM 'verified'
     AND (to_jsonb(NEW) - ARRAY['verification_status','updated_at'])
       = (to_jsonb(OLD) - ARRAY['verification_status','updated_at']) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    _rid := OLD.register_id;
  ELSE
    _rid := COALESCE(NEW.register_id, OLD.register_id);
  END IF;

  IF _rid IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.dive_registers r WHERE r.id = _rid AND r.status = 'chiuso'
  ) THEN
    IF TG_OP = 'UPDATE'
       AND NOT EXISTS (SELECT 1 FROM public.dive_log_signatures s WHERE s.dive_log_id = OLD.id) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'register_chiuso_locked';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$function$;


-- ---------------------------------------------------------------------
-- 8. Group deletion. Upcoming sessions/events/courses of the group are
--    cancelled and their participants notified; past members-only sessions
--    stay private (visible to their participants, never public). The same
--    routine runs when the group's owner deletes their account.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_session_participant(_user_id uuid, _session_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.session_participants sp
    WHERE sp.session_id = _session_id
      AND sp.user_id = _user_id
      AND sp.status IN ('confirmed', 'pending')
  );
$$;

DROP POLICY IF EXISTS "Users can view accessible sessions" ON public.sessions;
CREATE POLICY "Users can view accessible sessions"
ON public.sessions
FOR SELECT
USING (
  (is_public = true)
  OR (creator_id = auth.uid())
  OR ((is_public = false) AND (group_id IS NOT NULL) AND public.is_group_member(auth.uid(), group_id))
  OR (
    group_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.groups g WHERE g.id = sessions.group_id AND g.is_public = true)
  )
  -- A members-only session outlives its group: its participants keep it.
  OR public.is_session_participant(auth.uid(), id)
);

CREATE OR REPLACE FUNCTION public.delete_group_internal(_group_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _owner uuid;
BEGIN
  SELECT g.created_by INTO _owner FROM public.groups g WHERE g.id = _group_id;
  PERFORM set_config('app.allow_register_detach', 'on', true);

  WITH c AS (
    UPDATE public.sessions SET status = 'cancelled'
    WHERE group_id = _group_id AND date_time > now() AND status <> 'cancelled'
    RETURNING id, title
  )
  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  SELECT sp.user_id, 'session_cancelled', 'Sessione annullata', c.title,
         jsonb_build_object('session_id', c.id, 'session_title', c.title, 'reason', 'group_deleted')
  FROM c JOIN public.session_participants sp ON sp.session_id = c.id
  WHERE sp.status IN ('confirmed', 'pending') AND sp.user_id IS DISTINCT FROM _owner;

  WITH c AS (
    UPDATE public.events SET status = 'cancelled'
    WHERE group_id = _group_id AND end_date >= current_date AND status <> 'cancelled'
    RETURNING id, title
  )
  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  SELECT ep.user_id, 'event_cancelled', 'Evento annullato', c.title,
         jsonb_build_object('event_id', c.id, 'event_title', c.title, 'reason', 'group_deleted')
  FROM c JOIN public.event_participants ep ON ep.event_id = c.id
  WHERE ep.status IN ('confirmed', 'pending') AND ep.user_id IS DISTINCT FROM _owner;

  WITH c AS (
    UPDATE public.courses SET status = 'cancelled'
    WHERE group_id = _group_id AND end_date >= current_date AND status <> 'cancelled'
    RETURNING id, title
  )
  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  SELECT cp.user_id, 'course_cancelled', 'Corso annullato', c.title,
         jsonb_build_object('course_id', c.id, 'course_title', c.title, 'reason', 'group_deleted')
  FROM c JOIN public.course_participants cp ON cp.course_id = c.id
  WHERE cp.status IN ('confirmed', 'pending') AND cp.user_id IS DISTINCT FROM _owner;

  -- Past group sessions were members-only; detached, they stay that way.
  UPDATE public.sessions SET is_public = false WHERE group_id = _group_id;
  UPDATE public.sessions SET group_id = NULL WHERE group_id = _group_id;
  UPDATE public.courses  SET group_id = NULL WHERE group_id = _group_id;
  UPDATE public.events   SET group_id = NULL WHERE group_id = _group_id;
  UPDATE public.dive_registers SET org_group_id = NULL WHERE org_group_id = _group_id;

  DELETE FROM public.group_tags WHERE group_id = _group_id;
  DELETE FROM public.group_members WHERE group_id = _group_id;
  DELETE FROM public.groups WHERE id = _group_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_group_internal(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.delete_group_cascade(_group_id uuid)
RETURNS TABLE(user_id uuid, title text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _owner uuid;
  _name text;
BEGIN
  SELECT g.created_by, g.name INTO _owner, _name
  FROM public.groups g WHERE g.id = _group_id;

  IF _owner IS NULL THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  IF auth.uid() IS NULL OR auth.uid() <> _owner THEN
    RAISE EXCEPTION 'insufficient_privilege';
  END IF;

  RETURN QUERY
    SELECT DISTINCT gm.user_id, _name
    FROM public.group_members gm
    WHERE gm.group_id = _group_id
      AND gm.user_id <> _owner;

  PERFORM public.delete_group_internal(_group_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_group_cascade(uuid) TO authenticated;

-- Account deletion, all or nothing. Called by the delete-account edge
-- function with the service role only.
CREATE OR REPLACE FUNCTION public.delete_user_account(_uid uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _g uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'missing_user';
  END IF;
  PERFORM set_config('app.allow_register_detach', 'on', true);

  -- Groups the user owns end exactly as if they had deleted them.
  FOR _g IN SELECT id FROM public.groups WHERE created_by = _uid LOOP
    PERFORM public.delete_group_internal(_g);
  END LOOP;

  -- Open registers of the user's outings go with them; closed ones are
  -- legal records and stay, detached from the session/event being deleted.
  DELETE FROM public.dive_registers WHERE created_by = _uid AND status <> 'chiuso';
  UPDATE public.dive_registers SET session_id = NULL
    WHERE status = 'chiuso' AND session_id IN (SELECT id FROM public.sessions WHERE creator_id = _uid);
  UPDATE public.dive_registers SET event_id = NULL
    WHERE status = 'chiuso' AND event_id IN (SELECT id FROM public.events WHERE creator_id = _uid);

  -- Free text is the only personal content on a retained logbook.
  UPDATE public.dive_logs SET notes = NULL WHERE user_id = _uid;
  -- A register row must name a user or a guest (check constraint): once the
  -- user link is nulled below, the row names an anonymous participant.
  UPDATE public.dive_register_participants SET guest_name = 'Utente eliminato'
    WHERE user_id = _uid AND guest_name IS NULL;

  DELETE FROM public.device_push_tokens WHERE user_id = _uid;
  DELETE FROM public.notifications WHERE user_id = _uid;
  DELETE FROM public.messages WHERE sender_id = _uid;
  DELETE FROM public.conversation_participants WHERE user_id = _uid;
  DELETE FROM public.session_participants WHERE user_id = _uid;
  DELETE FROM public.event_participants WHERE user_id = _uid;
  DELETE FROM public.course_participants WHERE user_id = _uid;
  DELETE FROM public.group_members WHERE user_id = _uid;
  DELETE FROM public.personal_bests WHERE user_id = _uid;
  DELETE FROM public.certifications WHERE user_id = _uid;
  DELETE FROM public.training_presets WHERE user_id = _uid;

  -- events/courses.creator_id has no foreign key, so nothing cascades there.
  DELETE FROM public.events WHERE creator_id = _uid;
  DELETE FROM public.courses WHERE creator_id = _uid;

  -- Profile, follows, sessions created etc. cascade; retained
  -- register records keep their rows with the person set to NULL.
  DELETE FROM auth.users WHERE id = _uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_account(uuid) TO service_role;


-- ---------------------------------------------------------------------
-- 9. Rescheduling notifies participants (new notify-activity-rescheduled
--    edge function). The session_/event_/course_ prefixes route through the
--    existing notification_route() with no further change.
-- ---------------------------------------------------------------------
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'session_rescheduled';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'event_rescheduled';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'course_rescheduled';


-- ---------------------------------------------------------------------
-- 10. Spots: their creator can delete them, unless someone else's
--     session, a register or another user's logbook uses the spot.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_own_spot(_spot_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.spots
    WHERE id = _spot_id AND (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  ) THEN
    RAISE EXCEPTION 'insufficient_privilege';
  END IF;

  IF EXISTS (SELECT 1 FROM public.sessions WHERE spot_id = _spot_id AND creator_id <> auth.uid())
     OR EXISTS (SELECT 1 FROM public.dive_registers WHERE spot_id = _spot_id)
     OR EXISTS (SELECT 1 FROM public.dive_logs WHERE spot_id = _spot_id AND user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'spot_in_use';
  END IF;

  -- The user's own logbooks keep the spot name in spot_label.
  UPDATE public.dive_logs SET spot_id = NULL WHERE spot_id = _spot_id;
  DELETE FROM public.spots WHERE id = _spot_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_own_spot(uuid) TO authenticated;

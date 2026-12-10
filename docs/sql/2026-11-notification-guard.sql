-- Notifications could be inserted by any signed-in user, for anyone, with any
-- text (RLS: auth.uid() IS NOT NULL) — and the text is also the push text.
-- From now on an insert coming straight from the app must match a real
-- relationship for its type, and its title/message/names are rewritten from
-- the database in the recipient's language. Inserts made by SECURITY DEFINER
-- functions/triggers (current_user = owner) and by edge functions
-- (service_role) are not affected.

-- ---------------------------------------------------------------------------
-- 1. The check (SECURITY DEFINER: it must read rows RLS hides from the sender)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_client_notification(_s uuid, _r uuid, _type text, _m jsonb)
RETURNS TABLE(ok boolean, title text, message text, meta jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _en boolean;
  _admin boolean;
  _kind text;
  _suffix text;
  _id uuid;
  _act_title text;
  _creator uuid;
  _s_part boolean;
  _r_part boolean;
  _left boolean;
  _name text;
  _gid uuid;
  _group text;
  _group_owner uuid;
  _reg_id uuid;
  _reg_title text;
  _notice text := _m->>'notice';
  _ok boolean := false;
  _t text;
  _msg text;
BEGIN
  IF _s IS NULL OR _r IS NULL THEN
    RETURN QUERY SELECT false, NULL::text, NULL::text, _m; RETURN;
  END IF;

  _admin := public.has_role(_s, 'admin');
  SELECT p.preferred_language = 'en' INTO _en FROM public.profiles p WHERE p.user_id = _r;
  _en := COALESCE(_en, false);
  SELECT public.full_name_of(p.name, p.last_name) INTO _name FROM public.profiles p WHERE p.user_id = _s;
  _name := COALESCE(NULLIF(_name, ''), CASE WHEN _en THEN 'Someone' ELSE 'Un utente' END);

  _kind := CASE
    WHEN _type LIKE 'session\_%' THEN 'session'
    WHEN _type LIKE 'event\_%'   THEN 'event'
    WHEN _type LIKE 'course\_%'  THEN 'course'
  END;
  _suffix := CASE WHEN _kind IS NOT NULL THEN substr(_type, length(_kind) + 2) END;

  -- Sessions / events / courses -------------------------------------------
  IF _suffix IN ('join_request', 'request_approved', 'request_rejected', 'cancelled') THEN
    _id := NULLIF(_m->>(_kind || '_id'), '')::uuid;
    IF _kind = 'session' THEN
      SELECT x.title, x.creator_id INTO _act_title, _creator FROM public.sessions x WHERE x.id = _id;
      SELECT EXISTS (SELECT 1 FROM public.session_participants p WHERE p.session_id = _id AND p.user_id = _s) INTO _s_part;
      SELECT EXISTS (SELECT 1 FROM public.session_participants p WHERE p.session_id = _id AND p.user_id = _r) INTO _r_part;
    ELSIF _kind = 'event' THEN
      SELECT x.title, x.creator_id INTO _act_title, _creator FROM public.events x WHERE x.id = _id;
      SELECT EXISTS (SELECT 1 FROM public.event_participants p WHERE p.event_id = _id AND p.user_id = _s) INTO _s_part;
      SELECT EXISTS (SELECT 1 FROM public.event_participants p WHERE p.event_id = _id AND p.user_id = _r) INTO _r_part;
    ELSE
      SELECT x.title, x.creator_id INTO _act_title, _creator FROM public.courses x WHERE x.id = _id;
      SELECT EXISTS (SELECT 1 FROM public.course_participants p WHERE p.course_id = _id AND p.user_id = _s) INTO _s_part;
      SELECT EXISTS (SELECT 1 FROM public.course_participants p WHERE p.course_id = _id AND p.user_id = _r) INTO _r_part;
    END IF;

    IF _act_title IS NULL THEN
      RETURN QUERY SELECT false, NULL::text, NULL::text, _m; RETURN;
    END IF;
    _m := _m || jsonb_build_object(_kind || '_title', _act_title);

    IF _suffix = 'join_request' THEN
      _ok := _r = _creator AND _s_part;
      _m := _m || jsonb_build_object('user_id', _s, 'user_name', _name);
      _t := CASE WHEN _en THEN 'New participation request' ELSE 'Nuova richiesta di partecipazione' END;
      _msg := CASE WHEN _en THEN _name || ' wants to join "' || _act_title || '"'
                   ELSE _name || ' vuole partecipare a "' || _act_title || '"' END;

    ELSIF _suffix = 'request_approved' THEN
      _ok := (_s = _creator OR _admin) AND _r_part;
      _t := CASE WHEN _en THEN 'Request approved!' ELSE 'Richiesta approvata!' END;
      _msg := CASE WHEN _en THEN 'You''re confirmed for "' || _act_title || '"'
                   ELSE 'La tua partecipazione a "' || _act_title || '" è stata confermata' END;

    ELSIF _suffix = 'request_rejected' THEN
      _ok := (_s = _creator OR _admin) AND _r_part;
      _t := CASE WHEN _en THEN 'Request not accepted' ELSE 'Richiesta non accettata' END;
      _msg := CASE WHEN _en THEN 'Your request for "' || _act_title || '" wasn''t accepted'
                   ELSE 'La tua richiesta per "' || _act_title || '" non è stata accettata' END;

    ELSE -- cancelled
      _left := _notice = 'participant_left'
               OR (_type = 'session_cancelled' AND _m ? 'user_id' AND NOT _m ? 'reason');
      IF _left THEN
        _ok := _r = _creator AND _s_part;
        _m := _m || jsonb_build_object('user_id', _s, 'user_name', _name, 'notice', 'participant_left');
        _t := CASE WHEN _en THEN 'Participant left' ELSE 'Partecipante ritirato' END;
        _msg := CASE WHEN _en THEN _name || ' left "' || _act_title || '"'
                     ELSE _name || ' ha lasciato "' || _act_title || '"' END;
      ELSE
        _ok := (_s = _creator OR _admin) AND _r_part;
        _m := (_m - 'user_id' - 'user_name' - 'notice') || jsonb_build_object('reason', 'cancelled');
        _t := CASE
          WHEN _kind = 'event'  THEN CASE WHEN _en THEN 'Event cancelled'   ELSE 'Evento annullato' END
          WHEN _kind = 'course' THEN CASE WHEN _en THEN 'Course cancelled'  ELSE 'Corso annullato' END
          ELSE CASE WHEN _en THEN 'Session cancelled' ELSE 'Sessione annullata' END END;
        _msg := CASE WHEN _en THEN '"' || _act_title || '" was cancelled by the organiser'
                     ELSE '"' || _act_title || '" è stato annullato dall''organizzatore' END;
      END IF;
    END IF;

  -- Follow ------------------------------------------------------------------
  ELSIF _type = 'new_follower' THEN
    _ok := EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id = _s AND f.following_id = _r);
    _m := jsonb_build_object('user_id', _s, 'user_name', _name);
    _t := CASE WHEN _en THEN 'New follower' ELSE 'Nuovo follower' END;
    _msg := CASE WHEN _en THEN _name || ' started following you' ELSE _name || ' ha iniziato a seguirti' END;

  -- Groups ------------------------------------------------------------------
  ELSIF _type IN ('group_request_approved', 'group_verification_rejected') THEN
    _gid := NULLIF(_m->>'group_id', '')::uuid;
    SELECT g.name, g.created_by INTO _group, _group_owner FROM public.groups g WHERE g.id = _gid;
    IF _group IS NULL THEN
      RETURN QUERY SELECT false, NULL::text, NULL::text, _m; RETURN;
    END IF;
    _m := _m || jsonb_build_object('group_name', _group);

    IF _type = 'group_verification_rejected' THEN
      _ok := _admin AND _r = _group_owner;
      _t := CASE WHEN _en THEN 'Verification not approved' ELSE 'Verifica non approvata' END;
      _msg := _group;
    ELSIF _notice IN ('verified', 'verification_removed') THEN
      _ok := _admin AND _r = _group_owner;
      IF _notice = 'verified' THEN
        _t := CASE WHEN _en THEN 'Group verified' ELSE 'Gruppo verificato' END;
        _msg := CASE WHEN _en THEN '"' || _group || '" now shows the verified badge'
                     ELSE '"' || _group || '" ora mostra il badge verificato' END;
      ELSE
        _t := CASE WHEN _en THEN 'Verification removed' ELSE 'Verifica rimossa' END;
        _msg := CASE WHEN _en THEN '"' || _group || '" is no longer verified'
                     ELSE '"' || _group || '" non è più verificato' END;
      END IF;
    ELSIF _notice = 'rejected' THEN
      -- The membership row is already gone when the owner rejects.
      _ok := public.is_group_owner(_s, _gid) OR _admin;
      _t := CASE WHEN _en THEN 'Request not accepted' ELSE 'Richiesta non accettata' END;
      _msg := CASE WHEN _en THEN 'Your request to join "' || _group || '" wasn''t accepted'
                   ELSE 'La tua richiesta per il gruppo "' || _group || '" non è stata accettata' END;
    ELSE
      _ok := (public.is_group_owner(_s, _gid) OR _admin)
             AND EXISTS (SELECT 1 FROM public.group_members gm
                         WHERE gm.group_id = _gid AND gm.user_id = _r AND gm.status = 'approved');
      _m := _m - 'notice';
      _t := CASE WHEN _en THEN 'Request approved!' ELSE 'Richiesta approvata!' END;
      _msg := CASE WHEN _en THEN 'You''ve been accepted into "' || _group || '"'
                   ELSE 'Sei stato accettato nel gruppo "' || _group || '"' END;
    END IF;

  -- Register signature reminder ----------------------------------------------
  ELSIF _type = 'signature_reminder' THEN
    _reg_id := NULLIF(_m->>'register_id', '')::uuid;
    SELECT r.title INTO _reg_title FROM public.dive_registers r WHERE r.id = _reg_id;
    _ok := _reg_title IS NOT NULL
           AND public.is_dive_register_manager(_s, _reg_id)
           AND EXISTS (SELECT 1 FROM public.dive_register_responsibles rr
                       WHERE rr.register_id = _reg_id AND rr.instructor_user_id = _r);
    _t := CASE WHEN _en THEN 'Logbook signature reminder' ELSE 'Promemoria firma libretti' END;
    _msg := CASE WHEN _en THEN 'Sign your group''s logbooks for the register "' || COALESCE(_reg_title, '') || '".'
                 ELSE 'Firma i libretti del tuo gruppo per il registro "' || COALESCE(_reg_title, '') || '".' END;

  ELSE
    -- Any other type is written by the database or edge functions only.
    _ok := false;
  END IF;

  RETURN QUERY SELECT COALESCE(_ok, false), _t, _msg, _m;
EXCEPTION WHEN others THEN
  -- Malformed metadata (e.g. an id that is not a uuid): refuse.
  RETURN QUERY SELECT false, NULL::text, NULL::text, _m;
END;
$$;

REVOKE ALL ON FUNCTION public.check_client_notification(uuid, uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_client_notification(uuid, uuid, text, jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. The guard. SECURITY INVOKER on purpose: current_user is 'authenticated'
--    only for direct inserts from the app; inside SECURITY DEFINER functions
--    it is their owner, for edge functions it is service_role.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_client_notification()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _res record;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  SELECT * INTO _res
  FROM public.check_client_notification(auth.uid(), NEW.user_id, NEW.type::text, COALESCE(NEW.metadata, '{}'::jsonb));
  IF NOT COALESCE(_res.ok, false) THEN
    RAISE EXCEPTION 'notification_not_allowed' USING ERRCODE = '42501';
  END IF;
  NEW.title := _res.title;
  NEW.message := _res.message;
  NEW.metadata := _res.meta;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifications_guard ON public.notifications;
CREATE TRIGGER trg_notifications_guard
BEFORE INSERT ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.guard_client_notification();

-- ---------------------------------------------------------------------------
-- 3. Deletions notify from the database. After a delete there is nothing left
--    to check a client insert against, so the app's loops would be refused.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_session_cascade(_session_id uuid)
RETURNS TABLE(user_id uuid, title text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _creator uuid;
  _title text;
BEGIN
  SELECT s.creator_id, s.title INTO _creator, _title FROM public.sessions s WHERE s.id = _session_id;
  IF _creator IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF auth.uid() IS NULL OR auth.uid() <> _creator THEN RAISE EXCEPTION 'insufficient_privilege'; END IF;

  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  SELECT sp.user_id, 'session_cancelled'::public.notification_type,
         CASE WHEN pr.preferred_language = 'en' THEN 'Session cancelled' ELSE 'Sessione annullata' END,
         CASE WHEN pr.preferred_language = 'en' THEN '"' || _title || '" was cancelled by the organiser'
              ELSE '"' || _title || '" è stato annullato dall''organizzatore' END,
         jsonb_build_object('session_id', _session_id, 'session_title', _title, 'reason', 'deleted')
  FROM public.session_participants sp
  LEFT JOIN public.profiles pr ON pr.user_id = sp.user_id
  WHERE sp.session_id = _session_id AND sp.status IN ('pending', 'confirmed') AND sp.user_id <> _creator;

  RETURN QUERY
    SELECT sp.user_id, _title FROM public.session_participants sp
    WHERE sp.session_id = _session_id AND sp.status IN ('pending', 'confirmed') AND sp.user_id <> _creator;

  DELETE FROM public.session_participants WHERE session_id = _session_id;
  DELETE FROM public.sessions WHERE id = _session_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_event_cascade(_event_id uuid)
RETURNS TABLE(user_id uuid, title text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _creator uuid;
  _title text;
BEGIN
  SELECT e.creator_id, e.title INTO _creator, _title FROM public.events e WHERE e.id = _event_id;
  IF _creator IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF auth.uid() IS NULL OR auth.uid() <> _creator THEN RAISE EXCEPTION 'insufficient_privilege'; END IF;

  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  SELECT ep.user_id, 'event_cancelled'::public.notification_type,
         CASE WHEN pr.preferred_language = 'en' THEN 'Event cancelled' ELSE 'Evento annullato' END,
         CASE WHEN pr.preferred_language = 'en' THEN '"' || _title || '" was cancelled by the organiser'
              ELSE '"' || _title || '" è stato annullato dall''organizzatore' END,
         jsonb_build_object('event_id', _event_id, 'event_title', _title, 'reason', 'deleted')
  FROM public.event_participants ep
  LEFT JOIN public.profiles pr ON pr.user_id = ep.user_id
  WHERE ep.event_id = _event_id AND ep.status IN ('pending', 'confirmed') AND ep.user_id <> _creator;

  RETURN QUERY
    SELECT ep.user_id, _title FROM public.event_participants ep
    WHERE ep.event_id = _event_id AND ep.status IN ('pending', 'confirmed') AND ep.user_id <> _creator;

  DELETE FROM public.event_schedule WHERE event_id = _event_id;
  DELETE FROM public.event_participants WHERE event_id = _event_id;
  DELETE FROM public.events WHERE id = _event_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_course_cascade(_course_id uuid)
RETURNS TABLE(user_id uuid, title text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _creator uuid;
  _title text;
BEGIN
  SELECT c.creator_id, c.title INTO _creator, _title FROM public.courses c WHERE c.id = _course_id;
  IF _creator IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF auth.uid() IS NULL OR auth.uid() <> _creator THEN RAISE EXCEPTION 'insufficient_privilege'; END IF;

  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  SELECT cp.user_id, 'course_cancelled'::public.notification_type,
         CASE WHEN pr.preferred_language = 'en' THEN 'Course cancelled' ELSE 'Corso annullato' END,
         CASE WHEN pr.preferred_language = 'en' THEN '"' || _title || '" was cancelled by the organiser'
              ELSE '"' || _title || '" è stato annullato dall''organizzatore' END,
         jsonb_build_object('course_id', _course_id, 'course_title', _title, 'reason', 'deleted')
  FROM public.course_participants cp
  LEFT JOIN public.profiles pr ON pr.user_id = cp.user_id
  WHERE cp.course_id = _course_id AND cp.status IN ('pending', 'confirmed') AND cp.user_id <> _creator;

  RETURN QUERY
    SELECT cp.user_id, _title FROM public.course_participants cp
    WHERE cp.course_id = _course_id AND cp.status IN ('pending', 'confirmed') AND cp.user_id <> _creator;

  DELETE FROM public.course_participants WHERE course_id = _course_id;
  DELETE FROM public.courses WHERE id = _course_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_group_cascade(_group_id uuid)
RETURNS TABLE(user_id uuid, title text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _owner uuid;
  _name text;
BEGIN
  SELECT g.created_by, g.name INTO _owner, _name FROM public.groups g WHERE g.id = _group_id;
  IF _owner IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF auth.uid() IS NULL OR auth.uid() <> _owner THEN RAISE EXCEPTION 'insufficient_privilege'; END IF;

  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  SELECT DISTINCT gm.user_id, 'group_deleted'::public.notification_type,
         CASE WHEN pr.preferred_language = 'en' THEN 'Group deleted' ELSE 'Gruppo eliminato' END,
         CASE WHEN pr.preferred_language = 'en' THEN 'The group "' || _name || '" was deleted'
              ELSE 'Il gruppo "' || _name || '" è stato eliminato' END,
         jsonb_build_object('group_id', _group_id, 'group_name', _name)
  FROM public.group_members gm
  LEFT JOIN public.profiles pr ON pr.user_id = gm.user_id
  WHERE gm.group_id = _group_id AND gm.user_id <> _owner;

  RETURN QUERY
    SELECT DISTINCT gm.user_id, _name FROM public.group_members gm
    WHERE gm.group_id = _group_id AND gm.user_id <> _owner;

  PERFORM public.delete_group_internal(_group_id);
END;
$$;

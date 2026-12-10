-- Prod catch-up 2026-12, part 3 of 5: functions.
--
-- 35 functions that exist only on staging + 10 whose body differs on staging
-- (delete_{course,event,group,session}_cascade, dive_logs_guard_closed_register,
-- dive_registers_before_update, dive_registers_propagate_to_logs,
-- handle_new_user, sign_participants, sign_libretti_group).
-- The 11 functions that differ only in whitespace/case are not included.
-- Bodies are pg_get_functiondef() output from staging, unchanged except
-- 'RETURNS SETOF profiles' qualified as public.profiles in get_my_profile.
--
-- Order: SQL-language functions first, dependency-safe (search_norm before
-- search_resolve_place, is_approved_group_member before
-- training_share_completions); they need the tables/columns from 02 and
-- pg_trgm from 01. Then all PL/pgSQL functions (bodies are not resolved at
-- CREATE time). Then EXECUTE grants, reproduced from staging's ACLs, except
-- delete_*_cascade which keep prod's current ACL (no PUBLIC, no anon).
--
-- Prod-only functions (delete_email, email_queue_dispatch, email_queue_wake,
-- enqueue_email, move_to_dlq, read_email_batch) are kept: not touched here.
-- handle_new_user is replaced; prod's auth.users trigger on_auth_user_created
-- is kept and keeps calling it.
--
-- Generated from the STAGING catalog on 2026-12-10.
-- Run after 02-tables-columns.sql.

-- ===========================================================================
-- SQL-language functions
-- ===========================================================================

-- search_norm(p text)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.search_norm(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  SELECT btrim(regexp_replace(
    lower(translate(coalesce(p, ''),
      'ÀÁÂÃÄÅàáâãäåÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖòóôõöÙÚÛÜùúûüÑñÇç',
      'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCc')),
    '[^a-z0-9]+', ' ', 'g'))
$function$;

-- search_distance_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.search_distance_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
 RETURNS double precision
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN lat1 IS NULL OR lon1 IS NULL OR lat2 IS NULL OR lon2 IS NULL THEN NULL
    ELSE 12742 * asin(least(1, sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2)
      + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2))))
  END
$function$;

-- notification_route(p_type text, p_meta jsonb)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.notification_route(p_type text, p_meta jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when p_type in ('signature_request','signature_reminder','dive_log_signed',
                    'dive_log_created','register_closed')
      then case when p_meta ? 'dive_log_id'
                then '/logbook/' || (p_meta->>'dive_log_id')
                else '/logbook' end
    when p_type = 'group_verification_request' then '/admin'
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

-- is_approved_group_member(_user_id uuid, _group_id uuid)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.is_approved_group_member(_user_id uuid, _group_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE user_id = _user_id AND group_id = _group_id AND status = 'approved'
  )
$function$;

-- is_course_participant(_user_id uuid, _course_id uuid)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.is_course_participant(_user_id uuid, _course_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.course_participants cp
    WHERE cp.course_id = _course_id AND cp.user_id = _user_id
      AND cp.status IN ('confirmed', 'pending')
  );
$function$;

-- is_event_participant(_user_id uuid, _event_id uuid)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.is_event_participant(_user_id uuid, _event_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.event_participants ep
    WHERE ep.event_id = _event_id AND ep.user_id = _user_id
      AND ep.status IN ('confirmed', 'pending')
  );
$function$;

-- is_session_participant(_user_id uuid, _session_id uuid)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.is_session_participant(_user_id uuid, _session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.session_participants sp
    WHERE sp.session_id = _session_id
      AND sp.user_id = _user_id
      AND sp.status IN ('confirmed', 'pending')
  );
$function$;

-- add_conversation_member(_conversation_id uuid, _user_id uuid)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.add_conversation_member(_conversation_id uuid, _user_id uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
  SELECT _conversation_id, _user_id, now()
  WHERE _conversation_id IS NOT NULL AND _user_id IS NOT NULL
  ON CONFLICT (conversation_id, user_id) DO NOTHING;
$function$;

-- delete_push(message_id bigint)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.delete_push(message_id bigint)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select pgmq.delete('push_notifications', message_id); $function$;

-- read_push_batch(batch_size integer, vt integer)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.read_push_batch(batch_size integer, vt integer)
 RETURNS TABLE(msg_id bigint, read_ct integer, message jsonb)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select msg_id, read_ct, message from pgmq.read('push_notifications', vt, batch_size); $function$;

-- get_my_profile()  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.get_my_profile()
 RETURNS SETOF public.profiles
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT * FROM public.profiles WHERE user_id = auth.uid();
$function$;

-- search_resolve_place(p_place text, p_fuzzy boolean)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.search_resolve_place(p_place text, p_fuzzy boolean DEFAULT true)
 RETURNS TABLE(label text, latitude double precision, longitude double precision, match_rank integer, match_count integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  WITH q AS (SELECT public.search_norm(p_place) AS n),
  pts AS (
    SELECT s.name AS nm, s.location AS loc, s.latitude::float8 AS lat, s.longitude::float8 AS lon
      FROM public.spots s WHERE s.latitude IS NOT NULL AND s.longitude IS NOT NULL
    UNION ALL
    SELECT NULL, e.location, e.latitude::float8, e.longitude::float8
      FROM public.events e WHERE e.latitude IS NOT NULL AND e.longitude IS NOT NULL AND e.location IS NOT NULL
    UNION ALL
    SELECT NULL, c.location, c.latitude::float8, c.longitude::float8
      FROM public.courses c WHERE c.latitude IS NOT NULL AND c.longitude IS NOT NULL AND c.location IS NOT NULL
    UNION ALL
    SELECT NULL, g.location, g.latitude::float8, g.longitude::float8
      FROM public.groups g WHERE g.latitude IS NOT NULL AND g.longitude IS NOT NULL AND g.location IS NOT NULL
  ),
  parts AS (
    SELECT btrim(p.part) AS part, public.search_norm(p.part) AS part_n, p.ord, pts.lat, pts.lon
    FROM pts CROSS JOIN LATERAL unnest(string_to_array(pts.loc, ',')) WITH ORDINALITY AS p(part, ord)
  ),
  cand AS (
    SELECT pts.nm AS label, pts.lat, pts.lon, 1 AS r
      FROM pts, q WHERE q.n <> '' AND pts.nm IS NOT NULL AND public.search_norm(pts.nm) = q.n
    UNION ALL
    SELECT parts.part, parts.lat, parts.lon, CASE WHEN parts.ord = 1 THEN 1 ELSE 2 END
      FROM parts, q WHERE q.n <> '' AND parts.part_n = q.n
    UNION ALL
    SELECT pts.nm, pts.lat, pts.lon, 3
      FROM pts, q
      WHERE p_fuzzy AND length(q.n) >= 3 AND pts.nm IS NOT NULL
        AND (' ' || public.search_norm(pts.nm) || ' ') LIKE ('% ' || q.n || ' %')
    UNION ALL
    SELECT pts.nm, pts.lat, pts.lon, 4
      FROM pts, q
      WHERE p_fuzzy AND length(q.n) >= 4 AND pts.nm IS NOT NULL
        AND similarity(public.search_norm(pts.nm), q.n) >= 0.5
    UNION ALL
    SELECT parts.part, parts.lat, parts.lon, 4
      FROM parts, q
      WHERE p_fuzzy AND length(q.n) >= 4 AND parts.part_n <> ''
        AND similarity(parts.part_n, q.n) >= 0.5
  ),
  best AS (SELECT * FROM cand WHERE r = (SELECT min(r) FROM cand))
  SELECT
    (SELECT b.label FROM best b GROUP BY b.label ORDER BY count(*) DESC, length(b.label) LIMIT 1),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY best.lat),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY best.lon),
    min(best.r),
    count(*)::int
  FROM best
  HAVING count(*) > 0
$function$;

-- training_share_completions(_share_id uuid)  [sql, new on staging]
CREATE OR REPLACE FUNCTION public.training_share_completions(_share_id uuid)
 RETURNS TABLE(user_id uuid, completed_count integer, last_completed_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT s.user_id, count(*)::integer, max(s.started_at)
  FROM public.training_sessions s
  JOIN public.training_shares sh ON sh.id = s.share_id
  WHERE s.share_id = _share_id
    AND s.completed
    AND sh.author_id = auth.uid()
    AND public.is_approved_group_member(s.user_id, sh.group_id)
  GROUP BY s.user_id
$function$;

-- ===========================================================================
-- PL/pgSQL functions
-- ===========================================================================

-- admin_profile_emails(p_user_ids uuid[])  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.admin_profile_emails(p_user_ids uuid[])
 RETURNS TABLE(user_id uuid, email text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT p.user_id, p.email::text
      FROM public.profiles p
     WHERE p.user_id = ANY (p_user_ids);
END;
$function$;

-- admin_search_profiles(p_search text, p_offset integer, p_limit integer)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.admin_search_profiles(p_search text, p_offset integer, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- archive_push_to_dlq(message_id bigint, payload jsonb)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.archive_push_to_dlq(message_id bigint, payload jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform pgmq.send('push_notifications_dlq', payload);
  perform pgmq.delete('push_notifications', message_id);
end $function$;

-- check_client_notification(_s uuid, _r uuid, _type text, _m jsonb)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.check_client_notification(_s uuid, _r uuid, _type text, _m jsonb)
 RETURNS TABLE(ok boolean, title text, message text, meta jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- conversations_seed_members()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.conversations_seed_members()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- delete_course_cascade(_course_id uuid)  [plpgsql, changed on staging]
CREATE OR REPLACE FUNCTION public.delete_course_cascade(_course_id uuid)
 RETURNS TABLE(user_id uuid, title text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- delete_event_cascade(_event_id uuid)  [plpgsql, changed on staging]
CREATE OR REPLACE FUNCTION public.delete_event_cascade(_event_id uuid)
 RETURNS TABLE(user_id uuid, title text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- delete_group_cascade(_group_id uuid)  [plpgsql, changed on staging]
CREATE OR REPLACE FUNCTION public.delete_group_cascade(_group_id uuid)
 RETURNS TABLE(user_id uuid, title text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- delete_group_internal(_group_id uuid)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.delete_group_internal(_group_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  UPDATE public.sessions SET is_public = false WHERE group_id = _group_id;
  UPDATE public.sessions SET group_id = NULL WHERE group_id = _group_id;
  UPDATE public.courses  SET group_id = NULL WHERE group_id = _group_id;
  UPDATE public.events   SET group_id = NULL WHERE group_id = _group_id;
  UPDATE public.dive_registers SET org_group_id = NULL WHERE org_group_id = _group_id;

  DELETE FROM public.group_tags WHERE group_id = _group_id;
  DELETE FROM public.group_members WHERE group_id = _group_id;
  DELETE FROM public.groups WHERE id = _group_id;
END;
$function$;

-- delete_own_spot(_spot_id uuid)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.delete_own_spot(_spot_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  UPDATE public.dive_logs SET spot_id = NULL WHERE spot_id = _spot_id;
  DELETE FROM public.spots WHERE id = _spot_id;
END;
$function$;

-- delete_session_cascade(_session_id uuid)  [plpgsql, changed on staging]
CREATE OR REPLACE FUNCTION public.delete_session_cascade(_session_id uuid)
 RETURNS TABLE(user_id uuid, title text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- delete_user_account(_uid uuid)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.delete_user_account(_uid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _g uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'missing_user';
  END IF;
  PERFORM set_config('app.allow_register_detach', 'on', true);

  FOR _g IN SELECT id FROM public.groups WHERE created_by = _uid LOOP
    PERFORM public.delete_group_internal(_g);
  END LOOP;

  DELETE FROM public.dive_registers WHERE created_by = _uid AND status <> 'chiuso';
  UPDATE public.dive_registers SET session_id = NULL
    WHERE status = 'chiuso' AND session_id IN (SELECT id FROM public.sessions WHERE creator_id = _uid);
  UPDATE public.dive_registers SET event_id = NULL
    WHERE status = 'chiuso' AND event_id IN (SELECT id FROM public.events WHERE creator_id = _uid);

  UPDATE public.dive_logs SET notes = NULL WHERE user_id = _uid;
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

  DELETE FROM public.events WHERE creator_id = _uid;
  DELETE FROM public.courses WHERE creator_id = _uid;

  DELETE FROM auth.users WHERE id = _uid;
END;
$function$;

-- dive_logs_guard_closed_register()  [plpgsql, changed on staging]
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

-- dive_register_participant_depth_to_log()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.dive_register_participant_depth_to_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.dive_log_id IS NOT NULL THEN
    UPDATE public.dive_logs l
    SET reached_depth_m = COALESCE(
          NEW.reached_depth_m,
          (SELECT r.max_depth_m FROM public.dive_registers r WHERE r.id = NEW.register_id)
        ),
        updated_at = now()
    WHERE l.id = NEW.dive_log_id
      AND l.verification_status <> 'verified'
      AND NOT EXISTS (SELECT 1 FROM public.dive_log_signatures s WHERE s.dive_log_id = l.id);
  END IF;
  RETURN NEW;
END;
$function$;

-- dive_registers_before_update()  [plpgsql, changed on staging]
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

-- dive_registers_propagate_to_logs()  [plpgsql, changed on staging]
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
      reached_depth_m = COALESCE(p.reached_depth_m, l.reached_depth_m, NEW.max_depth_m),
      instructor_label = COALESCE(NULLIF(l.instructor_label, ''), _instructor),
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

-- enqueue_push_for_message()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.enqueue_push_for_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      and cp.user_id <> new.sender_id;
  exception when others then
    raise warning 'push enqueue failed for message %: %', new.id, sqlerrm;
  end;
  return new;
end $function$;

-- enqueue_push_for_notification()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.enqueue_push_for_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  begin
    perform pgmq.send('push_notifications', jsonb_build_object(
      'kind',            'notification',
      'notification_id', new.id,
      'user_id',         new.user_id,
      'type',            new.type,
      'title',           new.title,
      'body',            new.message,
      'route',           public.notification_route(new.type::text, coalesce(new.metadata, '{}'::jsonb))
    ));
  exception when others then
    raise warning 'push enqueue failed for notification %: %', new.id, sqlerrm;
  end;
  return new;
end $function$;

-- ensure_profile()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.ensure_profile()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _u record;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _uid) THEN
    -- Still make sure a default role exists for legacy/incomplete accounts.
    INSERT INTO public.user_roles (user_id, role)
    SELECT _uid, 'regular'
    WHERE NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _uid);
    RETURN;
  END IF;

  SELECT id, email, raw_user_meta_data
    INTO _u
    FROM auth.users
   WHERE id = _uid;

  IF _u.id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.profiles (user_id, name, last_name, birth_date, email, avatar_url, preferred_language)
  VALUES (
    _uid,
    COALESCE(
      NULLIF(_u.raw_user_meta_data ->> 'name', ''),
      NULLIF(_u.raw_user_meta_data ->> 'full_name', ''),
      split_part(_u.email, '@', 1)
    ),
    NULLIF(_u.raw_user_meta_data ->> 'last_name', ''),
    CASE
      WHEN NULLIF(_u.raw_user_meta_data ->> 'birth_date', '') IS NOT NULL
      THEN (_u.raw_user_meta_data ->> 'birth_date')::date
      ELSE NULL
    END,
    _u.email,
    NULLIF(_u.raw_user_meta_data ->> 'avatar_url', ''),
    CASE WHEN _u.raw_user_meta_data ->> 'preferred_language' IN ('it','en')
         THEN _u.raw_user_meta_data ->> 'preferred_language' ELSE 'it' END
  )
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  SELECT _uid, 'regular'
  WHERE NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _uid);
END;
$function$;

-- guard_client_notification()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.guard_client_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
$function$;

-- handle_new_user()  [plpgsql, changed on staging]
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Create profile
  INSERT INTO public.profiles (user_id, name, last_name, birth_date, email, avatar_url, preferred_language)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'name', NEW.raw_user_meta_data ->> 'full_name', split_part(NEW.email, '@', 1)),
    NULLIF(NEW.raw_user_meta_data ->> 'last_name', ''),
    CASE
      WHEN NULLIF(NEW.raw_user_meta_data ->> 'birth_date', '') IS NOT NULL
      THEN (NEW.raw_user_meta_data ->> 'birth_date')::date
      ELSE NULL
    END,
    NEW.email,
    NEW.raw_user_meta_data ->> 'avatar_url',
    CASE WHEN NEW.raw_user_meta_data ->> 'preferred_language' IN ('it','en')
         THEN NEW.raw_user_meta_data ->> 'preferred_language' ELSE 'it' END
  );

  -- Assign default role
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'regular');

  RETURN NEW;
END;
$function$;

-- limit_training_shares()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.limit_training_shares()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (SELECT count(*) FROM public.training_shares
      WHERE author_id = NEW.author_id AND created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'training_share_limit' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END
$function$;

-- notify_admins_group_verification_request()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.notify_admins_group_verification_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.verification_requested
     AND NOT COALESCE(OLD.verification_requested, false)
     AND NOT COALESCE(NEW.verified, false) THEN
    INSERT INTO public.notifications (user_id, type, title, message, metadata)
    SELECT DISTINCT ur.user_id,
           'group_verification_request'::public.notification_type,
           CASE WHEN p.preferred_language = 'en' THEN 'Verification request' ELSE 'Richiesta di verifica' END,
           NEW.name,
           jsonb_build_object('group_id', NEW.id, 'group_name', NEW.name)
    FROM public.user_roles ur
    LEFT JOIN public.profiles p ON p.user_id = ur.user_id
    WHERE ur.role = 'admin';
  END IF;
  RETURN NEW;
END;
$function$;

-- notify_group_join()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.notify_group_join()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _group_name text;
  _creator uuid;
  _joiner_name text;
BEGIN
  -- Only a user joining as a member. The creator's own admin row (inserted at
  -- group creation) and role changes are not joins.
  IF NEW.role <> 'member' OR NEW.status NOT IN ('pending', 'approved') THEN
    RETURN NEW;
  END IF;

  -- Best-effort: a notification problem must never block the join itself.
  BEGIN
    SELECT name, created_by INTO _group_name, _creator
    FROM public.groups WHERE id = NEW.group_id;

    IF _creator IS NULL OR _creator = NEW.user_id THEN
      RETURN NEW;
    END IF;

    SELECT nullif(trim(coalesce(name, '')), '') INTO _joiner_name
    FROM public.profiles WHERE user_id = NEW.user_id;

    INSERT INTO public.notifications (user_id, type, title, message, metadata)
    SELECT
      r.user_id,
      (CASE WHEN NEW.status = 'pending' THEN 'group_join_request'
            ELSE 'group_member_joined' END)::public.notification_type,
      CASE
        WHEN NEW.status = 'pending' AND r.lang = 'en' THEN 'New join request'
        WHEN NEW.status = 'pending'                   THEN 'Nuova richiesta di adesione'
        WHEN r.lang = 'en'                            THEN 'New group member'
        ELSE                                               'Nuovo membro nel gruppo'
      END,
      CASE
        WHEN NEW.status = 'pending' AND r.lang = 'en'
          THEN format('%s asked to join "%s"', coalesce(_joiner_name, 'Someone'), _group_name)
        WHEN NEW.status = 'pending'
          THEN format('%s ha chiesto di unirsi a "%s"', coalesce(_joiner_name, 'Un utente'), _group_name)
        WHEN r.lang = 'en'
          THEN format('%s joined "%s"', coalesce(_joiner_name, 'Someone'), _group_name)
        ELSE format('%s fa ora parte di "%s"', coalesce(_joiner_name, 'Un utente'), _group_name)
      END,
      jsonb_strip_nulls(jsonb_build_object(
        'group_id',   NEW.group_id,
        'group_name', _group_name,
        'user_id',    NEW.user_id,
        'user_name',  _joiner_name
      ))
    FROM (
      SELECT u.user_id, coalesce(p.preferred_language, 'it') AS lang
      FROM (
        SELECT gm.user_id
        FROM public.group_members gm
        WHERE gm.group_id = NEW.group_id
          AND gm.role IN ('owner', 'admin')
          AND gm.status = 'approved'
        UNION
        SELECT _creator
      ) u
      LEFT JOIN public.profiles p ON p.user_id = u.user_id
      WHERE u.user_id IS NOT NULL
        AND u.user_id <> NEW.user_id
    ) r;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'group join notification failed for member %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$function$;

-- notify_training_shared()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.notify_training_shared()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _group_name text;
  _author_name text;
BEGIN
  BEGIN
    SELECT name INTO _group_name FROM public.groups WHERE id = NEW.group_id;
    SELECT nullif(trim(coalesce(name, '')), '') INTO _author_name
    FROM public.profiles WHERE user_id = NEW.author_id;

    INSERT INTO public.notifications (user_id, type, title, message, metadata)
    SELECT
      gm.user_id,
      'training_shared'::public.notification_type,
      CASE WHEN coalesce(p.preferred_language, 'it') = 'en' THEN 'New training shared'
           ELSE 'Nuovo allenamento condiviso' END,
      CASE WHEN coalesce(p.preferred_language, 'it') = 'en'
           THEN format('%s shared "%s" in "%s"', coalesce(_author_name, 'Someone'), NEW.title, _group_name)
           ELSE format('%s ha condiviso "%s" in "%s"', coalesce(_author_name, 'Un utente'), NEW.title, _group_name) END,
      jsonb_strip_nulls(jsonb_build_object(
        'share_id',    NEW.id,
        'share_title', NEW.title,
        'group_id',    NEW.group_id,
        'group_name',  _group_name,
        'user_id',     NEW.author_id,
        'user_name',   _author_name
      ))
    FROM public.group_members gm
    LEFT JOIN public.profiles p ON p.user_id = gm.user_id
    WHERE gm.group_id = NEW.group_id
      AND gm.status = 'approved'
      AND gm.user_id <> NEW.author_id;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'notify_training_shared failed: %', SQLERRM;
  END;
  RETURN NEW;
END
$function$;

-- protect_group_verified()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.protect_group_verified()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::app_role) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.verified := false;
  ELSE
    NEW.verified := OLD.verified;
  END IF;
  RETURN NEW;
END;
$function$;

-- register_push_token(p_token text, p_platform text, p_device_id text, p_locale text, p_app_version text)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text, p_device_id text DEFAULT NULL::text, p_locale text DEFAULT NULL::text, p_app_version text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_platform not in ('ios','android','web') then
    raise exception 'invalid_platform';
  end if;

  insert into public.device_push_tokens (user_id, token, platform, device_id, locale, app_version)
  values (auth.uid(), p_token, p_platform, p_device_id, p_locale, p_app_version)
  on conflict (token) do update
    set user_id      = auth.uid(),
        platform     = excluded.platform,
        device_id    = excluded.device_id,
        locale       = excluded.locale,
        app_version  = excluded.app_version,
        revoked_at   = null,
        last_seen_at = now();
end $function$;

-- revoke_push_token(p_token text)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.revoke_push_token(p_token text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.device_push_tokens
  set revoked_at = now()
  where token = p_token
    and user_id = auth.uid();
end $function$;

-- search_all(p_text text, p_place text, p_lat double precision, p_lon double precision, p_radius_km double precision, p_kinds text[], p_group_types text[], p_environments text[], p_from date, p_to date, p_detect_place boolean, p_limit integer)  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.search_all(p_text text DEFAULT NULL::text, p_place text DEFAULT NULL::text, p_lat double precision DEFAULT NULL::double precision, p_lon double precision DEFAULT NULL::double precision, p_radius_km double precision DEFAULT 30, p_kinds text[] DEFAULT NULL::text[], p_group_types text[] DEFAULT NULL::text[], p_environments text[] DEFAULT NULL::text[], p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_detect_place boolean DEFAULT true, p_limit integer DEFAULT 5)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_full text := public.search_norm(p_text);
  v_rest text := public.search_norm(p_text);
  v_place_n text := NULL;
  v_lat double precision := NULL;
  v_lon double precision := NULL;
  v_source text := NULL;
  v_label text := NULL;
  v_resolved boolean := false;
  v_radius double precision := greatest(1, least(coalesce(p_radius_km, 30), 500));
  v_limit integer := greatest(1, least(coalesce(p_limit, 5), 50));
  v_kinds text[] := CASE WHEN cardinality(p_kinds) > 0 THEN p_kinds END;
  v_gtypes text[] := CASE WHEN cardinality(p_group_types) > 0 THEN p_group_types END;
  v_envs text[] := CASE WHEN cardinality(p_environments) > 0 THEN p_environments END;
  v_words text[];
  v_full_words text[];
  v_rest_words text[];
  v_try text;
  v_l text;
  v_la double precision;
  v_lo double precision;
  v_rank integer;
  v_out jsonb;
BEGIN
  IF p_lat IS NOT NULL AND p_lon IS NOT NULL THEN
    v_source := 'me';
    v_lat := p_lat;
    v_lon := p_lon;
    v_resolved := true;
  ELSIF public.search_norm(p_place) <> '' THEN
    v_source := 'explicit';
    v_place_n := public.search_norm(p_place);
    v_label := btrim(p_place);
    SELECT r.label, r.latitude, r.longitude INTO v_l, v_la, v_lo
      FROM public.search_resolve_place(p_place, true) r;
    IF FOUND AND v_la IS NOT NULL THEN
      v_lat := v_la;
      v_lon := v_lo;
      v_label := v_l;
      v_resolved := true;
    END IF;
  ELSIF p_detect_place AND v_full <> '' THEN
    -- The whole text, then its last two words, its last word, its first two, its first.
    v_words := string_to_array(v_full, ' ');
    FOREACH v_try IN ARRAY ARRAY[
      v_full,
      CASE WHEN cardinality(v_words) > 2 THEN array_to_string(v_words[cardinality(v_words) - 1:], ' ') END,
      CASE WHEN cardinality(v_words) > 1 THEN v_words[cardinality(v_words)] END,
      CASE WHEN cardinality(v_words) > 2 THEN array_to_string(v_words[1:2], ' ') END,
      CASE WHEN cardinality(v_words) > 1 THEN v_words[1] END
    ] LOOP
      CONTINUE WHEN v_try IS NULL OR length(v_try) < 3;
      SELECT r.label, r.latitude, r.longitude, r.match_rank INTO v_l, v_la, v_lo, v_rank
        FROM public.search_resolve_place(v_try, false) r;
      IF FOUND AND v_la IS NOT NULL AND v_rank <= 2 THEN
        v_source := 'implicit';
        v_place_n := v_try;
        v_label := v_l;
        v_lat := v_la;
        v_lon := v_lo;
        v_resolved := true;
        v_rest := btrim(regexp_replace(' ' || v_full || ' ', ' ' || v_try || ' ', ' '));
        EXIT;
      END IF;
    END LOOP;
  END IF;

  -- Words shorter than 3 letters ("GE" in "Portofino, GE") are ignored, unless
  -- the query has nothing else to go on.
  v_full_words := ARRAY(SELECT w FROM unnest(string_to_array(nullif(v_full, ''), ' ')) w WHERE length(w) >= 3);
  IF cardinality(v_full_words) = 0 AND v_full <> '' AND v_source IS NULL THEN
    v_full_words := string_to_array(v_full, ' ');
  END IF;
  v_rest_words := ARRAY(SELECT w FROM unnest(string_to_array(nullif(v_rest, ''), ' ')) w WHERE length(w) >= 3);
  IF cardinality(v_rest_words) = 0 AND v_rest <> '' AND v_source IS NULL THEN
    v_rest_words := string_to_array(v_rest, ' ');
  END IF;

  -- Nothing to search for.
  IF cardinality(v_full_words) = 0 AND v_source IS NULL AND v_kinds IS NULL AND v_gtypes IS NULL
     AND v_envs IS NULL AND p_from IS NULL AND p_to IS NULL THEN
    RETURN jsonb_build_object('place', NULL, 'counts', '{}'::jsonb, 'results', '[]'::jsonb);
  END IF;

  WITH items AS (
    SELECT 'session'::text AS kind, s.id, s.title, sp.location, sp.name AS spot_name,
           sp.latitude::float8 AS lat, sp.longitude::float8 AS lon,
           s.date_time AS starts_at, NULL::date AS start_date, NULL::date AS end_date,
           sp.environment_type AS environment, NULL::text AS group_type, s.session_type AS subtype,
           s.level, NULL::uuid AS user_id, NULL::text AS avatar_url, NULL::boolean AS verified,
           public.search_norm(s.title) AS name_n,
           public.search_norm(concat_ws(' ', s.title, sp.name, sp.location)) AS hay,
           public.search_norm(concat_ws(' ', sp.name, sp.location)) AS loc_n
      FROM public.sessions s LEFT JOIN public.spots sp ON sp.id = s.spot_id
      WHERE s.status = 'active' AND s.date_time >= now()
    UNION ALL
    SELECT 'event', e.id, e.title, e.location, NULL,
           e.latitude::float8, e.longitude::float8,
           NULL, e.start_date, e.end_date, NULL, NULL, e.event_type, NULL, NULL, NULL, NULL,
           public.search_norm(e.title),
           public.search_norm(concat_ws(' ', e.title, e.location)),
           public.search_norm(e.location)
      FROM public.events e
      WHERE e.status = 'active' AND coalesce(e.end_date, e.start_date) >= current_date
    UNION ALL
    SELECT 'course', c.id, c.title, c.location, NULL,
           c.latitude::float8, c.longitude::float8,
           NULL, c.start_date, c.end_date, NULL, NULL, c.course_type, NULL, NULL, NULL, NULL,
           public.search_norm(c.title),
           public.search_norm(concat_ws(' ', c.title, c.location)),
           public.search_norm(c.location)
      FROM public.courses c
      WHERE c.status = 'active' AND coalesce(c.end_date, c.start_date) >= current_date
    UNION ALL
    SELECT 'group', g.id, g.name, g.location, NULL,
           g.latitude::float8, g.longitude::float8,
           NULL, NULL, NULL, NULL, g.group_type, g.activity_type, NULL, NULL, g.avatar_url, g.verified,
           public.search_norm(g.name),
           public.search_norm(concat_ws(' ', g.name, g.location)),
           public.search_norm(g.location)
      FROM public.groups g
      WHERE g.is_public
    UNION ALL
    SELECT 'spot', sp.id, sp.name, sp.location, NULL,
           sp.latitude::float8, sp.longitude::float8,
           NULL, NULL, NULL, sp.environment_type, NULL, NULL, NULL, NULL, sp.cover_image_url, NULL,
           public.search_norm(sp.name),
           public.search_norm(concat_ws(' ', sp.name, sp.location)),
           public.search_norm(sp.location)
      FROM public.spots sp
    UNION ALL
    SELECT 'person', p.id, concat_ws(' ', p.name, p.last_name), NULL, NULL,
           NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, p.user_id, p.avatar_url, NULL,
           public.search_norm(concat_ws(' ', p.name, p.last_name)),
           public.search_norm(concat_ws(' ', p.name, p.last_name)),
           ''
      FROM public.profiles p
      WHERE p.search_visibility AND v_full <> ''
  ),
  filtered AS (
    SELECT i.*,
           public.search_distance_km(v_lat, v_lon, i.lat, i.lon) AS dist
      FROM items i
      WHERE (v_kinds IS NULL OR i.kind = ANY (v_kinds))
        AND (i.kind <> 'group' OR v_gtypes IS NULL OR i.group_type = ANY (v_gtypes))
        AND (i.kind NOT IN ('session', 'spot') OR v_envs IS NULL OR i.environment = ANY (v_envs))
        AND (i.kind <> 'session' OR (
              (p_from IS NULL OR (i.starts_at AT TIME ZONE 'Europe/Rome')::date >= p_from)
          AND (p_to IS NULL OR (i.starts_at AT TIME ZONE 'Europe/Rome')::date <= p_to)))
        AND (i.kind NOT IN ('event', 'course') OR (
              (p_to IS NULL OR i.start_date <= p_to)
          AND (p_from IS NULL OR coalesce(i.end_date, i.start_date) >= p_from)))
  ),
  matched AS (
    SELECT f.*,
      -- every word of the text appears (as a word start, or spelled close enough)
      NOT EXISTS (
        SELECT 1 FROM unnest(v_rest_words) w
        WHERE NOT ((' ' || f.hay) LIKE ('% ' || w || '%')
                   OR (length(w) >= 4 AND word_similarity(w, f.hay) >= 0.6))
      ) AS rest_ok,
      cardinality(v_full_words) > 0 AND NOT EXISTS (
        SELECT 1 FROM unnest(v_full_words) w
        WHERE NOT ((' ' || f.hay) LIKE ('% ' || w || '%')
                   OR (length(w) >= 4 AND word_similarity(w, f.hay) >= 0.6))
      ) AS full_ok,
      -- within the radius, or the location names the place (groups have no
      -- coordinates yet); for a place we could not locate, any mention counts
      (f.dist IS NOT NULL AND f.dist <= v_radius)
        OR (v_place_n IS NOT NULL AND
            (' ' || CASE WHEN v_resolved THEN f.loc_n ELSE f.hay END || ' ') LIKE ('% ' || v_place_n || ' %')) AS place_ok
    FROM filtered f
  ),
  scored AS (
    SELECT m.*,
      CASE
        WHEN q.t = '' THEN 0
        WHEN m.name_n = q.t THEN 4
        WHEN m.name_n LIKE (q.t || '%') THEN 3
        WHEN (' ' || m.name_n) LIKE ('% ' || q.t || '%') THEN 2.5
        ELSE 1
      END + CASE WHEN q.t = '' THEN 0 ELSE word_similarity(q.t, m.name_n) END AS score
    FROM matched m
    CROSS JOIN LATERAL (SELECT array_to_string(
      CASE WHEN v_source = 'implicit' AND NOT m.place_ok THEN v_full_words ELSE v_rest_words END, ' ') AS t) q
    WHERE CASE
      WHEN v_source = 'implicit' THEN (m.place_ok AND m.rest_ok) OR m.full_ok
      WHEN v_source IS NOT NULL THEN m.place_ok AND m.rest_ok
      ELSE m.rest_ok
    END
    AND (m.kind <> 'person' OR cardinality(v_rest_words) > 0 OR (v_source = 'implicit' AND m.full_ok))
  ),
  ranked AS (
    SELECT s.*,
      count(*) OVER (PARTITION BY s.kind) AS total,
      row_number() OVER (
        PARTITION BY s.kind
        ORDER BY
          CASE WHEN v_source = 'implicit' AND s.score >= 3 THEN 0 ELSE 1 END,
          CASE WHEN v_lat IS NOT NULL THEN s.dist END ASC NULLS LAST,
          CASE WHEN v_lat IS NULL THEN s.score END DESC NULLS LAST,
          coalesce(s.starts_at, s.start_date::timestamptz) ASC NULLS LAST,
          s.title
      ) AS rn
    FROM scored s
  )
  SELECT jsonb_build_object(
    'place', CASE WHEN v_source IS NULL THEN NULL ELSE jsonb_build_object(
      'source', v_source, 'label', v_label, 'resolved', v_resolved,
      'latitude', v_lat, 'longitude', v_lon, 'radius_km', v_radius, 'consumed', v_place_n) END,
    'counts', coalesce((SELECT jsonb_object_agg(c.kind, c.total)
                          FROM (SELECT DISTINCT kind, total FROM ranked) c), '{}'::jsonb),
    'results', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'kind', r.kind, 'id', r.id, 'title', r.title, 'location', r.location,
        'spot_name', r.spot_name, 'latitude', r.lat, 'longitude', r.lon,
        'distance_km', round(r.dist::numeric, 1),
        'starts_at', r.starts_at, 'start_date', r.start_date, 'end_date', r.end_date,
        'environment', r.environment, 'group_type', r.group_type, 'subtype', r.subtype,
        'level', r.level, 'user_id', r.user_id, 'avatar_url', r.avatar_url, 'verified', r.verified)
        ORDER BY r.kind, r.rn)
      FROM ranked r WHERE r.rn <= v_limit), '[]'::jsonb)
  ) INTO v_out;

  RETURN v_out;
END;
$function$;

-- sign_libretti_group(_register_id uuid, _group_id uuid)  [plpgsql, changed on staging]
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

-- sign_participants(_register_id uuid, _participant_ids uuid[])  [plpgsql, changed on staging]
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

-- sync_chat_membership()  [plpgsql, new on staging]
CREATE OR REPLACE FUNCTION public.sync_chat_membership()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- ===========================================================================
-- EXECUTE grants (owner postgres keeps EXECUTE implicitly)
-- ===========================================================================
-- NOTE (2026-12-10): Lovable's migration tool refuses GRANT ... TO PUBLIC, so the
-- grants below list anon, authenticated, service_role without PUBLIC. Trigger
-- functions don't need EXECUTE when triggers fire, and the API roles are granted
-- explicitly, so the app's access is unchanged.

REVOKE ALL ON FUNCTION public.search_norm(p text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_norm(p text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.search_distance_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_distance_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notification_route(p_type text, p_meta jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notification_route(p_type text, p_meta jsonb) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_approved_group_member(_user_id uuid, _group_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_approved_group_member(_user_id uuid, _group_id uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_course_participant(_user_id uuid, _course_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_course_participant(_user_id uuid, _course_id uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_event_participant(_user_id uuid, _event_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_event_participant(_user_id uuid, _event_id uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_session_participant(_user_id uuid, _session_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_session_participant(_user_id uuid, _session_id uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.add_conversation_member(_conversation_id uuid, _user_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_conversation_member(_conversation_id uuid, _user_id uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.delete_push(message_id bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_push(message_id bigint) TO service_role;
REVOKE ALL ON FUNCTION public.read_push_batch(batch_size integer, vt integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_push_batch(batch_size integer, vt integer) TO service_role;
REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.search_resolve_place(p_place text, p_fuzzy boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_resolve_place(p_place text, p_fuzzy boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.training_share_completions(_share_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.training_share_completions(_share_id uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_profile_emails(p_user_ids uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_profile_emails(p_user_ids uuid[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_search_profiles(p_search text, p_offset integer, p_limit integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search_profiles(p_search text, p_offset integer, p_limit integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.archive_push_to_dlq(message_id bigint, payload jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_push_to_dlq(message_id bigint, payload jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.check_client_notification(_s uuid, _r uuid, _type text, _m jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_client_notification(_s uuid, _r uuid, _type text, _m jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.conversations_seed_members() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.conversations_seed_members() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.delete_course_cascade(_course_id uuid) FROM PUBLIC, anon, authenticated;  -- prod ACL kept (staging also grants PUBLIC, anon)
GRANT EXECUTE ON FUNCTION public.delete_course_cascade(_course_id uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.delete_event_cascade(_event_id uuid) FROM PUBLIC, anon, authenticated;  -- prod ACL kept (staging also grants PUBLIC, anon)
GRANT EXECUTE ON FUNCTION public.delete_event_cascade(_event_id uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.delete_group_cascade(_group_id uuid) FROM PUBLIC, anon, authenticated;  -- prod ACL kept (staging also grants PUBLIC, anon)
GRANT EXECUTE ON FUNCTION public.delete_group_cascade(_group_id uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.delete_group_internal(_group_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_group_internal(_group_id uuid) TO service_role;
REVOKE ALL ON FUNCTION public.delete_own_spot(_spot_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_own_spot(_spot_id uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.delete_session_cascade(_session_id uuid) FROM PUBLIC, anon, authenticated;  -- prod ACL kept (staging also grants PUBLIC, anon)
GRANT EXECUTE ON FUNCTION public.delete_session_cascade(_session_id uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.delete_user_account(_uid uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_account(_uid uuid) TO service_role;
REVOKE ALL ON FUNCTION public.dive_logs_guard_closed_register() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dive_logs_guard_closed_register() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dive_register_participant_depth_to_log() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dive_register_participant_depth_to_log() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dive_registers_before_update() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dive_registers_before_update() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dive_registers_propagate_to_logs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dive_registers_propagate_to_logs() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.enqueue_push_for_message() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_push_for_message() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.enqueue_push_for_notification() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_push_for_notification() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ensure_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_profile() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_client_notification() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_client_notification() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.limit_training_shares() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.limit_training_shares() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_admins_group_verification_request() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_admins_group_verification_request() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_group_join() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_group_join() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_training_shared() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_training_shared() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.protect_group_verified() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.protect_group_verified() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.register_push_token(p_token text, p_platform text, p_device_id text, p_locale text, p_app_version text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_push_token(p_token text, p_platform text, p_device_id text, p_locale text, p_app_version text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.revoke_push_token(p_token text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_push_token(p_token text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.search_all(p_text text, p_place text, p_lat double precision, p_lon double precision, p_radius_km double precision, p_kinds text[], p_group_types text[], p_environments text[], p_from date, p_to date, p_detect_place boolean, p_limit integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_all(p_text text, p_place text, p_lat double precision, p_lon double precision, p_radius_km double precision, p_kinds text[], p_group_types text[], p_environments text[], p_from date, p_to date, p_detect_place boolean, p_limit integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.sign_libretti_group(_register_id uuid, _group_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sign_libretti_group(_register_id uuid, _group_id uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sign_participants(_register_id uuid, _participant_ids uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sign_participants(_register_id uuid, _participant_ids uuid[]) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sync_chat_membership() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_chat_membership() TO anon, authenticated, service_role;

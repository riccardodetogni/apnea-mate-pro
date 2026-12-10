-- Prod catch-up 2026-12, part 3b: remaining PL/pgSQL functions + their EXECUTE grants.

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

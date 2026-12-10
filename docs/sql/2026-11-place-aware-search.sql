-- 2026-11 Place-aware Community search (branch feature/place-aware-search)
-- Apply on STAGING via Lovable chat as a migration, exactly as written.
-- Additive only: the pg_trgm extension plus four new functions; no table changes.
-- Tested against staging data inside begin/rollback, as an authenticated user.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- Lower-case, accent-free, punctuation-free text for matching
-- ("Isola d'Elba" -> "isola d elba", "Città" -> "citta").
CREATE OR REPLACE FUNCTION public.search_norm(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT btrim(regexp_replace(
    lower(translate(coalesce(p, ''),
      'ÀÁÂÃÄÅàáâãäåÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖòóôõöÙÚÛÜùúûüÑñÇç',
      'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCc')),
    '[^a-z0-9]+', ' ', 'g'))
$$;

-- Great-circle distance in km (NULL when a coordinate is missing).
CREATE OR REPLACE FUNCTION public.search_distance_km(
  lat1 double precision, lon1 double precision,
  lat2 double precision, lon2 double precision)
RETURNS double precision
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN lat1 IS NULL OR lon1 IS NULL OR lat2 IS NULL OR lon2 IS NULL THEN NULL
    ELSE 12742 * asin(least(1, sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2)
      + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2))))
  END
$$;

-- Turns a place name into coordinates using only our own data: spot names and
-- the "City, Region" locations saved on spots, events, courses and groups.
-- match_rank: 1 = a spot with that exact name, or a location that starts with it
--             2 = a later part of a location ("Via San Nicolò, Camogli, Genova")
--             3 = a whole word of a spot name ("Mergozzo" -> "Lago di Mergozzo")
--             4 = close spelling ("Portofno"), only when p_fuzzy
-- The coordinates are the median of the best-ranked matches, so one badly
-- placed pin does not drag the centre away.
CREATE OR REPLACE FUNCTION public.search_resolve_place(p_place text, p_fuzzy boolean DEFAULT true)
RETURNS TABLE(label text, latitude double precision, longitude double precision, match_rank integer, match_count integer)
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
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
$$;

-- One call for the whole search panel. The app parses the query and passes:
--   p_text          words to match against names and locations
--   p_place         a place the user named ("vicino a Genova")
--   p_lat / p_lon   the user's position ("vicino a me"); wins over p_place
--   p_radius_km     search radius around the place
--   p_kinds         session | event | course | group | spot | person (NULL = all)
--   p_group_types   school | diving_center | community
--   p_environments  sea | lake | pool | deep_pool (applies to spots and sessions)
--   p_from / p_to   date range (applies to sessions, events and courses)
--   p_detect_place  when no place was named, try reading the text as one ("corsi Livorno")
-- Returns { place, counts: {kind: total}, results: [...] } with at most p_limit rows per kind.
CREATE OR REPLACE FUNCTION public.search_all(
  p_text text DEFAULT NULL,
  p_place text DEFAULT NULL,
  p_lat double precision DEFAULT NULL,
  p_lon double precision DEFAULT NULL,
  p_radius_km double precision DEFAULT 30,
  p_kinds text[] DEFAULT NULL,
  p_group_types text[] DEFAULT NULL,
  p_environments text[] DEFAULT NULL,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_detect_place boolean DEFAULT true,
  p_limit integer DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public, extensions
AS $$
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
$$;

REVOKE ALL ON FUNCTION public.search_resolve_place(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_resolve_place(text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.search_all(text, text, double precision, double precision, double precision, text[], text[], text[], date, date, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_all(text, text, double precision, double precision, double precision, text[], text[], text[], date, date, boolean, integer) TO authenticated;

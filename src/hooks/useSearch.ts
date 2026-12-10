import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  effectiveKinds,
  parseSearchQuery,
  timeRange,
  type Environment,
  type GroupType,
  type ParsedQuery,
  type SearchKind,
  type TimeIntent,
} from "@/lib/searchQuery";

export interface SearchResultItem {
  kind: SearchKind;
  id: string;
  title: string;
  location: string | null;
  spot_name: string | null;
  latitude: number | null;
  longitude: number | null;
  distance_km: number | null;
  starts_at: string | null;
  start_date: string | null;
  end_date: string | null;
  environment: string | null;
  group_type: string | null;
  subtype: string | null;
  level: string | null;
  user_id: string | null;
  avatar_url: string | null;
  verified: boolean | null;
}

export interface SearchPlace {
  /** me = the device position, explicit = "vicino a X", implicit = read from the text */
  source: "me" | "explicit" | "implicit";
  label: string | null;
  /** false when we found no coordinates for the place and matched its name in text only */
  resolved: boolean;
  latitude: number | null;
  longitude: number | null;
  radius_km: number;
}

export interface SearchResponse {
  place: SearchPlace | null;
  counts: Partial<Record<SearchKind, number>>;
  results: SearchResultItem[];
}

/** One removable piece of how the query was read, shown as a chip. */
export type SearchChip =
  | { id: string; type: "place"; label: string; resolved: boolean }
  | { id: string; type: "near" }
  | { id: string; type: "kind"; kind: SearchKind }
  | { id: string; type: "groupType"; groupType: GroupType }
  | { id: string; type: "env"; environments: Environment[] }
  | { id: string; type: "time"; time: TimeIntent };

export const RADIUS_STEPS_KM = [10, 30, 50, 100, 200];
const DEFAULT_RADIUS_KM = 30;
const LIMIT_PER_KIND = 5;
const LIMIT_SHOW_ALL = 30;

interface UseSearchOptions {
  /** The user's position, for "vicino a me". */
  location?: { latitude: number; longitude: number } | null;
  requestLocation?: () => void;
}

const applyRemovals = (parsed: ParsedQuery, removed: Set<string>): ParsedQuery => {
  const q: ParsedQuery = { ...parsed };
  if (removed.has("place") && q.place) {
    // The place words go back to being ordinary words
    q.text = [q.text, q.place].filter(Boolean).join(" ");
    q.place = null;
  }
  if (removed.has("near")) q.nearMe = false;
  q.kinds = q.kinds.filter((k) => !removed.has(`kind:${k}`));
  q.groupTypes = q.groupTypes.filter((g) => !removed.has(`group:${g}`));
  if (removed.has("env")) q.environments = [];
  if (removed.has("time")) q.time = null;
  return q;
};

const NONE: Set<string> = new Set();

/** Chips removed, "see all" type and distance: valid only for the query they were set on. */
interface Overrides {
  forQuery: string;
  removed: Set<string>;
  focus: SearchKind | null;
  radiusKm: number;
}

const freshOverrides = (forQuery: string): Overrides => ({
  forQuery,
  removed: NONE,
  focus: null,
  radiusKm: DEFAULT_RADIUS_KM,
});

export const useSearch = ({ location = null, requestLocation }: UseSearchOptions = {}) => {
  const [query, setQuery] = useState("");
  const [overrides, setOverrides] = useState<Overrides>(() => freshOverrides(""));
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestId = useRef(0);
  const askedLocation = useRef(false);

  const key = query.trim();
  const current = overrides.forQuery === key;
  const removed = current ? overrides.removed : NONE;
  const focusKind = current ? overrides.focus : null;
  const radiusKm = current ? overrides.radiusKm : DEFAULT_RADIUS_KM;

  const parsed = useMemo(() => applyRemovals(parseSearchQuery(query), removed), [query, removed]);
  const needsLocation = parsed.nearMe && !location;

  const search = useCallback((searchQuery: string) => setQuery(searchQuery), []);

  const updateOverrides = useCallback(
    (change: (o: Overrides) => Partial<Overrides>) =>
      setOverrides((prev) => {
        const base = prev.forQuery === key ? prev : freshOverrides(key);
        return { ...base, ...change(base) };
      }),
    [key],
  );

  // Ask for the position only when the query is about "near me"
  useEffect(() => {
    if (needsLocation && !askedLocation.current) {
      askedLocation.current = true;
      requestLocation?.();
    }
  }, [needsLocation, requestLocation]);

  // Only a "near me" query depends on the position
  const lat = parsed.nearMe ? location?.latitude ?? null : null;
  const lon = parsed.nearMe ? location?.longitude ?? null : null;

  useEffect(() => {
    const id = ++requestId.current;
    if (!query.trim() || needsLocation) {
      setResponse(null);
      setLoading(false);
      return;
    }
    const kinds = focusKind ? [focusKind] : effectiveKinds(parsed);
    const range = parsed.time ? timeRange(parsed.time) : null;
    // Arguments left undefined are omitted, so the function uses its defaults
    const params = {
      p_text: parsed.text || undefined,
      p_place: (!parsed.nearMe && parsed.place) || undefined,
      p_lat: lat ?? undefined,
      p_lon: lon ?? undefined,
      p_radius_km: radiusKm,
      p_kinds: kinds ?? undefined,
      p_group_types: parsed.groupTypes.length ? parsed.groupTypes : undefined,
      p_environments: parsed.environments.length ? parsed.environments : undefined,
      p_from: range?.from,
      p_to: range?.to,
      p_detect_place: !removed.has("place"),
      p_limit: focusKind ? LIMIT_SHOW_ALL : LIMIT_PER_KIND,
    };
    setLoading(true);
    supabase
      .rpc("search_all", params)
      .then(({ data, error }) => {
        // A newer search started meanwhile: drop this answer
        if (id !== requestId.current) return;
        if (error) {
          console.error("Search error:", error);
          setFailed(true);
          setResponse(null);
        } else {
          setFailed(false);
          setResponse((data as unknown as SearchResponse | null) ?? { place: null, counts: {}, results: [] });
        }
        setLoading(false);
      });
  }, [query, parsed, removed, focusKind, radiusKm, lat, lon, needsLocation]);

  const chips = useMemo<SearchChip[]>(() => {
    const out: SearchChip[] = [];
    const place = response?.place;
    if (parsed.nearMe) out.push({ id: "near", type: "near" });
    else if (place && place.source !== "me") {
      out.push({ id: "place", type: "place", label: place.label ?? parsed.place ?? "", resolved: place.resolved });
    }
    const kinds = focusKind ? [focusKind] : parsed.kinds;
    for (const kind of kinds) out.push({ id: focusKind ? "focus" : `kind:${kind}`, type: "kind", kind });
    if (!focusKind) {
      for (const groupType of parsed.groupTypes) out.push({ id: `group:${groupType}`, type: "groupType", groupType });
    }
    if (parsed.environments.length) out.push({ id: "env", type: "env", environments: parsed.environments });
    if (parsed.time) out.push({ id: "time", type: "time", time: parsed.time });
    return out;
  }, [parsed, response, focusKind]);

  const removeChip = useCallback(
    (chipId: string) =>
      updateOverrides((o) =>
        chipId === "focus" ? { focus: null } : { removed: new Set(o.removed).add(chipId) },
      ),
    [updateOverrides],
  );

  const clearFilters = useCallback(
    () =>
      updateOverrides((o) => {
        const next = new Set(o.removed);
        for (const c of chips) next.add(c.id);
        return { removed: next, focus: null };
      }),
    [updateOverrides, chips],
  );

  const showAllOf = useCallback((kind: SearchKind) => updateOverrides(() => ({ focus: kind })), [updateOverrides]);

  const cycleRadius = useCallback(
    () =>
      updateOverrides((o) => ({
        radiusKm: RADIUS_STEPS_KM[(RADIUS_STEPS_KM.indexOf(o.radiusKm) + 1) % RADIUS_STEPS_KM.length],
      })),
    [updateOverrides],
  );

  const nextRadiusKm = RADIUS_STEPS_KM.find((r) => r > radiusKm) ?? null;
  const widenRadius = useCallback(() => {
    if (nextRadiusKm) updateOverrides(() => ({ radiusKm: nextRadiusKm }));
  }, [nextRadiusKm, updateOverrides]);

  const clearSearch = useCallback(() => {
    requestId.current++;
    setQuery("");
    setOverrides(freshOverrides(""));
    setResponse(null);
    setLoading(false);
  }, []);

  const showRadius = parsed.nearMe || (!!response?.place && response.place.resolved && response.place.source !== "me");

  return {
    query,
    search,
    clearSearch,
    loading,
    failed,
    response,
    hasResults: (response?.results.length ?? 0) > 0,
    chips,
    removeChip,
    clearFilters,
    focusKind,
    showAllOf,
    radiusKm,
    showRadius,
    cycleRadius,
    nextRadiusKm,
    widenRadius,
    needsLocation,
    retryLocation: requestLocation,
  };
};

export type SearchState = ReturnType<typeof useSearch>;

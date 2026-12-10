import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { BottomNav } from "@/components/layout/BottomNav";
import SpotFiltersSheet, { SpotFilters } from "@/components/spots/SpotFiltersSheet";
import MapItemBubble from "@/components/spots/MapItemBubble";
import { useSpots, SpotSession } from "@/hooks/useSpots";
import { useSpotFavorites } from "@/hooks/useSpotFavorites";
import { useEvents } from "@/hooks/useEvents";
import { useCourses } from "@/hooks/useCourses";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2, Search, SlidersHorizontal, Heart, Plus, X } from "lucide-react";
import { t } from "@/lib/i18n";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import SpotMap, { SelectedMapItem } from "@/components/spots/SpotMap";
import { localISODate } from "@/lib/format";

/**
 * One choice of what the map shows. It used to be two rows of look-alike chips
 * mixed together ("All/Favourites" single choice + "Spot/Events/Courses"
 * toggles, four of them green at start), and "Favourites" left events and
 * courses on the map, so it looked like it did nothing.
 */
type MapView = "all" | "spots" | "events" | "courses" | "favorites";

// Remembered for the app session, like the map position (SpotMap lastView).
let lastMapView: MapView = "all";

const initialFilters: SpotFilters = {
  activities: [],
  levels: [],
  dateFrom: undefined,
  dateTo: undefined,
};

// Text-only chips (plus the heart) so all five fit on a phone without scrolling.
const VIEW_OPTIONS: { id: MapView; label: Parameters<typeof t>[0]; icon?: React.ReactNode }[] = [
  { id: "all", label: "mapViewAll" },
  { id: "spots", label: "navSpot" },
  { id: "events", label: "mapEvents" },
  { id: "courses", label: "mapCourses" },
  { id: "favorites", label: "filterFavorites", icon: <Heart className="w-3.5 h-3.5" /> },
];

// Normalize a string for accent-insensitive matching.
function norm(s: string | null | undefined): string {
  return (s ?? "")
    .toString()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

const REGEX_META = /[.*+?^${}()|[\]\\]/;

// Match `query` against any of the provided text fields.
// - Safe queries (only letters/digits/spaces) → AND across tokens, OR across fields.
// - Queries containing regex metacharacters → try as case-insensitive regex,
//   fall back to substring match on parse errors.
function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = query.trim();
  if (!q) return true;
  const haystack = fields.map(norm);

  if (REGEX_META.test(q)) {
    try {
      const re = new RegExp(q, "i");
      return haystack.some((h) => re.test(h));
    } catch {
      // fall through to token match
    }
  }

  const tokens = norm(q).split(/\s+/).filter(Boolean);
  return tokens.every((tok) => haystack.some((h) => h.includes(tok)));
}

// Map session_type filter values to spot environment_type values.
const SESSION_TO_ENV: Record<string, string> = {
  sea_trip: "sea",
  pool_session: "pool",
  deep_pool_session: "deep_pool",
  lake_trip: "lake",
  spearfishing: "sea",
};

function spotMatchesFilters(
  spotEnvType: string,
  sessions: SpotSession[] | undefined,
  filters: SpotFilters,
): boolean {
  const hasLevel = filters.levels.length > 0;
  const hasDate = !!filters.dateFrom || !!filters.dateTo;
  const hasActivity = filters.activities.length > 0;

  // Activity-only filtering: also accept spot environment_type matches.
  if (hasActivity && !hasLevel && !hasDate) {
    const envMatches = filters.activities.some(
      (a) => SESSION_TO_ENV[a] === spotEnvType,
    );
    if (envMatches) return true;
  }

  // Level/date constraints (and combined filters) require a matching future session.
  if (!sessions || sessions.length === 0) return false;

  return sessions.some((s) => {
    const activityMatch =
      !hasActivity || filters.activities.includes(s.session_type);
    const levelMatch = !hasLevel || filters.levels.includes(s.level);
    const dateMatch =
      (!filters.dateFrom || s.date_time >= filters.dateFrom) &&
      (!filters.dateTo || s.date_time <= filters.dateTo);
    return activityMatch && levelMatch && dateMatch;
  });
}

const hasActiveFilters = (f: SpotFilters) =>
  f.activities.length > 0 || f.levels.length > 0 || !!f.dateFrom || !!f.dateTo;

/** Activity and level describe sessions: events and courses can't match them. */
const hasSessionOnlyFilters = (f: SpotFilters) => f.activities.length > 0 || f.levels.length > 0;

const activeFilterCount = (f: SpotFilters) =>
  f.activities.length + f.levels.length + (f.dateFrom || f.dateTo ? 1 : 0);

/** Multi-day events/courses match when their [start, end] overlaps the chosen dates. */
function datesOverlap(start: string, end: string | null | undefined, f: SpotFilters): boolean {
  const from = f.dateFrom ? localISODate(new Date(f.dateFrom)) : null;
  const to = f.dateTo ? localISODate(new Date(f.dateTo)) : null;
  const last = end || start;
  return (!from || last >= from) && (!to || start <= to);
}

const Spots = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { spots, spotSessions, loading, error } = useSpots();
  const { favoriteIds, toggleFavorite, isFavorite } = useSpotFavorites();
  const { events, hasMore: hasMoreEvents, loadAll: loadAllEvents } = useEvents();
  const { courses, hasMore: hasMoreCourses, loadAll: loadAllCourses } = useCourses();

  // Map markers need the complete lists
  useEffect(() => {
    if (hasMoreEvents) loadAllEvents();
  }, [hasMoreEvents, loadAllEvents]);
  useEffect(() => {
    if (hasMoreCourses) loadAllCourses();
  }, [hasMoreCourses, loadAllCourses]);

  const [selected, setSelected] = useState<SelectedMapItem | undefined>();
  const [searchQuery, setSearchQuery] = useState("");
  // The settled query: the map zooms to the results once typing pauses.
  const [settledQuery, setSettledQuery] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setSettledQuery(searchQuery.trim()), 500);
    return () => clearTimeout(id);
  }, [searchQuery]);
  const [view, setView] = useState<MapView>(lastMapView);
  const [showFiltersSheet, setShowFiltersSheet] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState<SpotFilters>(initialFilters);

  const showSpots = view === "all" || view === "spots" || view === "favorites";
  const showEvents = view === "all" || view === "events";
  const showCourses = view === "all" || view === "courses";

  // Zoom the map to whatever is left after any change of view, filters or search.
  // Before, only a search moved the map, so filtered pins were often off screen.
  const filterSignature = JSON.stringify([view, advancedFilters, settledQuery]);
  const [fitNonce, setFitNonce] = useState(0);
  const firstSignatureRef = useRef(true);
  useEffect(() => {
    if (firstSignatureRef.current) {
      firstSignatureRef.current = false;
      return;
    }
    setFitNonce((n) => n + 1);
  }, [filterSignature]);

  const filteredSpots = useMemo(() => {
    if (!showSpots) return [];
    let result = spots;

    if (view === "favorites") {
      result = result.filter((spot) => favoriteIds.includes(spot.id));
    }

    if (hasActiveFilters(advancedFilters)) {
      result = result.filter((spot) =>
        spotMatchesFilters(spot.environment_type, spotSessions[spot.id], advancedFilters)
      );
    }

    if (searchQuery.trim()) {
      result = result.filter((spot) =>
        matchesQuery(searchQuery, spot.name, spot.location),
      );
    }

    return result;
  }, [spots, showSpots, view, advancedFilters, searchQuery, favoriteIds, spotSessions]);

  // The filters sheet used to change spots only, leaving every event and course pinned.
  const filteredEvents = useMemo(() => {
    if (!showEvents || hasSessionOnlyFilters(advancedFilters)) return [];
    return events.filter(
      (e) =>
        datesOverlap(e.start_date, e.end_date, advancedFilters) &&
        matchesQuery(searchQuery, e.title, e.location, e.description),
    );
  }, [events, showEvents, advancedFilters, searchQuery]);

  const filteredCourses = useMemo(() => {
    if (!showCourses || hasSessionOnlyFilters(advancedFilters)) return [];
    return courses.filter(
      (c) =>
        datesOverlap(c.start_date, c.end_date, advancedFilters) &&
        matchesQuery(searchQuery, c.title, c.location, c.description),
    );
  }, [courses, showCourses, advancedFilters, searchQuery]);

  const currentSpot = useMemo(() => {
    if (selected?.type !== "spot") return undefined;
    return filteredSpots.find((s) => s.id === selected.id);
  }, [filteredSpots, selected]);

  const currentEvent = useMemo(() => {
    if (selected?.type !== "event") return undefined;
    return events.find((e) => e.id === selected.id);
  }, [events, selected]);

  const currentCourse = useMemo(() => {
    if (selected?.type !== "course") return undefined;
    return courses.find((c) => c.id === selected.id);
  }, [courses, selected]);

  const handleSelect = useCallback((item: SelectedMapItem) => {
    setSelected(item);
  }, []);

  const handleDeselect = useCallback(() => {
    setSelected(undefined);
  }, []);

  const handleViewChange = useCallback((next: MapView) => {
    lastMapView = next;
    setView(next);
    setSelected(undefined);
  }, []);

  const handleResetFilters = useCallback(() => {
    setAdvancedFilters(initialFilters);
    setSelected(undefined);
  }, []);

  const handleShowEverything = useCallback(() => {
    lastMapView = "all";
    setView("all");
    setAdvancedFilters(initialFilters);
    setSearchQuery("");
    setSelected(undefined);
  }, []);

  const handleApplyFilters = useCallback(() => {
    // filters already applied via state
  }, []);

  const handleToggleFavorite = useCallback(() => {
    if (!user) {
      toast.error(t("mapFavoritesLogin"));
      return;
    }
    if (currentSpot) {
      const wasFavorite = isFavorite(currentSpot.id);
      toggleFavorite(currentSpot.id);
      toast.success(wasFavorite ? t("mapFavoriteRemoved") : t("mapFavoriteAdded"));
    }
  }, [currentSpot, user, toggleFavorite, isFavorite]);

  const eventPoints = useMemo(
    () =>
      filteredEvents
        .filter((e) => e.latitude != null && e.longitude != null)
        .map((e) => ({ id: e.id, latitude: Number(e.latitude), longitude: Number(e.longitude), title: e.title })),
    [filteredEvents],
  );

  const coursePoints = useMemo(
    () =>
      filteredCourses
        .filter((c) => c.latitude != null && c.longitude != null)
        .map((c) => ({ id: c.id, latitude: Number(c.latitude), longitude: Number(c.longitude), title: c.title })),
    [filteredCourses],
  );

  const visibleCount =
    filteredSpots.filter((s) => s.latitude != null && s.longitude != null).length +
    eventPoints.length +
    coursePoints.length;
  const filtersActive = hasActiveFilters(advancedFilters);
  const filterCount = activeFilterCount(advancedFilters);
  const emptyMessage =
    view === "favorites" && favoriteIds.length === 0 ? t("mapNoFavorites") : t("mapNoResults");

  if (loading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-background">
        <p className="text-destructive mb-4">{t("error")}</p>
        <button
          onClick={() => window.location.reload()}
          className="text-primary underline"
        >
          {t("retry")}
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 flex flex-col">
      <div className="flex-1 relative">
        <SpotMap
          spots={filteredSpots}
          selected={selected}
          onSelect={handleSelect}
          onDeselect={handleDeselect}
          className="h-full w-full"
          events={eventPoints}
          courses={coursePoints}
          fitKey={fitNonce ? String(fitNonce) : undefined}
        />

        <div className="absolute top-0 left-0 right-0 z-20 p-4 pt-[max(1rem,env(safe-area-inset-top))] pointer-events-none">
          <div className="pointer-events-auto max-w-[430px] mx-auto space-y-2">
            <div className="flex gap-2">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
                <Input
                  type="text"
                  placeholder={t("searchSpotPlaceholder")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-4 h-11 rounded-full bg-white/90 backdrop-blur-md border shadow-sm"
                />
              </div>
              <button
                onClick={() => setShowFiltersSheet(true)}
                aria-label={t("mapFiltersButton")}
                className={`relative w-11 h-11 rounded-full backdrop-blur-md border shadow-sm flex items-center justify-center transition-colors ${
                  filtersActive ? "bg-primary text-primary-foreground border-primary" : "bg-white/90 text-foreground hover:bg-white"
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                {filterCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-foreground text-background text-[10px] font-semibold flex items-center justify-center">
                    {filterCount}
                  </span>
                )}
              </button>
            </div>

            <div
              role="radiogroup"
              aria-label={t("mapViewLabel")}
              className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-1"
            >
              {VIEW_OPTIONS.map((option) => {
                const isActive = view === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    onClick={() => handleViewChange(option.id)}
                    className={`
                      flex shrink-0 items-center gap-1 px-3 py-2 rounded-full text-sm whitespace-nowrap transition-colors shadow-sm
                      ${isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-white/90 backdrop-blur-md border text-foreground hover:bg-white"
                      }
                    `}
                  >
                    {option.icon}
                    {t(option.label)}
                  </button>
                );
              })}
              {filtersActive && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="flex items-center gap-1 px-3 py-2 rounded-full text-sm whitespace-nowrap shadow-sm bg-foreground text-background"
                >
                  <X className="w-3.5 h-3.5" />
                  {t("mapClearFilters")}
                </button>
              )}
            </div>

            {visibleCount === 0 && (
              <div className="flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur-md border shadow-sm px-3.5 py-2.5 text-sm text-foreground">
                <span className="flex-1 min-w-0">{emptyMessage}</span>
                {(view !== "all" || filtersActive || searchQuery.trim()) && (
                  <button
                    type="button"
                    onClick={handleShowEverything}
                    className="shrink-0 text-primary font-medium"
                  >
                    {t("mapShowEverything")}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {(showSpots || showEvents || showCourses) && (
          <div
            className="hide-on-keyboard absolute left-3 z-10 pointer-events-none bg-background/85 backdrop-blur-md border rounded-lg px-2.5 py-1.5 shadow-sm text-[11px] space-y-0.5"
            style={{ bottom: "calc(env(safe-area-inset-bottom) + 5.5rem)" }}
          >
            {showSpots && (
              <>
                {/* SpotMap colours a spot blue only when it has upcoming sessions. */}
                <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: "hsl(200, 80%, 50%)" }} />{t("mapSpotWithSessions")}</div>
                <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: "hsl(0, 0%, 60%)" }} />{t("navSpot")}</div>
              </>
            )}
            {showEvents && (
              <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: "hsl(270, 70%, 55%)" }} />{t("mapEvents")}</div>
            )}
            {showCourses && (
              <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: "hsl(30, 90%, 55%)" }} />{t("mapCourses")}</div>
            )}
          </div>
        )}

        {user && (
          <button
            onClick={() => navigate("/spots/new")}
            className="hide-on-keyboard absolute right-4 z-30 w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center hover:opacity-90 transition-opacity"
            style={{ bottom: "calc(env(safe-area-inset-bottom) + 5.5rem)" }}
            aria-label={t("addSpot")}
          >
            <Plus className="w-6 h-6" />
          </button>
        )}
      </div>

      {currentSpot && (
        <MapItemBubble
          item={{
            type: "spot",
            data: currentSpot,
            isFavorite: isFavorite(currentSpot.id),
            onToggleFavorite: handleToggleFavorite,
          }}
          onViewDetails={() => navigate(`/spots/${currentSpot.id}`)}
        />
      )}
      {currentEvent && (
        <MapItemBubble
          item={{ type: "event", data: currentEvent }}
          onViewDetails={() => navigate(`/events/${currentEvent.id}`)}
        />
      )}
      {currentCourse && (
        <MapItemBubble
          item={{ type: "course", data: currentCourse }}
          onViewDetails={() => navigate(`/courses/${currentCourse.id}`)}
        />
      )}

      <BottomNav />

      <SpotFiltersSheet
        open={showFiltersSheet}
        onOpenChange={setShowFiltersSheet}
        filters={advancedFilters}
        onFiltersChange={setAdvancedFilters}
        onReset={handleResetFilters}
        onApply={handleApplyFilters}
        resultCount={visibleCount}
      />
    </div>
  );
};

export default Spots;

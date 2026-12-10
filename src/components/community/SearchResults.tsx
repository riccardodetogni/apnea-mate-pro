import { format, isSameMonth } from "date-fns";
import { BadgeCheck, CalendarDays, GraduationCap, Loader2, MapPin, Ruler, Waves, X } from "lucide-react";
import { BrandIcon } from "@/components/brand/BrandIcon";
import { dateFnsLocale } from "@/lib/dateLocale";
import { getLocale, t, type TranslationKey } from "@/lib/i18n";
import type { Environment, GroupType, SearchKind, TimeIntent } from "@/lib/searchQuery";
import type { SearchChip, SearchResultItem, SearchState } from "@/hooks/useSearch";

const KIND_ORDER: SearchKind[] = ["session", "event", "course", "group", "spot", "person"];

const KIND_LABEL: Record<SearchKind, TranslationKey> = {
  session: "searchKindSession",
  event: "searchKindEvent",
  course: "searchKindCourse",
  group: "searchKindGroup",
  spot: "searchKindSpot",
  person: "searchKindPerson",
};

const GROUP_TYPE_CHIP: Record<GroupType, TranslationKey> = {
  school: "searchGroupSchool",
  diving_center: "searchGroupDiving",
  community: "searchGroupCommunity",
};

const GROUP_TYPE_LABEL: Record<string, TranslationKey> = {
  school: "groupTypeSchool",
  diving_center: "groupTypeDivingCenter",
  community: "groupTypeCommunity",
};

const ENV_LABEL: Record<Environment, TranslationKey> = {
  sea: "sea",
  lake: "lake",
  pool: "pool",
  deep_pool: "deepPool",
};

const TIME_LABEL: Record<Exclude<TimeIntent["key"], "month">, TranslationKey> = {
  today: "searchTimeToday",
  tomorrow: "searchTimeTomorrow",
  weekend: "searchTimeWeekend",
  thisWeek: "searchTimeThisWeek",
  nextWeek: "searchTimeNextWeek",
  thisMonth: "searchTimeThisMonth",
  nextMonth: "searchTimeNextMonth",
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const timeLabel = (time: TimeIntent) =>
  time.key === "month"
    ? capitalize(new Date(2000, time.month ?? 0, 1).toLocaleString(getLocale(), { month: "long" }))
    : t(TIME_LABEL[time.key]);

const chipLabel = (chip: SearchChip): string => {
  switch (chip.type) {
    case "place":
      return chip.resolved
        ? t("searchNearPlace", { place: chip.label })
        : t("searchMentionsPlace", { place: chip.label });
    case "near":
      return t("nearYou");
    case "kind":
      return t(KIND_LABEL[chip.kind]);
    case "groupType":
      return t(GROUP_TYPE_CHIP[chip.groupType]);
    case "env":
      // pool + deep_pool both come from "piscina": one label is enough
      return t(ENV_LABEL[chip.environments[0]]);
    case "time":
      return timeLabel(chip.time);
  }
};

const formatDistance = (km: number) =>
  km < 1 ? t("searchDistanceUnder1") : t("searchDistanceKm", { km: Math.round(km) });

const formatDateRange = (start: string | null, end: string | null) => {
  if (!start) return null;
  const locale = dateFnsLocale();
  const s = new Date(`${start}T00:00:00`);
  if (!end || end === start) return format(s, "d MMM yyyy", { locale });
  const e = new Date(`${end}T00:00:00`);
  return isSameMonth(s, e)
    ? `${format(s, "d", { locale })}–${format(e, "d MMM yyyy", { locale })}`
    : `${format(s, "d MMM", { locale })} – ${format(e, "d MMM yyyy", { locale })}`;
};

/** "Via San Nicolò, Camogli, Genova" -> "Camogli, Genova": streets say little in a list. */
const shortLocation = (location: string | null) => {
  if (!location) return null;
  const parts = location.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length > 2 ? parts.slice(-2).join(", ") : parts.join(", ");
};

const metaLine = (item: SearchResultItem): string => {
  const bits: Array<string | null> = [];
  switch (item.kind) {
    case "session":
      bits.push(
        item.starts_at ? format(new Date(item.starts_at), "EEE d MMM · HH:mm", { locale: dateFnsLocale() }) : null,
        item.spot_name,
      );
      break;
    case "event":
    case "course":
      bits.push(formatDateRange(item.start_date, item.end_date), shortLocation(item.location));
      break;
    case "group":
      bits.push(item.group_type && GROUP_TYPE_LABEL[item.group_type] ? t(GROUP_TYPE_LABEL[item.group_type]) : null,
        shortLocation(item.location));
      break;
    case "spot":
      bits.push(item.environment && item.environment in ENV_LABEL
        ? t(ENV_LABEL[item.environment as Environment]) : null,
        shortLocation(item.location));
      break;
    case "person":
      break;
  }
  return bits.filter(Boolean).join(" · ");
};

const ResultIcon = ({ item }: { item: SearchResultItem }) => {
  const box = "w-8 h-8 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0";
  switch (item.kind) {
    case "session":
      return <div className={box}><Waves className="w-4 h-4 text-primary" /></div>;
    case "event":
      return <div className={box}><CalendarDays className="w-4 h-4 text-primary" /></div>;
    case "course":
      return <div className={box}><GraduationCap className="w-4 h-4 text-primary" /></div>;
    case "group":
      return item.avatar_url ? (
        <img src={item.avatar_url} alt="" className="w-8 h-8 rounded-lg object-cover flex-shrink-0" />
      ) : (
        <div className={box}><BrandIcon name={item.group_type === "school" ? "scuole" : "gruppi"} variant="color" size={18} /></div>
      );
    case "spot":
      return <div className={box}><BrandIcon name="spot" variant="color" size={18} /></div>;
    case "person":
      return item.avatar_url ? (
        <img src={item.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
      ) : (
        <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center flex-shrink-0 text-xs font-semibold text-foreground">
          {item.title.charAt(0).toUpperCase()}
        </div>
      );
  }
};

interface SearchResultsProps {
  search: SearchState;
  onOpen: (item: SearchResultItem) => void;
}

export const SearchResults = ({ search, onOpen }: SearchResultsProps) => {
  const { query, response, loading, failed, chips } = search;
  const results = response?.results ?? [];
  const place = response?.place;
  const placeShown = place && place.source !== "me" ? place.label : null;

  // "scuole vicino a Genova" lists schools: name the section after them
  const groupTypeChips = chips.filter((c) => c.type === "groupType");
  const sectionLabel = (kind: SearchKind) =>
    kind === "group" && groupTypeChips.length === 1 ? chipLabel(groupTypeChips[0]) : t(KIND_LABEL[kind]);

  const sections = KIND_ORDER.map((kind) => ({
    kind,
    items: results.filter((r) => r.kind === kind),
    total: response?.counts?.[kind] ?? 0,
  })).filter((s) => s.items.length > 0);

  const renderEmpty = () => {
    if (search.needsLocation) {
      return (
        <div className="text-sm text-muted py-2 space-y-2">
          <p>{t("searchNeedLocation")}</p>
          {search.retryLocation && (
            <button onClick={search.retryLocation} className="text-primary font-medium">{t("retry")}</button>
          )}
        </div>
      );
    }
    if (loading) {
      return (
        <p className="text-sm text-muted py-2 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> {t("searchSearching")}
        </p>
      );
    }
    if (failed) return <p className="text-sm text-muted py-2">{t("searchFailed")}</p>;
    if (!response) return null;
    const near = place && place.resolved;
    return (
      <div className="text-sm text-muted py-2 space-y-2">
        <p>
          {near
            ? t("searchNoResultsNear", { km: search.radiusKm, place: placeShown ?? t("nearYou").toLowerCase() })
            : t("searchNoResults", { q: query.trim() })}
        </p>
        {place && !place.resolved && placeShown && <p>{t("searchUnknownPlace", { place: placeShown })}</p>}
        <div className="flex flex-wrap gap-3">
          {near && search.nextRadiusKm && (
            <button onClick={search.widenRadius} className="text-primary font-medium">
              {t("searchWidenTo", { km: search.nextRadiusKm })}
            </button>
          )}
          {chips.length > 0 && (
            <button onClick={search.clearFilters} className="text-primary font-medium">
              {t("searchRemoveFilters")}
            </button>
          )}
        </div>
        {chips.length === 0 && <p className="text-xs">{t("searchTryHint")}</p>}
      </div>
    );
  };

  return (
    <div className="mb-6 p-4 bg-secondary rounded-xl">
      <div className="flex items-center justify-between mb-3 gap-3">
        <h3 className="font-semibold text-foreground truncate">
          {t("resultsFor")} "{query.trim()}"
        </h3>
        <button onClick={search.clearSearch} className="text-sm text-muted hover:text-foreground flex-shrink-0">
          {t("close")}
        </button>
      </div>

      {(chips.length > 0 || search.showRadius) && (
        <div className="flex flex-wrap gap-2 mb-3">
          {chips.map((chip) => {
            const label = chipLabel(chip);
            return (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1 rounded-full bg-background border border-border pl-3 pr-1 py-1 text-xs text-foreground"
              >
                {(chip.type === "place" || chip.type === "near") && <MapPin className="w-3 h-3 text-primary" />}
                <span>{label}</span>
                <button
                  onClick={() => search.removeChip(chip.id)}
                  aria-label={t("searchRemoveFilter", { label })}
                  className="p-1 rounded-full hover:bg-secondary"
                >
                  <X className="w-3 h-3 text-muted" />
                </button>
              </span>
            );
          })}
          {search.showRadius && (
            <button
              onClick={search.cycleRadius}
              aria-label={t("searchChangeRadius")}
              className="inline-flex items-center gap-1 rounded-full bg-background border border-border px-3 py-1 text-xs text-foreground"
            >
              <Ruler className="w-3 h-3 text-primary" />
              {t("searchWithinKm", { km: search.radiusKm })}
            </button>
          )}
        </div>
      )}

      {sections.length === 0 ? (
        renderEmpty()
      ) : (
        <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {place && !place.resolved && placeShown && (
            <p className="text-xs text-muted">{t("searchUnknownPlace", { place: placeShown })}</p>
          )}
          {sections.map(({ kind, items, total }) => (
            <div key={kind}>
              <div className="flex items-center justify-between mb-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
                  {sectionLabel(kind)} ({total})
                </h4>
                {total > items.length && search.focusKind !== kind && (
                  <button onClick={() => search.showAllOf(kind)} className="text-xs text-primary font-medium">
                    {t("searchSeeAll")}
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {items.map((item) => {
                  const meta = metaLine(item);
                  return (
                    <button
                      key={`${item.kind}-${item.id}`}
                      onClick={() => onOpen(item)}
                      className="w-full text-left p-2 bg-background rounded-lg hover:bg-secondary/60 transition-colors flex items-center gap-3"
                    >
                      <ResultIcon item={item} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-foreground truncate flex items-center gap-1">
                          <span className="truncate">{item.title}</span>
                          {item.kind === "group" && item.verified && (
                            <BadgeCheck className="w-3.5 h-3.5 text-primary flex-shrink-0" aria-label={t("verified")} />
                          )}
                        </div>
                        {meta && <div className="text-xs text-muted truncate">{meta}</div>}
                      </div>
                      {item.distance_km !== null && item.distance_km !== undefined && place && (
                        <span className="text-xs text-muted whitespace-nowrap">{formatDistance(item.distance_km)}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

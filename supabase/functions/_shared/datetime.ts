// Shared date/time formatting for backend functions.
// Business timezone for Apnea Mate: Europe/Rome (handles CET/CEST automatically).
export const APP_TIME_ZONE = "Europe/Rome";

type Locale = "it" | "en";

const tag = (locale: Locale) => (locale === "en" ? "en-GB" : "it-IT");

const isDateOnly = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso.trim());

/** Date only, in Europe/Rome. Plain `YYYY-MM-DD` values are not shifted. */
export function formatAppDate(
  iso: string | null | undefined,
  locale: Locale = "it",
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" },
): string {
  if (!iso) return "—";
  try {
    const dateOnly = isDateOnly(iso);
    const d = new Date(dateOnly ? `${iso}T12:00:00Z` : iso);
    return d.toLocaleDateString(tag(locale), {
      ...opts,
      timeZone: dateOnly ? "UTC" : APP_TIME_ZONE,
    });
  } catch {
    return String(iso);
  }
}

/** Date + time, in Europe/Rome. */
export function formatAppDateTime(
  iso: string | null | undefined,
  locale: Locale = "it",
  opts: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  },
): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(tag(locale), { ...opts, timeZone: APP_TIME_ZONE });
  } catch {
    return String(iso);
  }
}

/**
 * Format a person's display name from a profile-like object.
 * Falls back to the provided fallback string when both name parts are empty.
 * Avoids duplicating the surname when `name` already contains the full name
 * (legacy profiles stored "Mario Rossi" in `name` and "Rossi" in `last_name`).
 */
const looksLikeEmail = (s: string) => /\S+@\S+\.\S+/.test(s);

export const fullName = (
  p?: { name?: string | null; last_name?: string | null } | null,
  fallback = ""
): string => {
  // Some older profiles carry the sign-up email as their name. Never show it:
  // it would publish the address to every user (directory, cards, chats).
  const clean = (v?: string | null) => {
    const x = (v ?? "").trim();
    return looksLikeEmail(x) ? "" : x;
  };
  const first = clean(p?.name);
  const last = clean(p?.last_name);
  if (!last) return first || fallback;
  if (!first) return last || fallback;
  if (first.toLowerCase().endsWith(last.toLowerCase())) return first;
  return `${first} ${last}`;
};

/**
 * Build the "brevetto" (certification) label for a user, mirroring the
 * database function public.brevetto_label_of():
 * instructor label first, otherwise the approved certification.
 */
export const brevettoLabel = (
  profile?: { instructor_brevetto_label?: string | null } | null,
  certification?: {
    agency?: string | null;
    level?: string | null;
    certification_id?: string | null;
    status?: string | null;
  } | null
): string | null => {
  const instructor = (profile?.instructor_brevetto_label ?? "").trim();
  if (instructor) return instructor;
  if (!certification || certification.status !== "approved") return null;
  const agency = (certification.agency ?? "").trim();
  if (!agency) return null;
  const level = (certification.level ?? "").trim();
  const num = (certification.certification_id ?? "").trim();
  return [agency, level, num ? `n. ${num}` : ""].filter(Boolean).join(" · ");
};


/**
 * profiles.freediving_since holds the year someone started. Valid only as a
 * plausible year: "5" typed into the old "how long?" field showed "2021 years".
 */
export const isValidFreedivingYear = (v: string | number | null | undefined): boolean => {
  const str = String(v ?? "").trim();
  if (!/^\d{4}$/.test(str)) return false;
  const n = parseInt(str, 10);
  return n >= 1950 && n <= new Date().getFullYear();
};

/** Years of freediving for display, or null when the stored year is not plausible. */
export const yearsFreediving = (since: number | null | undefined): number | null =>
  isValidFreedivingYear(since) ? Math.max(0, new Date().getFullYear() - (since as number)) : null;

/**
 * YYYY-MM-DD in the device's time zone. toISOString() is UTC, which in Italy
 * gives yesterday's date until 01:00/02:00: forms then defaulted to, and
 * allowed, the previous day, and EditSession re-saved sessions a day early.
 */
export const localISODate = (d: Date = new Date()): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

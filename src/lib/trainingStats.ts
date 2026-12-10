import { TrainingSessionRecord, isTableSession } from "@/types/training";

/** Re-test the PB after this long; tables built on an old PB drift off target. */
export const PB_STALE_DAYS = 42;

const DAY_MS = 86_400_000;

export const isSameLocalDay = (iso: string, now = new Date()): boolean => {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

/** Local Monday 00:00 of the week containing `d`. */
export const weekStart = (d: Date): Date => {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (s.getDay() + 6) % 7; // Monday = 0
  s.setDate(s.getDate() - offset);
  return s;
};


/**
 * Common guidance: at most one table a day, and no max attempt on a table day.
 * "max" wins because a max attempt is the bigger load.
 */
export const todayWarning = (sessions: TrainingSessionRecord[], now = new Date()): "table" | "max" | null => {
  const today = sessions.filter((s) => isSameLocalDay(s.started_at, now));
  if (today.some((s) => s.mode === "pb_test")) return "max";
  if (today.some((s) => isTableSession(s.mode) && s.rounds.some((r) => !r.endedEarly))) return "table";
  return null;
};

export const sessionsThisWeek = (sessions: TrainingSessionRecord[], now = new Date()): number => {
  const start = weekStart(now).getTime();
  return sessions.filter((s) => new Date(s.started_at).getTime() >= start).length;
};

/**
 * Consecutive weeks with at least one session, counting back from this week.
 * An empty current week doesn't break the streak until it is over. Weeks,
 * not days: daily breath-hold tables are not what we want to reward.
 */
export const weekStreak = (sessions: TrainingSessionRecord[], now = new Date()): number => {
  const weeks = new Set(sessions.map((s) => weekStart(new Date(s.started_at)).getTime()));
  // Step by calendar weeks: a Date built from y/m/d stays on local midnight
  // across DST changes, unlike subtracting 7 × 24 h.
  const previous = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7);
  let cursor = weekStart(now);
  if (!weeks.has(cursor.getTime())) cursor = previous(cursor);
  let streak = 0;
  while (weeks.has(cursor.getTime())) {
    streak++;
    cursor = previous(cursor);
  }
  return streak;
};

export const isPbStale = (pbAt: string | null, now = new Date()): boolean =>
  !!pbAt && now.getTime() - new Date(pbAt).getTime() > PB_STALE_DAYS * DAY_MS;

/** PB-test results, oldest first, for the trend chart. */
export const pbTestSeries = (sessions: TrainingSessionRecord[]) =>
  sessions
    .filter((s) => s.mode === "pb_test" && s.max_hold_seconds)
    .map((s) => ({ at: s.started_at, seconds: s.max_hold_seconds as number }))
    .reverse();

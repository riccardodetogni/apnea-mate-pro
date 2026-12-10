import { queryClient } from "@/lib/queryClient";

/**
 * Cached lists keep their data for minutes (staleTime), and the realtime
 * channels that refresh them only run while the list is on screen. So any
 * write must say which lists it touched, otherwise the user goes back to a
 * list that still shows the old state (e.g. the "Join" button after joining,
 * or a group that was just created missing from the list).
 *
 * Call `refreshData(...)` after every successful insert/update/delete.
 */
const DOMAIN_KEYS = {
  groups: [["groups"], ["user-groups"], ["owned-groups"], ["verified-groups"], ["staff-verified-groups"]],
  // Spots carry "has upcoming sessions" (map colour, filters), so sessions touch them too.
  sessions: [["sessions"], ["my-participations"], ["spots"]],
  events: [["events"], ["my-events-courses"]],
  courses: [["courses"], ["my-events-courses"]],
  spots: [["spots"]],
  training: [["training-sessions"], ["training-profile"], ["training-share-completions"]],
} as const;

export type DataDomain = keyof typeof DOMAIN_KEYS;

export function refreshData(...domains: DataDomain[]): Promise<void> {
  const seen = new Set<string>();
  const jobs: Promise<void>[] = [];
  for (const domain of domains) {
    for (const key of DOMAIN_KEYS[domain]) {
      const id = JSON.stringify(key);
      if (seen.has(id)) continue;
      seen.add(id);
      jobs.push(queryClient.invalidateQueries({ queryKey: [...key] }));
    }
  }
  return Promise.all(jobs).then(() => undefined);
}

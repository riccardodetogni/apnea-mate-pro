import { supabase } from "@/integrations/supabase/client";

export type GroupActivityKind = "session" | "event" | "course";

/**
 * Tell the members of a group that it just published activities: in-app, push
 * (via the notifications trigger) and email. Call it once per publication, with
 * every id created together, so a multi-date batch becomes one notification.
 *
 * The edge function re-reads everything server-side and only accepts fresh
 * activities created by the caller. Best-effort: a failure here must never
 * fail the creation itself.
 */
export async function notifyGroupActivity(kind: GroupActivityKind, ids: string[]) {
  if (ids.length === 0) return;
  try {
    const { error } = await supabase.functions.invoke("notify-group-activity", {
      body: { kind, ids },
    });
    if (error) console.error("notify-group-activity failed:", error);
  } catch (e) {
    console.error("notify-group-activity failed:", e);
  }
}

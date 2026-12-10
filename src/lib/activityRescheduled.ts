import { supabase } from "@/integrations/supabase/client";
import type { GroupActivityKind } from "@/lib/groupActivityNotifications";

/** What the activity was before the edit, for the "was …" line in the email. */
export interface PreviousSchedule {
  dateTime?: string;
  startDate?: string;
  endDate?: string;
  location?: string | null;
}

/**
 * Tell the participants that the organiser moved a session/event/course:
 * in-app, push and email (notify-activity-rescheduled). Call it only when the
 * date, time or place actually changed. Best-effort: never fails the edit.
 */
export async function notifyActivityRescheduled(
  kind: GroupActivityKind,
  id: string,
  previous: PreviousSchedule,
) {
  try {
    const { error } = await supabase.functions.invoke("notify-activity-rescheduled", {
      body: { kind, id, previous },
    });
    if (error) console.error("notify-activity-rescheduled failed:", error);
  } catch (e) {
    console.error("notify-activity-rescheduled failed:", e);
  }
}

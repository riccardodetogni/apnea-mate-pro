import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { localISODate } from "@/lib/format";

export interface MyActivity {
  kind: "event" | "course";
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  location: string | null;
  /** organiser, or the user's participation status */
  role: "organizer" | "confirmed" | "pending";
}

type Row = { id: string; title: string; start_date: string; end_date: string; location: string | null; status: string };

/**
 * Upcoming events and courses the user organises or takes part in. "My
 * sessions" used to list sessions only, so an approved event or course
 * appeared nowhere in the user's own agenda.
 */
export const useMyEventsAndCourses = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["my-events-courses", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<MyActivity[]> => {
      const uid = user!.id;
      const today = localISODate();
      const cols = "id, title, start_date, end_date, location, status";

      const [evPart, coPart, evOwn, coOwn] = await Promise.all([
        supabase.from("event_participants").select(`status, event:events(${cols})`).eq("user_id", uid).in("status", ["confirmed", "pending"]),
        supabase.from("course_participants").select(`status, course:courses(${cols})`).eq("user_id", uid).in("status", ["confirmed", "pending"]),
        supabase.from("events").select(cols).eq("creator_id", uid),
        supabase.from("courses").select(cols).eq("creator_id", uid),
      ]);
      for (const r of [evPart, coPart, evOwn, coOwn]) if (r.error) throw r.error;

      const out = new Map<string, MyActivity>();
      const add = (kind: MyActivity["kind"], row: Row | null, role: MyActivity["role"]) => {
        if (!row || row.status === "cancelled" || row.end_date < today) return;
        const key = `${kind}:${row.id}`;
        // Organising wins over a participation row on the same activity.
        if (out.has(key) && role !== "organizer") return;
        out.set(key, { kind, id: row.id, title: row.title, start_date: row.start_date, end_date: row.end_date, location: row.location, role });
      };

      (evOwn.data as Row[] | null)?.forEach((e) => add("event", e, "organizer"));
      (coOwn.data as Row[] | null)?.forEach((c) => add("course", c, "organizer"));
      (evPart.data as unknown as Array<{ status: "confirmed" | "pending"; event: Row | null }> | null)?.forEach((p) => add("event", p.event, p.status));
      (coPart.data as unknown as Array<{ status: "confirmed" | "pending"; course: Row | null }> | null)?.forEach((p) => add("course", p.course, p.status));

      return [...out.values()].sort((a, b) => a.start_date.localeCompare(b.start_date));
    },
  });
};

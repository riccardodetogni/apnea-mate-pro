import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export type ReportTargetType = "user" | "message" | "session" | "spot" | "group" | "event" | "course";
export type ReportReason = "spam" | "harassment" | "hate" | "sexual" | "violence" | "dangerous" | "other";
export type ReportStatus = "open" | "actioned" | "dismissed";

export const REPORT_REASONS: ReportReason[] = [
  "spam",
  "harassment",
  "hate",
  "sexual",
  "violence",
  "dangerous",
  "other",
];

export interface ContentReport {
  id: string;
  reporter_id: string;
  target_type: ReportTargetType;
  target_id: string;
  reported_user_id: string | null;
  reason: ReportReason;
  details: string | null;
  snapshot: string | null;
  status: ReportStatus;
  admin_notes: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
}

interface MiniProfile {
  user_id: string;
  name: string;
  last_name: string | null;
  avatar_url: string | null;
}

export interface ContentReportWithPeople extends ContentReport {
  reporter: MiniProfile | null;
  reported: MiniProfile | null;
  /** Where the reported content lives, for the admin's "open" link. */
  route: string | null;
}

export type SubmitReportResult = "sent" | "already" | "own";

/** File a report. The server fills in status, owner and a snapshot of the content. */
export const useSubmitReport = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      targetType: ReportTargetType;
      targetId: string;
      reason: ReportReason;
      details?: string;
    }): Promise<SubmitReportResult> => {
      if (!user) throw new Error("Not authenticated");
      const details = input.details?.trim();
      const { error } = await supabase.from("content_reports").insert({
        reporter_id: user.id,
        target_type: input.targetType,
        target_id: input.targetId,
        reason: input.reason,
        details: details ? details.slice(0, 1000) : null,
      });
      if (!error) return "sent";
      // One open report per reporter and target (partial unique index).
      if (error.code === "23505") return "already";
      if (error.message?.includes("report_own_content")) return "own";
      throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["content-reports"] }),
  });
};

async function routeFor(r: ContentReport): Promise<string | null> {
  switch (r.target_type) {
    case "user":
      return `/users/${r.target_id}`;
    case "session":
      return `/sessions/${r.target_id}`;
    case "spot":
      return `/spots/${r.target_id}`;
    case "group":
      return `/groups/${r.target_id}`;
    case "event":
      return `/events/${r.target_id}`;
    case "course":
      return `/courses/${r.target_id}`;
    case "message": {
      // Message RLS only lets participants read it, so an admin outside the chat
      // gets no link; the report's snapshot still carries the text.
      const { data } = await supabase
        .from("messages")
        .select("conversation_id")
        .eq("id", r.target_id)
        .maybeSingle();
      return data?.conversation_id ? `/messages/${data.conversation_id}` : null;
    }
  }
}

/** Admin list: open reports first, newest first. */
export const useAllReports = (enabled: boolean) =>
  useQuery({
    queryKey: ["content-reports", "all"],
    enabled,
    queryFn: async (): Promise<ContentReportWithPeople[]> => {
      const { data, error } = await supabase
        .from("content_reports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      const rows = (data || []) as unknown as ContentReport[];
      const ids = Array.from(
        new Set(rows.flatMap((r) => [r.reporter_id, r.reported_user_id]).filter(Boolean) as string[]),
      );
      const { data: profiles } = ids.length
        ? await supabase.from("profiles").select("user_id, name, last_name, avatar_url").in("user_id", ids)
        : { data: [] as MiniProfile[] };
      const byId = new Map((profiles || []).map((p) => [p.user_id, p as MiniProfile]));
      const enriched = await Promise.all(
        rows.map(async (r) => ({
          ...r,
          reporter: byId.get(r.reporter_id) ?? null,
          reported: r.reported_user_id ? byId.get(r.reported_user_id) ?? null : null,
          route: await routeFor(r),
        })),
      );
      enriched.sort((a, b) => {
        if (a.status === "open" && b.status !== "open") return -1;
        if (a.status !== "open" && b.status === "open") return 1;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      return enriched;
    },
  });

export const useOpenReportCount = (enabled: boolean) =>
  useQuery({
    queryKey: ["content-reports", "count", "open"],
    enabled,
    queryFn: async () => {
      const { count } = await supabase
        .from("content_reports")
        .select("id", { count: "exact", head: true })
        .eq("status", "open");
      return count || 0;
    },
  });

export const useUpdateReport = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; status?: ReportStatus; admin_notes?: string | null }) => {
      const patch: Record<string, unknown> = {};
      if (input.status) {
        patch.status = input.status;
        patch.resolved_at = input.status === "open" ? null : new Date().toISOString();
        patch.resolved_by = input.status === "open" ? null : user?.id ?? null;
      }
      if (input.admin_notes !== undefined) patch.admin_notes = input.admin_notes;
      const { error } = await supabase.from("content_reports").update(patch).eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["content-reports"] }),
  });
};

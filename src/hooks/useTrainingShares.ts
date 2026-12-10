import { useQuery, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { queryClient } from "@/lib/queryClient";
import { TrainingShare, TrainingMode, TrainingStep, TableRow, TableConfig, QuadraticConfig } from "@/types/training";
import type { Json } from "@/integrations/supabase/types";

/** How far back the "shared in your groups" list looks. */
const SHARES_DAYS = 60;

interface ShareRow {
  id: string;
  author_id: string;
  group_id: string;
  title: string;
  note: string | null;
  mode: string;
  config: Json;
  custom_rows: Json | null;
  steps: Json;
  created_at: string;
  groups: { name: string } | null;
  profiles: { name: string | null } | null;
}

const SHARE_SELECT = "*, groups(name), profiles(name)";

const fromRow = (r: ShareRow): TrainingShare => ({
  id: r.id,
  author_id: r.author_id,
  group_id: r.group_id,
  title: r.title,
  note: r.note,
  mode: r.mode as TrainingMode,
  config: (r.config ?? {}) as TrainingShare["config"],
  custom_rows: (r.custom_rows as unknown as TableRow[] | null) ?? null,
  steps: (r.steps as unknown as TrainingStep[]) ?? [],
  created_at: r.created_at,
  group_name: r.groups?.name ?? null,
  author_name: r.profiles?.name?.trim() || null,
});

/** Tables shared in the user's groups (RLS limits rows to approved memberships), newest first. */
export const useTrainingShares = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["training-shares", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<TrainingShare[]> => {
      const since = new Date(Date.now() - SHARES_DAYS * 86_400_000).toISOString();
      const { data, error } = await supabase
        .from("training_shares")
        .select(SHARE_SELECT)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return ((data ?? []) as unknown as ShareRow[]).map(fromRow);
    },
  });
};

/** One share by id (e.g. opened from a notification, possibly older than the list window). */
export const useTrainingShare = (id: string | null) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["training-shares", "one", id],
    enabled: !!user && !!id,
    queryFn: async (): Promise<TrainingShare | null> => {
      const { data, error } = await supabase.from("training_shares").select(SHARE_SELECT).eq("id", id!).maybeSingle();
      if (error) throw error;
      return data ? fromRow(data as unknown as ShareRow) : null;
    },
  });
};

export interface ShareCompletion {
  user_id: string;
  name: string | null;
  completed_count: number;
  last_completed_at: string;
}

/** Who completed a share and when. Only returns rows for the share's author (enforced in SQL). */
export const useShareCompletions = (shareId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: ["training-share-completions", shareId],
    enabled: enabled && !!shareId,
    queryFn: async (): Promise<ShareCompletion[]> => {
      const { data, error } = await supabase.rpc("training_share_completions", { _share_id: shareId! });
      if (error) throw error;
      const rows = data ?? [];
      if (rows.length === 0) return [];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, name")
        .in(
          "user_id",
          rows.map((r) => r.user_id),
        );
      const names = new Map((profiles ?? []).map((p) => [p.user_id, p.name?.trim() || null]));
      return rows
        .map((r) => ({ ...r, name: names.get(r.user_id) ?? null }))
        .sort((a, b) => b.last_completed_at.localeCompare(a.last_completed_at));
    },
  });

export interface NewShare {
  groupId: string;
  title: string;
  note: string | null;
  mode: TrainingMode;
  config: TableConfig | QuadraticConfig;
  customRows: TableRow[] | null;
  steps: TrainingStep[];
}

export const useCreateShare = () => {
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (s: NewShare) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase.from("training_shares").insert({
        author_id: user.id,
        group_id: s.groupId,
        title: s.title,
        note: s.note,
        mode: s.mode,
        config: s.config as unknown as Json,
        custom_rows: s.customRows as unknown as Json,
        steps: s.steps as unknown as Json,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["training-shares"] }),
  });
};

export const useDeleteShare = () =>
  useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("training_shares").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["training-shares"] }),
  });

/** The daily cap raised by the limit_training_shares trigger. */
export const isShareLimitError = (e: unknown) =>
  typeof e === "object" && e !== null && String((e as { message?: string }).message ?? "").includes("training_share_limit");

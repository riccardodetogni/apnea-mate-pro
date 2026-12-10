import { useQuery, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { refreshData } from "@/lib/refreshData";
import { queryClient } from "@/lib/queryClient";
import { SessionResult, TrainingSessionRecord, TrainingStep, HoldResult } from "@/types/training";
import type { Json } from "@/integrations/supabase/types";

export interface TrainingProfile {
  user_id: string;
  personal_best_seconds: number | null;
  personal_best_at: string | null;
  disclaimer_accepted_at: string | null;
  updated_at: string;
}

/** How many sessions the history and the stats look at. */
const HISTORY_LIMIT = 300;

/** The user's dry PB and disclaimer acceptance (one row, created on first write). */
export const useTrainingProfile = () => {
  const { user } = useAuth();

  const query = useQuery({
    queryKey: ["training-profile", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<TrainingProfile | null> => {
      const { data, error } = await supabase
        .from("training_profiles")
        .select("*")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const upsert = useMutation({
    mutationFn: async (patch: Partial<Omit<TrainingProfile, "user_id">>) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("training_profiles")
        .upsert({ user_id: user.id, ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (error) throw error;
    },
    onSuccess: () => refreshData("training"),
  });

  return {
    profile: query.data ?? null,
    isLoading: query.isLoading,
    personalBest: query.data?.personal_best_seconds ?? null,
    personalBestAt: query.data?.personal_best_at ?? null,
    setPersonalBest: (seconds: number) =>
      upsert.mutateAsync({ personal_best_seconds: seconds, personal_best_at: new Date().toISOString() }),
    acceptDisclaimer: (iso: string) => upsert.mutateAsync({ disclaimer_accepted_at: iso }),
    isSaving: upsert.isPending,
  };
};

const fromRow = (row: Record<string, unknown>): TrainingSessionRecord => ({
  ...(row as unknown as TrainingSessionRecord),
  planned: (row.planned as TrainingStep[]) ?? [],
  rounds: (row.rounds as HoldResult[]) ?? [],
});

/** Recent sessions, newest first. */
export const useTrainingSessions = () => {
  const { user } = useAuth();

  const query = useQuery({
    queryKey: ["training-sessions", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<TrainingSessionRecord[]> => {
      const { data, error } = await supabase
        .from("training_sessions")
        .select("*")
        .eq("user_id", user!.id)
        .order("started_at", { ascending: false })
        .limit(HISTORY_LIMIT);
      if (error) throw error;
      return (data ?? []).map((r) => fromRow(r as Record<string, unknown>));
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("training_sessions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => refreshData("training"),
  });

  return { sessions: query.data ?? [], isLoading: query.isLoading, deleteSession: remove.mutateAsync };
};

/** Insert a finished run; returns the new row id. */
export const saveTrainingSession = async (userId: string, result: SessionResult): Promise<string> => {
  const { data, error } = await supabase
    .from("training_sessions")
    .insert({
      user_id: userId,
      mode: result.mode,
      started_at: result.startedAt,
      ended_at: result.endedAt,
      completed: result.completed,
      planned: result.planned as unknown as Json,
      rounds: result.rounds as unknown as Json,
      max_hold_seconds: result.maxHoldSeconds,
      first_contraction_seconds: result.firstContractionSeconds,
      personal_best_seconds: result.personalBestSeconds,
      difficulty: result.difficulty,
      share_id: result.shareId ?? null,
    })
    .select("id")
    .single();
  if (error) throw error;
  await refreshData("training");
  return data.id;
};

/** Effort rating and notes, added on the summary screen. */
export const updateTrainingSessionFeedback = async (id: string, rating: number | null, notes: string | null) => {
  const { error } = await supabase.from("training_sessions").update({ rating, notes }).eq("id", id);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: ["training-sessions"] });
};

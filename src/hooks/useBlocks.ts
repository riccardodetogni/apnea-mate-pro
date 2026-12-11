import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Users the signed-in user has blocked (App Store guideline 1.2).
 *
 * The server enforces the part that matters: no direct messages either way
 * (trigger on messages), and no chat push or email from a blocked sender.
 * The client hides the rest: the blocked user's messages in group chats,
 * DMs with them, and their profile in Discover, user lists and search.
 * Who blocked you is never visible (RLS returns only your own rows).
 */
export const useBlocks = () => {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: blockedIds = [], isLoading } = useQuery({
    queryKey: ["user-blocks", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_blocks")
        .select("blocked_id")
        .eq("blocker_id", user!.id);
      if (error) throw error;
      return ((data || []) as unknown as { blocked_id: string }[]).map((r) => r.blocked_id);
    },
  });

  const blockedSet = useMemo(() => new Set(blockedIds), [blockedIds]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["user-blocks"] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
    qc.invalidateQueries({ queryKey: ["chat-messages"] });
  };

  const block = useMutation({
    mutationFn: async (blockedId: string) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("user_blocks")
        .insert({ blocker_id: user.id, blocked_id: blockedId });
      // Already blocked (primary key) is fine.
      if (error && error.code !== "23505") throw error;
    },
    onSuccess: invalidate,
  });

  const unblock = useMutation({
    mutationFn: async (blockedId: string) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("user_blocks")
        .delete()
        .eq("blocker_id", user.id)
        .eq("blocked_id", blockedId);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return {
    blockedIds,
    isBlocked: (userId: string | null | undefined) => !!userId && blockedSet.has(userId),
    loading: isLoading,
    block,
    unblock,
  };
};

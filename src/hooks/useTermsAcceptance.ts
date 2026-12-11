import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { TERMS_VERSION } from "@/lib/termsOfUse";

/** Whether the signed-in user accepted the current TERMS_VERSION, and a way to accept it. */
export const useTermsAcceptance = () => {
  const { user } = useAuth();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ["terms-acceptance", user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("terms_acceptances")
        .select("version")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return ((data as unknown as { version: string } | null)?.version ?? null) as string | null;
    },
  });

  const accept = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase.from("terms_acceptances").upsert(
        { user_id: user.id, version: TERMS_VERSION, accepted_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["terms-acceptance"] }),
  });

  return {
    /** undefined while loading or on error, so callers never gate on a failed read. */
    accepted: query.isSuccess ? query.data === TERMS_VERSION : undefined,
    accept,
  };
};

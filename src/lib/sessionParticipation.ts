import { supabase } from "@/integrations/supabase/client";

/**
 * The organizer joins their own session as a confirmed participant.
 *
 * session_participants INSERT RLS only accepts status 'pending' (the request
 * path, via rejoin_session); the creator's UPDATE policy then confirms the row.
 * CreateSession used to insert 'confirmed' directly: RLS rejected it with 403,
 * the error was ignored, and "I'm taking part too" never added the organizer.
 */
export async function joinOwnSession(
  sessionId: string,
  userId: string,
): Promise<{ error: Error | null }> {
  const { error: rpcError } = await supabase.rpc("rejoin_session", { _session_id: sessionId });
  if (rpcError) return { error: rpcError };

  const { data, error } = await supabase
    .from("session_participants")
    .update({ status: "confirmed" })
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .select("id");

  if (error) return { error };
  if (!data || data.length === 0) return { error: new Error("rls_blocked") };
  return { error: null };
}

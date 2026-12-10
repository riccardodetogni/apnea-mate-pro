import { supabase } from "@/integrations/supabase/client";

/**
 * Emails a group's owners/admins about a pending join request.
 *
 * In-app notifications and push for joins come from the database: the
 * trg_group_members_notify_join trigger fires on every group_members insert
 * (join request or open join), so the app must not create those rows too.
 * Only the email is sent from here, one send-group-notification call per
 * recipient.
 */
export async function emailOwnersOfJoinRequest(groupId: string, requesterId: string) {
  const [{ data: groupRow }, { data: admins }] = await Promise.all([
    supabase.from("groups").select("created_by").eq("id", groupId).single(),
    supabase
      .from("group_members")
      .select("user_id")
      .eq("group_id", groupId)
      .in("role", ["owner", "admin"])
      .eq("status", "approved"),
  ]);

  const ownerIds = new Set<string>((admins ?? []).map((a) => a.user_id));
  if (groupRow?.created_by) ownerIds.add(groupRow.created_by);
  ownerIds.delete(requesterId); // never email the requester

  await Promise.all(
    Array.from(ownerIds).map(async (ownerId) => {
      try {
        await supabase.functions.invoke("send-group-notification", {
          body: { type: "request_received", groupId, ownerId, requesterId },
        });
      } catch (e) {
        console.error("send-group-notification failed:", e);
      }
    }),
  );
}

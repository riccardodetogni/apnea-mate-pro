import { supabase } from "@/integrations/supabase/client";
import { createNotification } from "@/lib/notifications";
import { refreshData } from "@/lib/refreshData";
import { t } from "@/lib/i18n";

/**
 * Single code path for follow/unfollow. Previously duplicated inline in
 * useFollow, useDiscoverFreedivers and Search, with only the profile page
 * sending the new_follower notification.
 */
export async function followUser(currentUserId: string, targetUserId: string): Promise<void> {
  if (currentUserId === targetUserId) return;
  const { error } = await supabase
    .from("follows")
    .insert({ follower_id: currentUserId, following_id: targetUserId });
  if (error) throw error;
  // "From people you follow" depends on who you follow.
  void refreshData("sessions");

  // Best effort: the follow itself succeeded even if the notification fails.
  try {
    const { data: followerProfile } = await supabase
      .from("profiles")
      .select("name")
      .eq("user_id", currentUserId)
      .single();
    await createNotification({
      userId: targetUserId,
      type: "new_follower",
      title: t("nNewFollowerTitle"),
      message: t("nNewFollowerMsg", { name: followerProfile?.name || t("nSomeone") }),
      metadata: {
        user_id: currentUserId,
        user_name: followerProfile?.name || undefined,
      },
    });
  } catch (err) {
    console.error("new_follower notification failed:", err);
  }
}

export async function unfollowUser(currentUserId: string, targetUserId: string): Promise<void> {
  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", currentUserId)
    .eq("following_id", targetUserId);
  if (error) throw error;
  void refreshData("sessions");
}

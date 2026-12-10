import { supabase } from "@/integrations/supabase/client";
import { t } from "@/lib/i18n";
import { refreshData } from "@/lib/refreshData";

/** Group types that can carry the "partner verificato" badge. */
export const canRequestGroupVerification = (groupType: string | null | undefined) =>
  groupType === "school" || groupType === "diving_center";

/**
 * Flags an existing group as awaiting verification and alerts the admins.
 * RLS only lets the row's creator update `groups`, so a promoted admin gets
 * zero rows back: report that instead of showing a fake success.
 */
export async function requestGroupVerification(
  groupId: string,
  _groupName: string,
): Promise<{ error: string | null }> {
  const { data, error } = await supabase
    .from("groups")
    .update({ verification_requested: true })
    .eq("id", groupId)
    .select("id");

  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: t("verificationRequestNotAllowed") };

  // Admins are notified by the trg_groups_verification_request trigger: from
  // here the user_roles lookup came back empty for non-admins (RLS), so
  // nobody was ever told.
  void refreshData("groups");
  return { error: null };
}

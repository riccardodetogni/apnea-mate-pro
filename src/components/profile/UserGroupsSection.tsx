import { useState } from "react";
import { Users } from "lucide-react";
import { t } from "@/lib/i18n";
import { useMyGroups, useUserGroups } from "@/hooks/useMyGroups";
import { GroupMembershipCard } from "./GroupMembershipCard";

const COLLAPSED_COUNT = 5;

/**
 * "Scuole e gruppi" on another user's public profile: every public school,
 * diving center and club they belong to, with the ones the viewer shares
 * listed first. Long lists collapse to the first few. Hidden when the user is
 * in no group.
 */
export const UserGroupsSection = ({ userId }: { userId: string }) => {
  const { groups, loading } = useUserGroups(userId);
  const { groups: viewerGroups } = useMyGroups();
  const [expanded, setExpanded] = useState(false);

  if (loading || groups.length === 0) return null;

  const viewerGroupIds = new Set(viewerGroups.map((g) => g.id));
  // Stable sort keeps the alphabetical order within each half.
  const sorted = [...groups].sort(
    (a, b) => Number(viewerGroupIds.has(b.id)) - Number(viewerGroupIds.has(a.id)),
  );
  const visible = expanded ? sorted : sorted.slice(0, COLLAPSED_COUNT);

  return (
    <div className="mb-6">
      <h3 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
        <Users className="w-4 h-4" />
        {t("userGroupsTitle")}
      </h3>
      <div className="space-y-2">
        {visible.map((group) => (
          <GroupMembershipCard key={group.id} group={group} shared={viewerGroupIds.has(group.id)} />
        ))}
      </div>
      {sorted.length > COLLAPSED_COUNT && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="mt-2 text-xs text-primary font-medium hover:underline"
        >
          {expanded
            ? t("showFewerGroups")
            : t("showAllGroups").replace("{count}", String(sorted.length))}
        </button>
      )}
    </div>
  );
};

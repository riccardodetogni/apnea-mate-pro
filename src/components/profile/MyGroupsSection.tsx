import { useNavigate } from "react-router-dom";
import { Users } from "lucide-react";
import { t } from "@/lib/i18n";
import { useMyGroups } from "@/hooks/useMyGroups";
import { GroupMembershipCard } from "./GroupMembershipCard";

/**
 * "I tuoi gruppi" on the user's own profile: the schools, diving centers and
 * clubs they belong to. Read access to group_members is public, so this needs
 * no RLS work. Other users' profiles show the same cards via UserGroupsSection.
 */
export const MyGroupsSection = () => {
  const navigate = useNavigate();
  const { groups, loading } = useMyGroups();

  if (loading) return null;

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
          <Users className="w-4 h-4" />
          {t("yourGroups")}
        </h3>
        <button
          onClick={() => navigate("/groups")}
          className="text-xs text-primary font-medium hover:underline"
        >
          {t("viewAllGroups")}
        </button>
      </div>

      {groups.length === 0 ? (
        <button
          onClick={() => navigate("/groups")}
          className="w-full card-session !rounded-xl !p-4 text-left"
        >
          <div className="relative z-[1]">
            <p className="text-sm text-[hsl(var(--card-muted))]">{t("noGroupsYet")}</p>
            <p className="text-xs text-primary font-medium mt-1">{t("exploreGroups")}</p>
          </div>
        </button>
      ) : (
        <div className="space-y-2">
          {groups.map((group) => (
            <GroupMembershipCard key={group.id} group={group} />
          ))}
        </div>
      )}
    </div>
  );
};

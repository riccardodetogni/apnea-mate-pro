import { useNavigate } from "react-router-dom";
import { MapPin, CheckCircle, ChevronRight } from "lucide-react";
import { t } from "@/lib/i18n";
import type { MyGroup } from "@/hooks/useMyGroups";

type BadgeKey = "schoolPartner" | "divingCenterPartner" | "verifiedClub";

const badgeKey = (group: MyGroup): BadgeKey | null => {
  if (!group.verified) return null;
  if (group.group_type === "school") return "schoolPartner";
  if (group.group_type === "diving_center") return "divingCenterPartner";
  return "verifiedClub";
};

interface GroupMembershipCardProps {
  group: MyGroup;
  /** The viewer is also a member: shown as an "In comune" chip. */
  shared?: boolean;
}

/** Compact group row used by the profile group lists (own and public). */
export const GroupMembershipCard = ({ group, shared = false }: GroupMembershipCardProps) => {
  const navigate = useNavigate();
  const badge = badgeKey(group);
  const isStaff = group.role === "owner" || group.role === "admin";

  return (
    <button
      onClick={() => navigate(`/groups/${group.id}`)}
      className="w-full card-session !rounded-xl !p-3 text-left"
    >
      <div className="relative z-[1] flex items-center gap-3">
        <div className="w-10 h-10 rounded-full avatar-gradient overflow-hidden flex items-center justify-center text-white font-bold shrink-0">
          {group.avatar_url ? (
            <img src={group.avatar_url} alt={group.name} className="w-full h-full object-cover" />
          ) : (
            group.name.charAt(0).toUpperCase()
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="font-medium text-card-foreground text-sm truncate">{group.name}</p>
            {group.verified && <CheckCircle className="w-3.5 h-3.5 text-primary shrink-0" />}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-xs text-[hsl(var(--card-muted))]">
            {group.location && (
              <span className="inline-flex items-center gap-1 min-w-0">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{group.location}</span>
              </span>
            )}
            {badge && (
              <span className="px-1.5 py-0.5 rounded-full bg-[hsl(var(--badge-blue-bg))] text-[hsl(var(--card-soft))]">
                {t(badge)}
              </span>
            )}
            {isStaff && (
              <span className="px-1.5 py-0.5 rounded-full bg-primary/10 text-primary">
                {t(group.role === "owner" ? "groupRoleOwner" : "groupRoleAdmin")}
              </span>
            )}
            {shared && (
              <span className="px-1.5 py-0.5 rounded-full bg-primary/10 text-primary">
                {t("sharedGroupBadge")}
              </span>
            )}
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-[hsl(var(--card-muted))] shrink-0" />
      </div>
    </button>
  );
};

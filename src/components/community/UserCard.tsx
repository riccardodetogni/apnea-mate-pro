import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Award, MapPin, UserCheck } from "lucide-react";
import { t } from "@/lib/i18n";

export interface UserCardUser {
  user_id: string;
  name: string;
  last_name?: string | null;
  avatar_url?: string | null;
  location?: string | null;
  role?: string | null;
  /** Optional one-liner shown under the location (Discover's activity summary). */
  activitySummary?: string | null;
}

interface UserCardProps {
  user: UserCardUser;
  isFollowing: boolean;
  onToggleFollow: () => void;
  onGoToProfile: () => void;
  followDisabled?: boolean;
}

const RoleBadge = ({ role }: { role: string | null | undefined }) => {
  if (role === "instructor") {
    return (
      <Badge variant="secondary" className="bg-accent text-accent-foreground">
        <Award className="w-3 h-3 mr-1" />
        {t("instructor")}
      </Badge>
    );
  }
  if (role === "certified") {
    return (
      <Badge variant="secondary" className="bg-white/10 text-primary">
        <UserCheck className="w-3 h-3 mr-1" />
        {t("certifiedBadge")}
      </Badge>
    );
  }
  return null;
};

/** Shared person card (Discover, all-users directory): avatar, role, follow + profile actions. */
export const UserCard = ({ user, isFollowing, onToggleFollow, onGoToProfile, followDisabled }: UserCardProps) => (
  <div className="bg-card border border-white/8 rounded-xl p-4">
    <div className="flex items-start gap-3">
      <Avatar className="w-12 h-12">
        <AvatarImage src={user.avatar_url || undefined} alt={user.name} />
        <AvatarFallback className="bg-white/10 text-primary">
          {user.name.charAt(0).toUpperCase()}
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-card-foreground truncate">
            {`${user.name}${user.last_name ? ` ${user.last_name}` : ""}`}
          </h3>
          <RoleBadge role={user.role} />
        </div>

        {user.location && (
          <div className="flex items-center gap-1 text-sm text-white/55 mt-0.5">
            <MapPin className="w-3 h-3" />
            <span className="truncate">{user.location}</span>
          </div>
        )}

        {user.activitySummary && (
          <p className="text-sm text-white/55 mt-1">🏊 {user.activitySummary}</p>
        )}
      </div>
    </div>

    <div className="flex gap-2 mt-4">
      <Button
        variant={isFollowing ? "outline" : "default"}
        size="sm"
        className="flex-1"
        onClick={onToggleFollow}
        disabled={followDisabled}
      >
        {isFollowing ? t("followed") : t("follow")}
      </Button>
      <Button variant="outline" size="sm" className="flex-1" onClick={onGoToProfile}>
        {t("goToProfile")}
      </Button>
    </div>
  </div>
);

export const UserCardSkeleton = () => (
  <div className="bg-card border border-white/8 rounded-xl p-4">
    <div className="flex items-start gap-3">
      <Skeleton className="w-12 h-12 rounded-full" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-40" />
      </div>
    </div>
    <div className="flex gap-2 mt-4">
      <Skeleton className="h-9 flex-1" />
      <Skeleton className="h-9 flex-1" />
    </div>
  </div>
);

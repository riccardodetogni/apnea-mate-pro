import { useEffect, useState } from "react";
import { useBlocks } from "@/hooks/useBlocks";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Input } from "@/components/ui/input";
import { LoadMore } from "@/components/common/LoadMore";
import { UserCard, UserCardSkeleton } from "@/components/community/UserCard";
import { useAllProfiles } from "@/hooks/useAllProfiles";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { followUser, unfollowUser } from "@/lib/follows";
import { t } from "@/lib/i18n";
import { ArrowLeft, Search, Users } from "lucide-react";

/** /users — the full, paginated directory of visible Apnea Mate profiles. */
const AllUsers = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<Set<string>>(new Set());

  // Debounce typing before hitting the server-side filter.
  useEffect(() => {
    const id = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(id);
  }, [query]);

  const { users: allUsers, loading, hasMore, loadMore, isLoadingMore, setFollowing } = useAllProfiles(search);
  const { isBlocked } = useBlocks();
  const users = allUsers.filter((u) => !isBlocked(u.user_id));

  const toggleFollow = async (targetId: string, isFollowing: boolean) => {
    if (!user || busy.has(targetId)) return;
    setBusy((prev) => new Set(prev).add(targetId));
    setFollowing(targetId, !isFollowing);
    try {
      if (isFollowing) await unfollowUser(user.id, targetId);
      else await followUser(user.id, targetId);
    } catch (err) {
      console.error("Error toggling follow:", err);
      setFollowing(targetId, isFollowing);
      toast({ title: t("error"), description: t("cannotCompleteAction"), variant: "destructive" });
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(targetId);
        return next;
      });
    }
  };

  return (
    <AppLayout>
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-full bg-muted/30 flex items-center justify-center hover:bg-muted/50 transition-colors"
          aria-label={t("back")}
        >
          <ArrowLeft className="w-5 h-5 text-foreground" />
        </button>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-foreground">{t("allUsers")}</h1>
          <p className="text-xs text-muted-foreground">{t("allUsersSubtitle")}</p>
        </div>
      </div>

      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder={t("searchUsersPlaceholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-10"
        />
      </div>

      <div className="space-y-3">
        {loading ? (
          <>
            <UserCardSkeleton />
            <UserCardSkeleton />
            <UserCardSkeleton />
          </>
        ) : users.length > 0 ? (
          users.map((u) => (
            <UserCard
              key={u.id}
              user={u}
              isFollowing={u.isFollowing}
              followDisabled={busy.has(u.user_id)}
              onToggleFollow={() => toggleFollow(u.user_id, u.isFollowing)}
              onGoToProfile={() => navigate(`/users/${u.user_id}`, { state: { from: "/users" } })}
            />
          ))
        ) : (
          <div className="text-center py-12">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-secondary flex items-center justify-center">
              <Users className="w-8 h-8 text-muted-foreground" />
            </div>
            <p className="text-muted-foreground">{t("noUsersFound")}</p>
          </div>
        )}
        <LoadMore hasMore={hasMore} isLoading={isLoadingMore} onLoadMore={loadMore} />
      </div>
    </AppLayout>
  );
};

export default AllUsers;

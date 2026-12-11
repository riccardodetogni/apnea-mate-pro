import { useNavigate } from "react-router-dom";
import { useBlocks } from "@/hooks/useBlocks";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Search, Users } from "lucide-react";
import { useDiscoverFreedivers, SuggestedUser } from "@/hooks/useDiscoverFreedivers";
import { UserCard, UserCardSkeleton } from "@/components/community/UserCard";
import { useToast } from "@/hooks/use-toast";
import { t } from "@/lib/i18n";

const DiscoverFreedivers = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    suggestions: allSuggestions,
    loading,
    followingIds,
    followsNobody,
    searchQuery,
    setSearchQuery,
    toggleFollow,
  } = useDiscoverFreedivers();
  const { isBlocked } = useBlocks();
  const suggestions = allSuggestions.filter((u) => !isBlocked(u.user_id));

  const handleFollow = async (user: SuggestedUser) => {
    const { success, isNowFollowing } = await toggleFollow(user.user_id);

    if (success) {
      toast({
        title: isNowFollowing ? `${t("nowFollowing")} ${user.name}` : `${t("noLongerFollowing")} ${user.name}`,
        description: isNowFollowing
          ? t("sessionsWillAppear")
          : undefined,
      });
    } else {
      toast({
        title: t("error"),
        description: t("cannotCompleteAction"),
        variant: "destructive",
      });
    }
  };

  const handleGoToProfile = (userId: string) => {
    navigate(`/users/${userId}`);
  };

  return (
    <AppLayout>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button aria-label={t("back")}
          onClick={() => navigate("/community")}
          className="p-2 -ml-2 hover:bg-secondary rounded-full transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-bold">{t("discoverFreedivers")}</h1>
      </div>

      {/* Search */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder={t("searchFreedivers")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10"
        />
      </div>

      {/* Suggestions hide people you already follow; the directory lists everyone. */}
      <Button variant="outline" className="w-full mb-6 gap-2" onClick={() => navigate("/users")}>
        <Users className="w-4 h-4" />
        {t("viewAllUsers")}
      </Button>

      {/* Gentle suggestion for new users */}
      {followsNobody && !loading && (
        <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 mb-6">
          <div className="flex items-start gap-3">
            <Users className="w-5 h-5 text-primary mt-0.5" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t("followAtLeastOne")}
              </p>
              <p className="text-sm text-muted-foreground mt-0.5">
                {t("followAtLeastOneDesc")}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Section header */}
      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-4">
        {t("suggestedForYou")}
      </h2>

      {/* User list */}
      <div className="space-y-3">
        {loading ? (
          <>
            <UserCardSkeleton />
            <UserCardSkeleton />
            <UserCardSkeleton />
          </>
        ) : suggestions.length > 0 ? (
          suggestions.map((user) => (
            <UserCard
              key={user.id}
              user={user}
              isFollowing={followingIds.has(user.user_id)}
              onToggleFollow={() => handleFollow(user)}
              onGoToProfile={() => handleGoToProfile(user.user_id)}
            />
          ))
        ) : (
          <div className="text-center py-12">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-secondary flex items-center justify-center">
              <Users className="w-8 h-8 text-muted-foreground" />
            </div>
            <p className="text-muted-foreground">
              {searchQuery
                ? t("noFreediversFound")
                : t("noSuggestionsNow")}
            </p>
            {searchQuery && (
              <Button
                variant="link"
                className="mt-2"
                onClick={() => setSearchQuery("")}
              >
                {t("showAllSuggestions")}
              </Button>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
};

export default DiscoverFreedivers;

import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { GroupCard } from "@/components/community/GroupCard";
import { GroupFilterChips, GroupFilter } from "@/components/groups/GroupFilterChips";

import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { useGroups } from "@/hooks/useGroups";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Plus, Loader2, Search } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { LoadMore } from "@/components/common/LoadMore";
import { useLocationWhen, calculateDistance } from "@/hooks/useUserLocation";

/** Same radius as the Community "nearby" toggle (its saved setting, else 150 km). */
const nearbyRadiusKm = (): number => {
  try {
    const saved = JSON.parse(localStorage.getItem("apnea-mate-community-filters-v5") || "null");
    if (typeof saved?.radiusKm === "number" && saved.radiusKm > 0) return saved.radiusKm;
  } catch {
    // Invalid storage
  }
  return 150;
};

const Groups = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const { groups, rawGroups, loading, joinGroup, hasMore, loadMore, loadAll, isLoadingMore } = useGroups();
  
  const [joiningGroupId, setJoiningGroupId] = useState<string | null>(null);
  const [filter, setFilter] = useState<GroupFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  // "Nearby" used to be a no-op. Groups now store coordinates (create/manage map
  // picker); the position is only asked for once this filter is picked.
  const nearby = useLocationWhen(filter === "nearby");
  const radiusKm = useMemo(() => nearbyRadiusKm(), []);

  // Search and filters run client-side, so they need the whole list
  const filtersActive = filter !== "all" || searchQuery.trim().length > 0;
  useEffect(() => {
    if (filtersActive && hasMore) loadAll();
  }, [filtersActive, hasMore, loadAll]);

  const handleJoinGroup = async (groupId: string) => {
    if (!user) {
      toast({ title: t("mustLoginToJoin"), variant: "destructive" });
      return;
    }
    if (joiningGroupId) return;
    setJoiningGroupId(groupId);
    const { error, isPending } = await joinGroup(groupId);
    setJoiningGroupId(null);
    if (error) {
      toast({ title: t("error"), description: error.message, variant: "destructive" });
    } else if (isPending) {
      toast({ title: t("requestSentGroup"), description: t("waitingApprovalGroup") });
    } else {
      toast({ title: t("subscriptionDone") });
    }
  };

  const filteredGroups = useMemo(() => {
    let result = groups;

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(g =>
        g.name.toLowerCase().includes(query) ||
        g.activityType.toLowerCase().includes(query)
      );
    }

    switch (filter) {
      case "schools":
        result = result.filter(g => g.groupType === 'school');
        break;
      case "divingCenters":
        result = result.filter(g => g.groupType === 'diving_center');
        break;
      case "myGroups":
        result = result.filter(g => g.isMember);
        break;
      case "nearby": {
        const here = nearby.location;
        if (!here) return [];
        const coords = new Map(rawGroups.map((g) => [g.id, g]));
        result = result
          .map((g) => {
            const raw = coords.get(g.id);
            if (raw?.latitude == null || raw?.longitude == null) return null;
            const km = calculateDistance(here.latitude, here.longitude, Number(raw.latitude), Number(raw.longitude));
            return { ...g, distanceKm: Math.round(km) };
          })
          .filter((g): g is NonNullable<typeof g> => g !== null && g.distanceKm <= radiusKm)
          .sort((a, b) => a.distanceKm - b.distanceKm);
        break;
      }
    }

    return result;
  }, [groups, rawGroups, filter, searchQuery, nearby.location, radiusKm]);

  return (
    <AppLayout>
      {/* Header */}
      <header className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t("navGroups")}</h1>
          <p className="text-sm text-muted mt-0.5">{t("groupsNearYou")}</p>
        </div>
        <Button
          onClick={() => navigate("/create/group")}
          size="sm"
          className="gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {t("create")}
        </Button>
      </header>

      {/* Search */}
      <div className="mb-4 relative">
        <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder={t("searchGroupsPlaceholder")}
          className="pl-9"
        />
      </div>

      {/* Filter Chips */}
      <div className="mb-6">
        <GroupFilterChips activeFilter={filter} onFilterChange={setFilter} />
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : filter === "nearby" && nearby.loading ? (
        <div className="flex items-center justify-center h-40 gap-2 text-muted">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
          {t("nearbyGroupsLocating")}
        </div>
      ) : filter === "nearby" && !nearby.location ? (
        <div className="text-center py-12 space-y-3">
          <p className="text-muted">{t("nearbyGroupsNoLocation")}</p>
          <Button variant="outline" size="sm" onClick={nearby.retry}>
            {t("retry")}
          </Button>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-muted">
            {filter === "nearby" ? t("nearbyGroupsEmpty", { radius: radiusKm }) : t("noGroupsFound")}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGroups.map(group => (
            <div key={group.id} className="animate-fade-in">
              <GroupCard
                id={group.id}
                name={group.name}
                initial={group.initial}
                memberCount={group.memberCount}
                activityType={group.activityType}
                tags={group.tags}
                distanceKm={group.distanceKm}
                isMember={group.isMember}
                isPending={group.isPending}
                isVerified={group.isVerified}
                isInstructorLed={group.isInstructorLed}
                groupType={group.groupType}
                avatarUrl={group.avatarUrl}
                joining={joiningGroupId === group.id}
                onJoin={!group.isMember && !group.isPending ? () => handleJoinGroup(group.id) : undefined}
                onViewProfile={() => navigate(`/groups/${group.id}`)}
              />
            </div>
          ))}
          <LoadMore hasMore={hasMore} isLoading={isLoadingMore} onLoadMore={loadMore} />
        </div>
      )}
    </AppLayout>
  );
};

export default Groups;
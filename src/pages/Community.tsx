import { useState, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { CommunityHeader } from "@/components/community/CommunityHeader";
import { SearchBar } from "@/components/community/SearchBar";
import { SearchResults } from "@/components/community/SearchResults";
import { SectionHeader } from "@/components/community/SectionHeader";
import { SessionCard } from "@/components/community/SessionCard";
import { GroupCard } from "@/components/community/GroupCard";
import { EventCard } from "@/components/community/EventCard";
import { CourseCard } from "@/components/community/CourseCard";
import { EmptyCard } from "@/components/community/EmptyCard";
import { SafetyWarningModal } from "@/components/community/SafetyWarningModal";
import { SessionFilters, SessionFilterState, defaultSessionFilters } from "@/components/community/SessionFilters";
import { useSessions, useSessionsFromFollowing, SessionWithDetails } from "@/hooks/useSessions";
import { useGroups, GroupWithDetails } from "@/hooks/useGroups";
import { useEvents } from "@/hooks/useEvents";
import { useCourses } from "@/hooks/useCourses";
import { useSearch, type SearchResultItem } from "@/hooks/useSearch";
import { useCommunityContext } from "@/hooks/useCommunityContext";
import { useVerifiedGroups } from "@/hooks/useVerifiedGroups";
import { useProfile } from "@/hooks/useProfile";
import { t } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { applySessionFilters } from "@/lib/sessionFilters";

const Community = () => {
  const navigate = useNavigate();
  
  const { toast } = useToast();
  
  // Community context with user info, location, and permissions
  const {
    user,
    loading: contextLoading,
    isCertified,
    filters,
    toggleNearbyFilter,
    canJoinSession,
    isWithinRadius,
    getDistanceKm,
    location,
    requestLocation,
  } = useCommunityContext();

  const { canCreateEventsOrCourses } = useVerifiedGroups();
  const { isAdmin } = useProfile();
  const canCreateEvents = canCreateEventsOrCourses || isAdmin;

  // Data hooks
  const { 
    sessions, 
    rawSessions,
    loading: sessionsLoading, 
    joinSession,
    refetch: refetchSessions,
    loadAll: loadAllSessions,
    hasMore: hasMoreSessions,
  } = useSessions({ excludeJoined: false, pageSize: 12 });
  
  const { 
    sessions: followingSessions, 
    rawSessions: rawFollowingSessions,
    loading: followingLoading,
    joinSession: joinFollowingSession,
    refetch: refetchFollowingSessions,
  } = useSessionsFromFollowing();
  
  const { 
    groups, 
    loading: groupsLoading, 
    joinGroup,
    refetch: refetchGroups,
    loadAll: loadAllGroups,
    hasMore: hasMoreGroups,
  } = useGroups();

  const { events, loading: eventsLoading } = useEvents(undefined, { pageSize: 12 });
  const { courses, loading: coursesLoading } = useCourses(undefined, { pageSize: 12 });

  
  const searchState = useSearch({ location, requestLocation });
  const { search } = searchState;

  // Local state
  const [joiningSession, setJoiningSession] = useState<string | null>(null);
  const [joiningGroup, setJoiningGroup] = useState<string | null>(null);
  const [sessionFilters, setSessionFilters] = useState<SessionFilterState>(defaultSessionFilters);
  const [safetyModal, setSafetyModal] = useState<{
    open: boolean;
    session: SessionWithDetails | null;
    fromFollowing: boolean;
  }>({ open: false, session: null, fromFollowing: false });

  // React Query handles refetchOnWindowFocus automatically

  // Groups are split into "my groups" / "available", so the whole list is needed
  useEffect(() => {
    if (hasMoreGroups) loadAllGroups();
  }, [hasMoreGroups, loadAllGroups]);

  // Client-side session filters must see every session, not just the first page
  const sessionFiltersActive =
    JSON.stringify(sessionFilters) !== JSON.stringify(defaultSessionFilters) || filters.nearbyOnly;
  useEffect(() => {
    if (sessionFiltersActive && hasMoreSessions) loadAllSessions();
  }, [sessionFiltersActive, hasMoreSessions, loadAllSessions]);

  // Handle session join with safety check
  const handleJoinSession = useCallback((session: SessionWithDetails, fromFollowing = false) => {
    const { requiresWarning } = canJoinSession(session.rawLevel);
    
    if (requiresWarning) {
      setSafetyModal({ open: true, session, fromFollowing });
    } else {
      // Show safety warning for all sessions (safety-first)
      setSafetyModal({ open: true, session, fromFollowing });
    }
  }, [canJoinSession]);

  // Confirm join after safety acknowledgement
  const confirmJoinSession = async () => {
    if (!safetyModal.session) return;
    
    setJoiningSession(safetyModal.session.id);
    
    const joinFn = safetyModal.fromFollowing ? joinFollowingSession : joinSession;
    const { error } = await joinFn(safetyModal.session.id);
    
    setJoiningSession(null);
    setSafetyModal({ open: false, session: null, fromFollowing: false });
    
    if (error) {
      if (error.message?.includes('duplicate')) {
        toast({
          title: t("alreadyJoined"),
          description: t("alreadyJoinedDesc"),
          variant: "destructive",
        });
      } else {
        toast({
          title: t("error"),
          description: t("cannotJoinSession"),
          variant: "destructive",
        });
      }
    } else {
      const isCreator = safetyModal.session?.creatorId === user?.id;
      toast({
        title: isCreator ? t("youJoined") : t("requestSent"),
        description: isCreator 
          ? t("youJoinedDesc")
          : t("requestSentDesc"),
      });
    }
  };

  const handleJoinGroup = async (group: GroupWithDetails) => {
    if (joiningGroup) return;
    setJoiningGroup(group.id);
    const { error, isPending } = await joinGroup(group.id);
    setJoiningGroup(null);
    
    if (error) {
      if (error.message?.includes('duplicate')) {
        toast({
          title: t("alreadyMember"),
          description: t("alreadyMemberDesc"),
          variant: "destructive",
        });
      } else {
        toast({
          title: t("error"),
          description: t("cannotJoinGroup"),
          variant: "destructive",
        });
      }
    } else if (isPending) {
      toast({
        title: t("requestSentCommunity"),
        description: t("adminWillEvaluate"),
      });
    } else {
      toast({
        title: t("subscribedGroup"),
        description: t("joinedGroupDesc"),
      });
    }
  };

  const handleSearch = useCallback((query: string) => {
    search(query);
  }, [search]);

  const handleSessionClick = (sessionId: string) => {
    navigate(`/sessions/${sessionId}`, { state: { from: '/community' } });
  };

  const handleGroupClick = (groupId: string) => {
    navigate(`/groups/${groupId}`, { state: { from: '/community' } });
  };

  const handleOpenResult = (item: SearchResultItem) => {
    const state = { from: '/community' };
    switch (item.kind) {
      case "session": return navigate(`/sessions/${item.id}`, { state });
      case "event": return navigate(`/events/${item.id}`, { state });
      case "course": return navigate(`/courses/${item.id}`, { state });
      case "group": return navigate(`/groups/${item.id}`, { state });
      case "spot": return navigate(`/spots/${item.id}`, { state });
      case "person": return item.user_id ? navigate(`/users/${item.user_id}`, { state }) : undefined;
    }
  };

  if (contextLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-muted">{t("loading")}</div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  // Filter and sort sessions

  // Filter and sort sessions (keep all sessions, don't filter out joined)
  const getFilteredSortedSessions = (sessionsList: typeof sessions, rawSessionsList: typeof rawSessions) => {
    // Map formatted sessions to their raw data for location info
    const rawMap = new Map(rawSessionsList.map(s => [s.id, s]));
    
    // Add distance info to each session (don't filter out joined sessions)
    const withDistance = sessionsList.map(s => {
      const raw = rawMap.get(s.id);
      const lat = raw?.spot?.latitude ?? null;
      const lon = raw?.spot?.longitude ?? null;
      const distance = getDistanceKm(lat, lon);
      return { ...s, distanceKm: distance, lat, lon };
    });

    // Apply radius filter only if nearbyOnly is enabled
    const filtered = filters.nearbyOnly 
      ? withDistance.filter(s => isWithinRadius(s.lat, s.lon))
      : withDistance;

    // Sort by event date ASC, then by distance as tiebreaker; drop past sessions defensively
    const nowMs = Date.now();
    return filtered
      .filter((s) => {
        const dt = (s as any).rawDateTime;
        return typeof dt === "string" && new Date(dt).getTime() >= nowMs;
      })
      .sort((a, b) => {
        const da = new Date((a as any).rawDateTime).getTime();
        const db = new Date((b as any).rawDateTime).getTime();
        if (da !== db) return da - db;
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
        return 0;
      });

  };

  const availableSessions = getFilteredSortedSessions(sessions, rawSessions);
  const availableFollowingSessions = getFilteredSortedSessions(followingSessions, rawFollowingSessions);

  const filteredSessions = applySessionFilters(availableSessions, sessionFilters);

  const myGroups = groups.filter(g => g.isMember);
  const availableGroups = groups.filter(g => !g.isMember && !g.isPending);

  const SessionSkeleton = () => (
    <div className="min-w-[280px] max-w-[280px] rounded-2xl border border-border p-4 space-y-3">
      <div className="flex gap-2">
        <Skeleton className="h-6 w-16 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-5 w-full" />
      <div className="flex gap-2">
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="h-6 w-16 rounded-full" />
      </div>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-8 rounded-full" />
          <Skeleton className="h-4 w-20" />
        </div>
        <Skeleton className="h-8 w-20 rounded-full" />
      </div>
    </div>
  );

  const GroupSkeleton = () => (
    <div className="min-w-[200px] max-w-[200px] rounded-2xl border border-border p-4 space-y-3">
      <Skeleton className="h-12 w-12 rounded-xl" />
      <Skeleton className="h-5 w-full" />
      <Skeleton className="h-4 w-24" />
      <div className="flex gap-2">
        <Skeleton className="h-6 w-16 rounded-full" />
        <Skeleton className="h-6 w-14 rounded-full" />
      </div>
    </div>
  );

  return (
    <AppLayout>
      {/* Header */}
      <CommunityHeader />

      {/* Search */}
      <SearchBar 
        onSearch={handleSearch}
        loading={searchState.loading}
        value={searchState.query}
        nearbyFilterActive={filters.nearbyOnly}
        onToggleNearbyFilter={toggleNearbyFilter}
      />

      {/* Search Results */}
      {searchState.query.trim() && (
        <SearchResults search={searchState} onOpen={handleOpenResult} />
      )}

      {/* Sessions for you */}
      <SectionHeader 
        title={t("sessionsForYou")}
        actionLabel={t("viewAll")}
        onAction={() => navigate("/sessions")}
      />
      <SessionFilters
        sessions={availableSessions}
        filters={sessionFilters}
        onFiltersChange={setSessionFilters}
      />
      <div className="scroll-row">
        {sessionsLoading ? (
          <>
            <SessionSkeleton />
            <SessionSkeleton />
          </>
        ) : filteredSessions.length > 0 ? (
          filteredSessions.map((session) => (
            <SessionCard
              key={session.id}
              {...session}
              showJoinButton={!session.isFull && !session.isJoined && !session.isPending}
              onJoin={() => handleJoinSession(session, false)}
              onDetails={() => handleSessionClick(session.id)}
              onClick={() => handleSessionClick(session.id)}
            />
          ))
        ) : filters.nearbyOnly ? (
          <EmptyCard
            message={t("noSessionNearby").replace("{radius}", String(filters.radiusKm))}
            actionLabel={t("showAll")}
            onAction={toggleNearbyFilter}
          />
        ) : (
          <EmptyCard
            message={t("noSessionsAvailable")}
            actionLabel={t("createASession")}
            onAction={() => navigate("/create/session")}
          />
        )}
      </div>

      {/* From people you follow */}
      <div className="mt-4">
        <SectionHeader 
          title={t("fromPeopleYouFollow")} 
          actionLabel={t("viewAll")}
          onAction={() => navigate("/sessions/following")}
        />
        <div className="scroll-row">
          {followingLoading ? (
            <>
              <SessionSkeleton />
              <SessionSkeleton />
            </>
          ) : availableFollowingSessions.length > 0 ? (
            availableFollowingSessions.map((session) => (
              <SessionCard
                key={session.id}
                {...session}
                showJoinButton={!session.isFull && !session.isJoined && !session.isPending}
                onJoin={() => handleJoinSession(session, true)}
                onDetails={() => handleSessionClick(session.id)}
                onClick={() => handleSessionClick(session.id)}
              />
            ))
          ) : (
            <EmptyCard
              message={t("noMoreSessions")}
              actionLabel={t("exploreFreedivers")}
              onAction={() => navigate("/discover")}
            />
          )}
        </div>
      </div>

      {/* Upcoming Events */}
      <div className="mt-4">
        <SectionHeader 
          title={t("upcomingEvents")} 
          actionLabel={t("viewAll")}
          onAction={() => navigate("/events")}
        />
        <div className="scroll-row">
          {eventsLoading ? (
            <>
              <Skeleton className="min-w-[280px] h-[180px] rounded-2xl" />
              <Skeleton className="min-w-[280px] h-[180px] rounded-2xl" />
            </>
          ) : events.length > 0 ? (
            events.map(event => (
              <EventCard
                key={event.id}
                event={event}
                onClick={() => navigate(`/events/${event.id}`)}
              />
            ))
          ) : (
            <EmptyCard
              message={t("noEvents")}
              actionLabel={canCreateEvents ? t("createEvent") : undefined}
              onAction={canCreateEvents ? () => navigate("/create/event") : undefined}
            />
          )}
        </div>
      </div>

      {/* Available Courses */}
      <div className="mt-4">
        <SectionHeader 
          title={t("availableCoursesSection")} 
          actionLabel={t("viewAll")}
          onAction={() => navigate("/courses")}
        />
        <div className="scroll-row">
          {coursesLoading ? (
            <>
              <Skeleton className="min-w-[280px] h-[180px] rounded-2xl" />
              <Skeleton className="min-w-[280px] h-[180px] rounded-2xl" />
            </>
          ) : courses.length > 0 ? (
            courses.map(course => (
              <CourseCard
                key={course.id}
                course={course}
                onClick={() => navigate(`/courses/${course.id}`)}
              />
            ))
          ) : (
            <EmptyCard
              message={t("noCourses")}
              actionLabel={canCreateEvents ? t("createCourse") : undefined}
              onAction={canCreateEvents ? () => navigate("/create/course") : undefined}
            />
          )}
        </div>
      </div>

      {/* Your groups */}
      {myGroups.length > 0 && (
        <div className="mt-4">
          <SectionHeader 
            title={t("yourGroups")} 
            actionLabel={t("viewAllGroups")}
            onAction={() => navigate("/groups")}
          />
          <div className="scroll-row">
            {myGroups.map((group) => (
              <GroupCard
                key={group.id}
                {...group}
                onViewProfile={() => handleGroupClick(group.id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Groups near you */}
      <div className="mt-4">
        <SectionHeader 
          title={t("groupsNearYou")} 
          actionLabel={t("viewAllGroups")}
          onAction={() => navigate("/groups")}
        />
        <div className="scroll-row">
          {groupsLoading ? (
            <>
              <GroupSkeleton />
              <GroupSkeleton />
            </>
          ) : availableGroups.length > 0 ? (
            availableGroups.map((group) => (
              <GroupCard
                key={group.id}
                {...group}
                joining={joiningGroup === group.id}
                onJoin={!group.isMember && !group.isPending ? () => handleJoinGroup(group) : undefined}
                onViewProfile={() => handleGroupClick(group.id)}
              />
            ))
          ) : (
            <EmptyCard
              message={myGroups.length > 0 ? t("noOtherGroups") : t("noGroupsAvailable")}
              actionLabel={t("createAGroup")}
              onAction={() => navigate("/create/group")}
            />
          )}
        </div>
      </div>

      {/* Safety Warning Modal */}
      <SafetyWarningModal
        open={safetyModal.open}
        onClose={() => setSafetyModal({ open: false, session: null, fromFollowing: false })}
        onConfirm={confirmJoinSession}
        sessionTitle={safetyModal.session?.title || ""}
        sessionLevel={safetyModal.session?.rawLevel || "all_levels"}
        userCertified={isCertified}
        loading={!!joiningSession}
      />
    </AppLayout>
  );
};

export default Community;

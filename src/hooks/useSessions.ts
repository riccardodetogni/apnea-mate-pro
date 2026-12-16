import { useCallback, useEffect, useRef } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshData } from "@/lib/refreshData";
import { useAuth } from "@/contexts/AuthContext";
import { format } from "date-fns";
import { t, mapSessionType, mapEnvironmentType } from "@/lib/i18n";
import { dateFnsLocale } from "@/lib/dateLocale";
import { fullName } from "@/lib/format";
import { uniqueChannel } from "@/lib/realtime";

const sel = (s: string): string => s;

export const SESSIONS_PAGE_SIZE = 24;

export interface Session {
  id: string;
  creator_id: string;
  spot_id: string | null;
  title: string;
  description: string | null;
  session_type: string;
  level: string;
  date_time: string;
  duration_minutes: number;
  max_participants: number;
  is_public: boolean;
  status: string;
  created_at: string;
  cover_image_url: string | null;
  spot?: {
    id: string;
    name: string;
    environment_type: string;
    location: string;
    latitude?: number | null;
    longitude?: number | null;
    cover_image_url?: string | null;
  } | null;
  creator?: {
    name: string;
    last_name: string | null;
    avatar_url: string | null;
    user_id: string;
  } | null;

  creatorRole?: "user" | "instructor" | "instructorF";
  participants_count?: number;
  is_joined?: boolean;
  distance_km?: number | null;
}

export interface SessionWithDetails {
  id: string;
  spotName: string;
  environmentType: string;
  sessionType: string;
  dateTime: string;
  title: string;
  level: "beginner" | "intermediate" | "advanced" | "allLevels";
  spotsAvailable: number;
  spotsTotal: number;
  creatorName: string;
  creatorInitial: string;
  creatorRole: "user" | "instructor" | "instructorF";
  creatorId: string;
  isJoined: boolean;
  isPending: boolean;
  isFull: boolean;
  isPaid: boolean;
  distanceKm: number | null;
  rawLevel: string;
  rawDateTime: string;
  groupName?: string | null;
  groupAvatar?: string | null;
  groupVerified?: boolean;
  coverImageUrl?: string | null;
}

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const formatSessionDateTime = (dateTime: string, durationMinutes: number): string => {
  const date = new Date(dateTime);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  
  let dayStr: string;
  if (date.toDateString() === now.toDateString()) {
    dayStr = t("today");
  } else if (date.toDateString() === tomorrow.toDateString()) {
    dayStr = t("tomorrow");
  } else {
    // "Mer 17 Dic" / "Wed 17 Dec": date-fns abbreviations, capitalised as before.
    const locale = dateFnsLocale();
    dayStr = `${capitalize(format(date, "EEE", { locale }))} ${date.getDate()} ${capitalize(format(date, "MMM", { locale }))}`;
  }
  
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  
  const durationHours = Math.floor(durationMinutes / 60);
  const durationMins = durationMinutes % 60;
  const durationStr = durationMins > 0 
    ? `${durationHours}h ${durationMins}` 
    : `${durationHours}h`;
  
  return `${dayStr} · ${hours}:${minutes} · ${durationStr}`;
};

const mapLevelToType = (level: string): "beginner" | "intermediate" | "advanced" | "allLevels" => {
  switch (level) {
    case "beginner": return "beginner";
    case "intermediate": return "intermediate";
    case "advanced": return "advanced";
    default: return "allLevels";
  }
};

interface UseSessionsOptions {
  excludeJoined?: boolean;
  filterByFollowing?: boolean;
  /** Number of sessions fetched per page. */
  pageSize?: number;
}

const SESSION_COLUMNS =
  "id, creator_id, spot_id, title, description, session_type, level, date_time, duration_minutes, max_participants, is_public, status, created_at, cover_image_url, group_id, is_paid, spot:spots(id, name, environment_type, location, latitude, longitude, cover_image_url)";

async function fetchSessionsPage(
  user: { id: string } | null,
  excludeJoined: boolean,
  filterByFollowing: boolean,
  pageSize: number,
  pageParam: number,
) {
  if (filterByFollowing && !user) return [];

  let followingIds: string[] = [];
  if (filterByFollowing && user) {
    const { data: followsData } = await supabase
      .from("follows")
      .select("following_id")
      .eq("follower_id", user.id);
    followingIds = followsData?.map(f => f.following_id) || [];

    if (followingIds.length === 0) {
      return [];
    }
  }

  const from = pageParam * pageSize;
  let query = supabase
    .from("sessions")
    .select(sel(SESSION_COLUMNS))
    .eq("status", "active")
    .gte("date_time", new Date().toISOString())
    .order("date_time", { ascending: true })
    .range(from, from + pageSize - 1);

  if (filterByFollowing && followingIds.length > 0) {
    query = query.in("creator_id", followingIds);
  }

  const { data, error: sessionsError } = await query;
  if (sessionsError) throw sessionsError;
  const sessionsData = (data ?? []) as any[];
  if (sessionsData.length === 0) return [];

  const creatorIds = [...new Set(sessionsData.map(s => s.creator_id))];
  const groupIds = [...new Set(sessionsData.map(s => s.group_id).filter((g: any): g is string => !!g))];
  const sessionIds = sessionsData.map(s => s.id);

  const [profilesRes, rolesRes, groupsRes, countsRes, myPartsRes] = await Promise.all([
    supabase.from("profiles").select("user_id, name, last_name, avatar_url").in("user_id", creatorIds),
    supabase.from("user_roles").select("user_id, role").in("user_id", creatorIds),
    groupIds.length > 0
      ? supabase.from("groups").select("id, name, avatar_url, verified").in("id", groupIds)
      : Promise.resolve({ data: [] as any[] }),
    supabase.rpc("session_participant_counts", { _ids: sessionIds }),
    user
      ? supabase
          .from("session_participants")
          .select("session_id, status")
          .in("session_id", sessionIds)
          .eq("user_id", user.id)
          .in("status", ["pending", "confirmed"])
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const creatorProfiles: Record<string, { name: string; last_name: string | null; avatar_url: string | null; user_id: string }> = {};
  profilesRes.data?.forEach(p => {
    creatorProfiles[p.user_id] = { name: p.name, last_name: p.last_name, avatar_url: p.avatar_url, user_id: p.user_id };
  });

  const creatorRoles: Record<string, string> = {};
  rolesRes.data?.forEach(r => {
    const current = creatorRoles[r.user_id];
    if (!current || (r.role === "instructor" && current !== "admin") || r.role === "admin") {
      creatorRoles[r.user_id] = r.role;
    }
  });

  const groupsMap: Record<string, { name: string; avatar_url: string | null; verified: boolean }> = {};
  (groupsRes.data as any[] | null)?.forEach(g => {
    groupsMap[g.id] = { name: g.name, avatar_url: g.avatar_url, verified: !!g.verified };
  });

  const participantCounts: Record<string, number> = {};
  const reservedCounts: Record<string, number> = {};
  ((countsRes as any).data as any[] | null)?.forEach(c => {
    participantCounts[c.session_id] = c.confirmed_count ?? 0;
    reservedCounts[c.session_id] = c.reserved_count ?? 0;
  });

  const userParticipations = new Map<string, "pending" | "confirmed">();
  ((myPartsRes as any).data as any[] | null)?.forEach(p => {
    userParticipations.set(p.session_id, p.status);
  });

  let enrichedSessions = sessionsData.map(session => {
    const role = creatorRoles[session.creator_id];
    const creatorRole: "user" | "instructor" | "instructorF" =
      role === "instructor" || role === "admin" ? "instructor" : "user";
    const participationStatus = userParticipations.get(session.id);
    const gId = session.group_id as string | null;
    const grp = gId ? groupsMap[gId] : undefined;
    return {
      ...session,
      creator: creatorProfiles[session.creator_id] || null,
      creatorRole,
      participants_count: participantCounts[session.id] || 0,
      reserved_count: reservedCounts[session.id] || 0,
      is_joined: participationStatus === "confirmed",
      is_pending: participationStatus === "pending",
      group_name: grp?.name ?? null,
      group_avatar: grp?.avatar_url ?? null,
      group_verified: grp?.verified ?? false,
    };
  });

  if (excludeJoined) {
    enrichedSessions = enrichedSessions.filter(s => !s.is_joined);
  }

  return enrichedSessions as Session[];
}

export const useSessions = (options: UseSessionsOptions = {}) => {
  const { excludeJoined = false, filterByFollowing = false, pageSize = SESSIONS_PAGE_SIZE } = options;
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const queryKey = ["sessions", { excludeJoined, filterByFollowing, userId: user?.id, pageSize }] as const;

  const {
    data,
    isLoading: loading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      fetchSessionsPage(user ?? null, excludeJoined, filterByFollowing, pageSize, pageParam as number),
    // A page shorter than pageSize means we reached the end. `excludeJoined`
    // can shrink a page client-side, so we rely on the raw page length instead.
    getNextPageParam: (lastPage, allPages, lastPageParam) =>
      (lastPage as any).length > 0 && (lastPage as any).length >= pageSize ? (lastPageParam as number) + 1 : undefined,
    staleTime: 60_000,
  });

  const sessions = (data?.pages.flat() ?? []) as Session[];

  // Realtime subscription (debounced to avoid a refetch storm)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const invalidate = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["sessions"] });
      }, 400);
    };

    const channel = supabase
      .channel(uniqueChannel(`session-updates-${filterByFollowing ? "following" : "all"}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "session_participants" }, invalidate)
      .on("postgres_changes", { event: "*", schema: "public", table: "sessions" }, invalidate)
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [queryClient, filterByFollowing]);

  // Load every remaining page (used when client-side filters must see the full list)
  const loadingAll = useRef(false);
  const loadAll = useCallback(async () => {
    if (loadingAll.current) return;
    loadingAll.current = true;
    try {
      let guard = 0;
      // eslint-disable-next-line no-await-in-loop
      while (guard < 50) {
        const result = await fetchNextPage();
        guard += 1;
        if (!result.hasNextPage) break;
      }
    } finally {
      loadingAll.current = false;
    }
  }, [fetchNextPage]);

  const joinSession = async (sessionId: string) => {
    if (!user) return { error: new Error("Not authenticated") };
    const { error } = await supabase.rpc("rejoin_session", { _session_id: sessionId });

    if (!error) {
      // Show the new state now; the notifications below take a few round trips.
      void refreshData("sessions");
      // Get the creator_id from raw sessions data
      const rawS = (await supabase
        .from("sessions")
        .select("creator_id, title")
        .eq("id", sessionId)
        .single()).data;

      if (rawS) {
        const isCreator = rawS.creator_id === user.id;

        if (isCreator) {
          // Auto-confirm: creator joining own session
          await supabase
            .from("session_participants")
            .update({ status: "confirmed" })
            .eq("session_id", sessionId)
            .eq("user_id", user.id);
          // Skip notifications — no need to notify yourself
        } else {
          // Normal flow: notify creator
          const { data: userProfile } = await supabase
            .from("profiles")
            .select("name")
            .eq("user_id", user.id)
            .single();

          const userName = userProfile?.name || t("nSomeone");
          const sessionTitle = rawS.title;

          const { createNotification } = await import("@/lib/notifications");
          await createNotification({
            userId: rawS.creator_id,
            type: "session_join_request",
            title: t("nJoinRequestTitle"),
            message: t("nJoinRequestMsg", { name: userName, title: sessionTitle }),
            metadata: {
              session_id: sessionId,
              session_title: sessionTitle,
              user_id: user.id,
              user_name: userName,
            },
          });

          try {
            await supabase.functions.invoke("send-session-notification", {
              body: {
                type: "join_request",
                sessionId,
                participantUserId: user.id,
              },
            });
          } catch (e) {
            console.error("Failed to send session notification email:", e);
          }
        }
      }
    }

    if (!error) void refreshData("sessions");
    return { error, isCreator: !error && sessions.some(s => s.id === sessionId && s.creator_id === user.id) };
  };

  const leaveSession = async (sessionId: string) => {
    if (!user) return { error: new Error("Not authenticated") };
    const { data: updated, error } = await supabase
      .from("session_participants")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: user.id })
      .eq("session_id", sessionId)
      .eq("user_id", user.id)
      .in("status", ["pending", "confirmed"])
      .select("id");
    if (!error && (!updated || updated.length === 0)) {
      return { error: new Error("No active participation to cancel") };
    }
    if (!error) void refreshData("sessions");
    return { error };
  };

  const formattedSessions: SessionWithDetails[] = sessions.map(session => ({
    id: session.id,
    spotName: session.spot?.name || "Spot sconosciuto",
    environmentType: mapEnvironmentType(session.spot?.environment_type || "sea"),
    sessionType: mapSessionType(session.session_type),
    dateTime: formatSessionDateTime(session.date_time, session.duration_minutes),
    title: session.title,
    level: mapLevelToType(session.level),
    spotsAvailable: Math.max(0, session.max_participants - (session.participants_count || 0)),
    spotsTotal: session.max_participants,
    creatorName: fullName(session.creator, "Utente"),
    creatorInitial: (session.creator?.name || "U").charAt(0).toUpperCase(),
    creatorRole: session.creatorRole || "user",
    creatorId: session.creator_id,
    isJoined: session.is_joined || false,
    isPending: (session as any).is_pending || false,
    isFull: ((session as any).reserved_count || 0) >= session.max_participants,
    isPaid: (session as any).is_paid || false,
    distanceKm: session.distance_km || null,
    rawLevel: session.level,
    rawDateTime: session.date_time,
    groupName: (session as any).group_name ?? null,
    groupAvatar: (session as any).group_avatar ?? null,
    groupVerified: (session as any).group_verified ?? false,
    coverImageUrl: (session as any).cover_image_url ?? session.spot?.cover_image_url ?? null,
  }));

  return {
    sessions: formattedSessions,
    rawSessions: sessions,
    loading,
    error: error as Error | null,
    refetch: () => queryClient.invalidateQueries({ queryKey: ["sessions"] }),
    hasMore: !!hasNextPage,
    loadMore: fetchNextPage,
    loadAll,
    isLoadingMore: isFetchingNextPage,
    joinSession,
    leaveSession,
  };
};

export const useSessionsFromFollowing = () => {
  return useSessions({ filterByFollowing: true, excludeJoined: true });
};

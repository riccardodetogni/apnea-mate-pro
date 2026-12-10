import { useCallback, useEffect, useRef } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshData } from "@/lib/refreshData";
import { useAuth } from "@/contexts/AuthContext";
import { fullName, localISODate } from "@/lib/format";
import { uniqueChannel } from "@/lib/realtime";

const sel = (s: string): string => s;

export const EVENTS_PAGE_SIZE = 24;


export interface EventWithDetails {
  id: string;
  title: string;
  description: string | null;
  event_type: string;
  start_date: string;
  end_date: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  max_participants: number;
  is_paid: boolean;
  creator_id: string;
  group_id: string | null;
  is_public: boolean;
  status: string;
  cover_image_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  contact_url: string | null;
  created_at: string;
  creator_name: string;
  creator_avatar: string | null;
  creator_is_instructor: boolean;
  participant_count: number;
  is_joined: boolean;
  is_pending: boolean;
  days_count: number;
  group_name?: string | null;
  group_avatar?: string | null;
  group_verified?: boolean;
}

const EVENT_COLUMNS =
  "id, title, description, event_type, start_date, end_date, location, latitude, longitude, max_participants, is_paid, creator_id, group_id, is_public, status, cover_image_url, contact_email, contact_phone, contact_url, created_at";

async function fetchEventsPage(
  userId: string | undefined,
  groupId: string | undefined,
  pageSize: number,
  pageParam: number,
) {
  const from = pageParam * pageSize;
  let query = supabase
    .from("events")
    .select(sel(EVENT_COLUMNS))
    .eq("status", "active")
    .gte("end_date", localISODate())
    .order("start_date", { ascending: true })
    .range(from, from + pageSize - 1);

  if (groupId) {
    query = query.eq("group_id", groupId);
  }

  const { data, error } = await query;
  if (error) throw error;
  const events = (data ?? []) as any[];
  if (events.length === 0) return [];

  const creatorIds = [...new Set(events.map(e => e.creator_id))];
  const eventIds = events.map(e => e.id);
  const groupIds = [...new Set(events.map(e => e.group_id).filter((g: any): g is string => !!g))];

  const [profilesRes, rolesRes, countsRes, myPartsRes, groupsRes] = await Promise.all([
    supabase.from("profiles").select("user_id, name, last_name, avatar_url").in("user_id", creatorIds),
    supabase.from("user_roles").select("user_id, role").in("user_id", creatorIds),
    supabase.rpc("event_participant_counts", { _ids: eventIds }),
    userId
      ? supabase
          .from("event_participants")
          .select("event_id, status")
          .in("event_id", eventIds)
          .eq("user_id", userId)
          .in("status", ["pending", "confirmed"])
      : Promise.resolve({ data: [] as any[] }),
    groupIds.length > 0
      ? supabase.from("groups").select("id, name, avatar_url, verified").in("id", groupIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const profiles: Record<string, { name: string; last_name: string | null; avatar_url: string | null }> = {};
  profilesRes.data?.forEach(p => { profiles[p.user_id] = p; });


  const instructors = new Set<string>();
  rolesRes.data?.forEach(r => { if (r.role === "instructor" || r.role === "admin") instructors.add(r.user_id); });

  const counts: Record<string, number> = {};
  ((countsRes as any).data as any[] | null)?.forEach(c => { counts[c.event_id] = c.confirmed_count ?? 0; });

  const userStatus: Record<string, string> = {};
  ((myPartsRes as any).data as any[] | null)?.forEach(p => { userStatus[p.event_id] = p.status; });


  const groups: Record<string, { name: string; avatar_url: string | null; verified: boolean }> = {};
  (groupsRes.data as any[] | null)?.forEach(g => {
    groups[g.id] = { name: g.name, avatar_url: g.avatar_url, verified: !!g.verified };
  });

  return events.map(e => {
    const start = new Date(e.start_date);
    const end = new Date(e.end_date);
    const days = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;

    return {
      id: e.id,
      title: e.title,
      description: e.description,
      event_type: e.event_type,
      start_date: e.start_date,
      end_date: e.end_date,
      location: e.location,
      latitude: e.latitude,
      longitude: e.longitude,
      max_participants: e.max_participants,
      is_paid: e.is_paid,
      creator_id: e.creator_id,
      group_id: e.group_id,
      is_public: e.is_public,
      status: e.status,
      cover_image_url: e.cover_image_url,
      contact_email: e.contact_email,
      contact_phone: e.contact_phone,
      contact_url: e.contact_url,
      created_at: e.created_at,
      creator_name: fullName(profiles[e.creator_id], "Utente"),
      creator_avatar: profiles[e.creator_id]?.avatar_url || null,
      creator_is_instructor: instructors.has(e.creator_id),
      participant_count: counts[e.id] || 0,
      is_joined: userStatus[e.id] === "confirmed",
      is_pending: userStatus[e.id] === "pending",
      days_count: days,
      group_name: e.group_id ? groups[e.group_id]?.name ?? null : null,
      group_avatar: e.group_id ? groups[e.group_id]?.avatar_url ?? null : null,
      group_verified: e.group_id ? groups[e.group_id]?.verified ?? false : false,
    } as EventWithDetails;
  });
}

export const useEvents = (groupId?: string, options: { pageSize?: number } = {}) => {
  const { pageSize = EVENTS_PAGE_SIZE } = options;
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const {
    data,
    isLoading: loading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["events", { userId: user?.id, groupId, pageSize }],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchEventsPage(user?.id, groupId, pageSize, pageParam as number),
    getNextPageParam: (lastPage, allPages, lastPageParam) =>
      (lastPage as any).length >= pageSize ? (lastPageParam as number) + 1 : undefined,
    staleTime: 60_000,
  });

  const events = (data?.pages.flat() ?? []) as EventWithDetails[];

  const loadingAll = useRef(false);
  const loadAll = useCallback(async () => {
    if (loadingAll.current) return;
    loadingAll.current = true;
    try {
      let guard = 0;
      while (guard < 50) {
        const result = await fetchNextPage();
        guard += 1;
        if (!result.hasNextPage) break;
      }
    } finally {
      loadingAll.current = false;
    }
  }, [fetchNextPage]);


  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const invalidate = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["events"] });
      }, 400);
    };

    const channel = supabase
      .channel(uniqueChannel("event-updates"))
      .on("postgres_changes", { event: "*", schema: "public", table: "events" }, invalidate)
      .on("postgres_changes", { event: "*", schema: "public", table: "event_participants" }, invalidate)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const joinEvent = async (eventId: string) => {
    if (!user) return { error: new Error("Not authenticated") };
    const { error } = await supabase.rpc("rejoin_event", { _event_id: eventId });
    if (!error) void refreshData("events");
    return { error };
  };

  const leaveEvent = async (eventId: string) => {
    if (!user) return { error: new Error("Not authenticated") };
    const { data, error } = await supabase
      .from("event_participants")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: user.id })
      .eq("event_id", eventId)
      .eq("user_id", user.id)
      .in("status", ["pending", "confirmed"])
      .select("id");
    if (!error && (!data || data.length === 0)) {
      return { error: new Error("No active participation to cancel") };
    }
    if (!error) void refreshData("events");
    return { error };
  };

  return {
    events,
    loading,
    error: error as Error | null,
    hasMore: !!hasNextPage,
    loadMore: fetchNextPage,
    loadAll,
    isLoadingMore: isFetchingNextPage,
    joinEvent,
    leaveEvent,
  };
};

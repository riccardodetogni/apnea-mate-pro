import { useCallback, useEffect, useRef } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshData } from "@/lib/refreshData";
import { useAuth } from "@/contexts/AuthContext";
import { fullName, localISODate } from "@/lib/format";
import { uniqueChannel } from "@/lib/realtime";

const sel = (s: string): string => s;

export const COURSES_PAGE_SIZE = 24;


export interface CourseWithDetails {
  id: string;
  title: string;
  description: string | null;
  course_type: string;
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
  group_name?: string | null;
  group_avatar?: string | null;
  group_verified?: boolean;
}

const COURSE_COLUMNS =
  "id, title, description, course_type, start_date, end_date, location, latitude, longitude, max_participants, is_paid, creator_id, group_id, is_public, status, cover_image_url, contact_email, contact_phone, contact_url, created_at";

async function fetchCoursesPage(
  userId: string | undefined,
  groupId: string | undefined,
  pageSize: number,
  pageParam: number,
) {
  const from = pageParam * pageSize;
  let query = supabase
    .from("courses")
    .select(sel(COURSE_COLUMNS))
    .eq("status", "active")
    .gte("end_date", localISODate())
    .order("start_date", { ascending: true })
    .range(from, from + pageSize - 1);

  if (groupId) {
    query = query.eq("group_id", groupId);
  }

  const { data, error } = await query;
  if (error) throw error;
  const courses = (data ?? []) as any[];
  if (courses.length === 0) return [];

  const creatorIds = [...new Set(courses.map(c => c.creator_id))];
  const courseIds = courses.map(c => c.id);
  const groupIds = [...new Set(courses.map(c => c.group_id).filter((g: any): g is string => !!g))];

  const [profilesRes, rolesRes, countsRes, myPartsRes, groupsRes] = await Promise.all([
    supabase.from("profiles").select("user_id, name, last_name, avatar_url").in("user_id", creatorIds),
    supabase.from("user_roles").select("user_id, role").in("user_id", creatorIds),
    supabase.rpc("course_participant_counts", { _ids: courseIds }),
    userId
      ? supabase
          .from("course_participants")
          .select("course_id, status")
          .in("course_id", courseIds)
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
  ((countsRes as any).data as any[] | null)?.forEach(c => { counts[c.course_id] = c.confirmed_count ?? 0; });

  const userStatus: Record<string, string> = {};
  ((myPartsRes as any).data as any[] | null)?.forEach(p => { userStatus[p.course_id] = p.status; });


  const groups: Record<string, { name: string; avatar_url: string | null; verified: boolean }> = {};
  (groupsRes.data as any[] | null)?.forEach(g => {
    groups[g.id] = { name: g.name, avatar_url: g.avatar_url, verified: !!g.verified };
  });

  return courses.map(c => ({
    id: c.id,
    title: c.title,
    description: c.description,
    course_type: c.course_type,
    start_date: c.start_date,
    end_date: c.end_date,
    location: c.location,
    latitude: c.latitude,
    longitude: c.longitude,
    max_participants: c.max_participants,
    is_paid: c.is_paid,
    creator_id: c.creator_id,
    group_id: c.group_id,
    is_public: c.is_public,
    status: c.status,
    cover_image_url: c.cover_image_url,
    contact_email: c.contact_email,
    contact_phone: c.contact_phone,
    contact_url: c.contact_url,
    created_at: c.created_at,
    creator_name: fullName(profiles[c.creator_id], "Utente"),
    creator_avatar: profiles[c.creator_id]?.avatar_url || null,
    creator_is_instructor: instructors.has(c.creator_id),
    participant_count: counts[c.id] || 0,
    is_joined: userStatus[c.id] === "confirmed",
    is_pending: userStatus[c.id] === "pending",
    group_name: c.group_id ? groups[c.group_id]?.name ?? null : null,
    group_avatar: c.group_id ? groups[c.group_id]?.avatar_url ?? null : null,
    group_verified: c.group_id ? groups[c.group_id]?.verified ?? false : false,
  } as CourseWithDetails));
}

export const useCourses = (groupId?: string, options: { pageSize?: number } = {}) => {
  const { pageSize = COURSES_PAGE_SIZE } = options;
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
    queryKey: ["courses", { userId: user?.id, groupId, pageSize }],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchCoursesPage(user?.id, groupId, pageSize, pageParam as number),
    getNextPageParam: (lastPage, allPages, lastPageParam) =>
      (lastPage as any).length >= pageSize ? (lastPageParam as number) + 1 : undefined,
    staleTime: 60_000,
  });

  const courses = (data?.pages.flat() ?? []) as CourseWithDetails[];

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
        queryClient.invalidateQueries({ queryKey: ["courses"] });
      }, 400);
    };

    const channel = supabase
      .channel(uniqueChannel("course-updates"))
      .on("postgres_changes", { event: "*", schema: "public", table: "courses" }, invalidate)
      .on("postgres_changes", { event: "*", schema: "public", table: "course_participants" }, invalidate)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const joinCourse = async (courseId: string) => {
    if (!user) return { error: new Error("Not authenticated") };
    const { error } = await supabase.rpc("rejoin_course", { _course_id: courseId });
    if (!error) void refreshData("courses");
    return { error };
  };

  const leaveCourse = async (courseId: string) => {
    if (!user) return { error: new Error("Not authenticated") };
    const { data, error } = await supabase
      .from("course_participants")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: user.id })
      .eq("course_id", courseId)
      .eq("user_id", user.id)
      .in("status", ["pending", "confirmed"])
      .select("id");
    if (!error && (!data || data.length === 0)) {
      return { error: new Error("No active participation to cancel") };
    }
    if (!error) void refreshData("courses");
    return { error };
  };

  return {
    courses,
    loading,
    error: error as Error | null,
    hasMore: !!hasNextPage,
    loadMore: fetchNextPage,
    loadAll,
    isLoadingMore: isFetchingNextPage,
    joinCourse,
    leaveCourse,
  };
};

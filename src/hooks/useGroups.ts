import { useCallback, useEffect, useRef } from "react";
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { emailOwnersOfJoinRequest } from "@/lib/groupJoin";
import { uniqueChannel } from "@/lib/realtime";
import { refreshData } from "@/lib/refreshData";

const sel = (s: string): string => s;

export const GROUPS_PAGE_SIZE = 24;

export interface Group {
  id: string;
  name: string;
  description: string | null;
  activity_type: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  avatar_url: string | null;
  is_public: boolean;
  requires_approval?: boolean;
  created_by: string;
  created_at: string;
  member_count?: number;
  tags?: string[];
  is_member?: boolean;
  is_pending?: boolean;
  distance_km?: number | null;
  creator_is_instructor?: boolean;
}

export interface GroupWithDetails {
  id: string;
  name: string;
  initial: string;
  memberCount: number;
  activityType: string;
  tags: string[];
  distanceKm?: number;
  isMember: boolean;
  isPending: boolean;
  requiresApproval: boolean;
  isInstructorLed: boolean;
  isVerified: boolean;
  groupType: string;
  avatarUrl: string | null;
}

const GROUP_COLUMNS =
  "id, name, description, activity_type, location, latitude, longitude, avatar_url, is_public, requires_approval, created_by, created_at, group_type, verified";

async function fetchGroupsPage(userId: string | undefined, pageSize: number, pageParam: number) {
  const from = pageParam * pageSize;
  const { data, error: groupsError } = await supabase
    .from("groups")
    .select(sel(GROUP_COLUMNS))
    .eq("is_public", true)
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);

  if (groupsError) throw groupsError;
  const groupsData = (data ?? []) as any[];
  if (groupsData.length === 0) return [];

  const groupIds = groupsData.map(g => g.id);
  const creatorIds = [...new Set(groupsData.map(g => g.created_by))];

  const [countsRes, myMembershipsRes, tagsRes, rolesRes] = await Promise.all([
    supabase.rpc("group_member_counts", { _ids: groupIds }),
    userId
      ? supabase.from("group_members").select("group_id, status").in("group_id", groupIds).eq("user_id", userId)
      : Promise.resolve({ data: [] as any[] }),
    supabase.from("group_tags").select("group_id, tag").in("group_id", groupIds),
    supabase.from("user_roles").select("user_id, role").in("user_id", creatorIds),
  ]);

  const memberCounts: Record<string, number> = {};
  ((countsRes as any).data as any[] | null)?.forEach(c => {
    memberCounts[c.group_id] = c.member_count ?? 0;
  });

  const userMemberships = new Map<string, string>();
  ((myMembershipsRes as any).data as any[] | null)?.forEach(m => {
    userMemberships.set(m.group_id, m.status);
  });

  const groupTags: Record<string, string[]> = {};
  tagsRes.data?.forEach(t => {
    if (!groupTags[t.group_id]) groupTags[t.group_id] = [];
    groupTags[t.group_id].push(t.tag);
  });

  const creatorRoles: Record<string, string> = {};
  rolesRes.data?.forEach(r => {
    const current = creatorRoles[r.user_id];
    if (!current || r.role === "instructor" || r.role === "admin") {
      creatorRoles[r.user_id] = r.role;
    }
  });

  return groupsData.map(group => {
    const membershipStatus = userMemberships.get(group.id);
    return {
      ...group,
      member_count: memberCounts[group.id] || 0,
      tags: groupTags[group.id] || [],
      is_member: membershipStatus === "approved",
      is_pending: membershipStatus === "pending",
      creator_is_instructor:
        creatorRoles[group.created_by] === "instructor" || creatorRoles[group.created_by] === "admin",
    };
  }) as Group[];
}

interface UseGroupsOptions {
  /** Number of groups fetched per page. */
  pageSize?: number;
}

export const useGroups = (options: UseGroupsOptions = {}) => {
  const { pageSize = GROUPS_PAGE_SIZE } = options;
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
    queryKey: ["groups", user?.id, pageSize],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchGroupsPage(user?.id, pageSize, pageParam as number),
    getNextPageParam: (lastPage, allPages, lastPageParam) =>
      (lastPage as any).length >= pageSize ? (lastPageParam as number) + 1 : undefined,
    staleTime: 60_000,
  });

  const groups = (data?.pages.flat() ?? []) as Group[];

  // Realtime subscription (debounced)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const invalidate = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["groups"] });
      }, 400);
    };

    const channel = supabase
      .channel(uniqueChannel("group-updates"))
      .on("postgres_changes", { event: "*", schema: "public", table: "group_members" }, invalidate)
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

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

  // Flip the membership in every cached groups list right away. Refetching the
  // whole (fully loaded) infinite list takes several round trips, and until it
  // landed the card kept showing "Join" after a successful join.
  const patchMembership = useCallback(
    async (groupId: string, status: "approved" | "pending" | null) => {
      await queryClient.cancelQueries({ queryKey: ["groups"] });
      queryClient.setQueriesData<InfiniteData<Group[]>>({ queryKey: ["groups"] }, (old) => {
        if (!old?.pages) return old;
        return {
          ...old,
          pages: old.pages.map((page) =>
            page.map((g) => {
              if (g.id !== groupId) return g;
              const wasMember = !!g.is_member;
              const isMember = status === "approved";
              const delta = (isMember ? 1 : 0) - (wasMember ? 1 : 0);
              return {
                ...g,
                is_member: isMember,
                is_pending: status === "pending",
                member_count: Math.max(0, (g.member_count ?? 0) + delta),
              } as Group;
            }),
          ),
        };
      });
    },
    [queryClient],
  );

  const joinGroup = async (groupId: string) => {
    if (!user) return { error: new Error("Not authenticated") };
    const group = groups.find(g => g.id === groupId);
    const status = group?.requires_approval ? 'pending' : 'approved';

    const { error } = await supabase
      .from("group_members")
      .insert({ group_id: groupId, user_id: user.id, role: "member", status });

    if (!error) {
      await patchMembership(groupId, status);
      void refreshData("groups");
    }

    // In-app + push come from the group_members trigger; only email is sent here.
    if (!error && status === 'pending') {
      await emailOwnersOfJoinRequest(groupId, user.id);
    }

    return { error, isPending: status === 'pending' };
  };

  const leaveGroup = async (groupId: string) => {
    if (!user) return { error: new Error("Not authenticated") };
    const { error } = await supabase
      .from("group_members")
      .delete()
      .eq("group_id", groupId)
      .eq("user_id", user.id);
    if (!error) {
      await patchMembership(groupId, null);
      void refreshData("groups");
    }
    return { error };
  };

  const formattedGroups: GroupWithDetails[] = groups.map(group => ({
    id: group.id,
    name: group.name,
    initial: group.name.charAt(0).toUpperCase(),
    memberCount: group.member_count || 0,
    activityType: group.activity_type,
    tags: group.tags || [],
    distanceKm: (group as any).distance_km ?? undefined,
    isMember: group.is_member || false,
    isPending: group.is_pending || false,
    requiresApproval: group.requires_approval || false,
    isInstructorLed: group.creator_is_instructor || false,
    isVerified: (group as any).verified || false,
    groupType: (group as any).group_type || 'community',
    avatarUrl: group.avatar_url ?? null,
  }));

  return {
    groups: formattedGroups,
    rawGroups: groups,
    loading,
    error: error as Error | null,
    refetch: () => refreshData("groups"),
    hasMore: !!hasNextPage,
    loadMore: fetchNextPage,
    loadAll,
    isLoadingMore: isFetchingNextPage,
    joinGroup,
    leaveGroup,
  };
};

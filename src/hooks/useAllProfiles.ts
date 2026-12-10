import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export const PROFILES_PAGE_SIZE = 24;

export interface DirectoryUser {
  id: string;
  user_id: string;
  name: string;
  last_name: string | null;
  avatar_url: string | null;
  location: string | null;
  role: string | null;
  isFollowing: boolean;
}

const roleRank = (role: string) => (role === "admin" ? 3 : role === "instructor" ? 2 : role === "certified" ? 1 : 0);

async function fetchProfilesPage(
  me: string,
  search: string,
  pageSize: number,
  page: number,
): Promise<DirectoryUser[]> {
  const from = page * pageSize;

  // search_visibility is an app-level convention, not RLS: filter it here or the
  // list would surface people who opted out (and whose profile then refuses to render).
  let query = supabase
    .from("profiles")
    .select("id, user_id, name, last_name, avatar_url, location")
    .eq("search_visibility", true)
    .neq("user_id", me)
    .order("name", { ascending: true })
    .order("user_id", { ascending: true })
    .range(from, from + pageSize - 1);

  // Every word must match name, last name or city, so "Mario Rossi" finds
  // Mario Rossi (the whole phrase used to be matched against each column and
  // found nobody). Commas and parentheses would break the PostgREST or() grammar.
  const tokens = search.replace(/[,()]/g, " ").split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    const like = `%${tok}%`;
    query = query.or(`name.ilike.${like},last_name.ilike.${like},location.ilike.${like}`);
  }

  const { data, error } = await query;
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.user_id);
  const [{ data: follows }, { data: roles }] = await Promise.all([
    supabase.from("follows").select("following_id").eq("follower_id", me).in("following_id", ids),
    supabase.from("user_roles").select("user_id, role").in("user_id", ids),
  ]);

  const followingSet = new Set((follows ?? []).map((f) => f.following_id));
  const roleByUser = new Map<string, string>();
  for (const r of roles ?? []) {
    const prev = roleByUser.get(r.user_id);
    if (!prev || roleRank(r.role) > roleRank(prev)) roleByUser.set(r.user_id, r.role);
  }

  return rows.map((r) => ({
    ...r,
    role: roleByUser.get(r.user_id) ?? null,
    isFollowing: followingSet.has(r.user_id),
  }));
}

/**
 * Paginated directory of every visible profile, same useInfiniteQuery shape as
 * useGroups/useSessions so <LoadMore> plugs straight in. `search` is applied
 * server-side, so it works across the whole table rather than the loaded pages.
 */
export const useAllProfiles = (search: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["all-profiles", user?.id, search];

  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey,
    initialPageParam: 0,
    enabled: !!user,
    queryFn: ({ pageParam }) => fetchProfilesPage(user!.id, search, PROFILES_PAGE_SIZE, pageParam as number),
    getNextPageParam: (lastPage, _all, lastPageParam) =>
      lastPage.length >= PROFILES_PAGE_SIZE ? (lastPageParam as number) + 1 : undefined,
    staleTime: 60_000,
  });

  const users: DirectoryUser[] = data?.pages.flat() ?? [];

  /** Optimistic follow state update across the loaded pages. */
  const setFollowing = (userId: string, isFollowing: boolean) => {
    queryClient.setQueryData<typeof data>(queryKey, (old) =>
      old
        ? {
            ...old,
            pages: old.pages.map((page) =>
              page.map((u) => (u.user_id === userId ? { ...u, isFollowing } : u)),
            ),
          }
        : old,
    );
  };

  return {
    users,
    loading: isLoading,
    error: error as Error | null,
    hasMore: !!hasNextPage,
    loadMore: fetchNextPage,
    isLoadingMore: isFetchingNextPage,
    setFollowing,
  };
};

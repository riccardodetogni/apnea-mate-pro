import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export type MyGroupRole = "owner" | "admin" | "member";

export interface MyGroup {
  id: string;
  name: string;
  activity_type: string;
  avatar_url: string | null;
  location: string | null;
  group_type: string;
  verified: boolean;
  /** Membership role; "owner" also covers groups the user created. */
  role: MyGroupRole;
}

/**
 * Groups a user belongs to (approved memberships plus groups they created).
 * `publicOnly` hides non-public groups, for when someone else is looking.
 */
async function fetchUserGroupsData(userId: string, publicOnly: boolean): Promise<MyGroup[]> {
  // Only approved memberships: a pending join request is not "my group" yet.
  const { data: memberships, error: membershipsError } = await supabase
    .from("group_members")
    .select("group_id, role")
    .eq("user_id", userId)
    .eq("status", "approved");

  if (membershipsError) throw membershipsError;

  const roleByGroup = new Map<string, MyGroupRole>();
  for (const m of memberships ?? []) {
    const role = m.role === "owner" || m.role === "admin" ? m.role : "member";
    roleByGroup.set(m.group_id, role);
  }

  const { data: createdGroups, error: createdError } = await supabase
    .from("groups")
    .select("id")
    .eq("created_by", userId);

  if (createdError) throw createdError;

  for (const g of createdGroups ?? []) {
    // The creator is the owner regardless of how the membership row was written.
    roleByGroup.set(g.id, "owner");
  }

  const allGroupIds = [...roleByGroup.keys()];
  if (allGroupIds.length === 0) return [];

  let groupsQuery = supabase
    .from("groups")
    .select("id, name, activity_type, avatar_url, location, group_type, verified")
    .in("id", allGroupIds);
  if (publicOnly) groupsQuery = groupsQuery.eq("is_public", true);

  const { data: groupsData, error: groupsError } = await groupsQuery.order("name", { ascending: true });

  if (groupsError) throw groupsError;

  return (groupsData ?? []).map((g) => ({
    ...g,
    role: roleByGroup.get(g.id) ?? "member",
  }));
}

export const useUserGroups = (userId: string | undefined) => {
  const { user } = useAuth();
  const publicOnly = userId !== user?.id;

  const { data: groups = [], isLoading: loading, refetch } = useQuery({
    queryKey: ["user-groups", userId, publicOnly],
    queryFn: () => fetchUserGroupsData(userId!, publicOnly),
    enabled: !!userId,
  });

  return {
    groups,
    loading,
    refetch,
  };
};

export const useMyGroups = () => {
  const { user } = useAuth();
  return useUserGroups(user?.id);
};

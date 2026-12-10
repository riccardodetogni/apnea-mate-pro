import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { followUser, unfollowUser } from "@/lib/follows";
import { useUserLocation, calculateDistance } from "@/hooks/useUserLocation";
import { t, mapSessionType } from "@/lib/i18n";
import type { Database } from "@/integrations/supabase/types";

type AppRole = Database["public"]["Enums"]["app_role"];

export interface SuggestedUser {
  id: string;
  user_id: string;
  name: string;
  last_name: string | null;
  avatar_url: string | null;
  location: string | null;
  role: AppRole | null;
  activitySummary: string;
  score: number;
  distanceKm: number | null;
}

// Scoring weights for prioritization
const WEIGHTS = {
  veryNearbyBonus: 80,    // Within 50km
  nearbyBonus: 50,        // Within 100km
  moderateDistanceBonus: 25, // Within 200km
  sharedGroupBonus: 20,   // Per shared group (max 3)
  instructorBonus: 25,    // Is instructor
  certifiedBonus: 15,     // Is certified
  recentActivityBonus: 10, // Created session in last 30 days
};

// PostgREST takes `.in()` filters in the URL, so one request with every
// candidate id (~900 on prod) is rejected with HTTP 400 (URL too long).
// Ask in batches instead and merge the rows.
const IN_CHUNK = 100;

async function selectInChunks<T>(
  ids: string[],
  query: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) chunks.push(ids.slice(i, i + IN_CHUNK));
  const results = await Promise.all(chunks.map(query));
  return results.flatMap(({ data, error }) => {
    if (error) console.error("Discover batch query failed:", error);
    return data ?? [];
  });
}

export const useDiscoverFreedivers = () => {
  const { user } = useAuth();
  const { location } = useUserLocation();
  
  const [suggestions, setSuggestions] = useState<SuggestedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [followsNobody, setFollowsNobody] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Fetch all data and compute scores
  const fetchSuggestions = useCallback(async () => {
    if (!user) return;

    setLoading(true);

    try {
      // 1. Get users already followed
      const { data: followsData } = await supabase
        .from("follows")
        .select("following_id")
        .eq("follower_id", user.id);

      const followedIds = new Set((followsData || []).map(f => f.following_id));
      setFollowingIds(followedIds);
      setFollowsNobody(followedIds.size === 0);

      // 2. Get candidate profiles (visible, not self, not already followed)
      const { data: profilesData } = await supabase
        .from("profiles")
        // Only the public columns: other users' private ones are not readable.
        .select("id, user_id, name, last_name, avatar_url, location")
        .eq("search_visibility", true)
        .neq("user_id", user.id);

      if (!profilesData || profilesData.length === 0) {
        setSuggestions([]);
        setLoading(false);
        return;
      }

      // Filter out already followed
      const candidates = profilesData.filter(p => !followedIds.has(p.user_id));

      if (candidates.length === 0) {
        setSuggestions([]);
        setLoading(false);
        return;
      }

      const candidateUserIds = candidates.map(c => c.user_id);

      // 3. Get user roles for candidates
      const rolesData = await selectInChunks(candidateUserIds, (chunk) =>
        supabase.from("user_roles").select("user_id, role").in("user_id", chunk),
      );

      const rolesMap = new Map<string, AppRole>(
        rolesData.map(r => [r.user_id, r.role])
      );

      // 4. Get current user's groups for shared group scoring
      const { data: myGroupsData } = await supabase
        .from("group_members")
        .select("group_id")
        .eq("user_id", user.id)
        .eq("status", "approved");

      const myGroupIds = new Set((myGroupsData || []).map(g => g.group_id));

      // 5. Get group memberships for candidates
      const candidateGroupsData = await selectInChunks(candidateUserIds, (chunk) =>
        supabase
          .from("group_members")
          .select("user_id, group_id")
          .in("user_id", chunk)
          .eq("status", "approved"),
      );

      // Count shared groups per user
      const sharedGroupsCount = new Map<string, number>();
      candidateGroupsData.forEach(gm => {
        if (myGroupIds.has(gm.group_id)) {
          sharedGroupsCount.set(
            gm.user_id,
            (sharedGroupsCount.get(gm.user_id) || 0) + 1
          );
        }
      });

      // 6. Get recent sessions (last 30 days) for activity summary
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const sessionsData = await selectInChunks(candidateUserIds, (chunk) =>
        supabase
          .from("sessions")
          .select("creator_id, session_type")
          .in("creator_id", chunk)
          .gte("created_at", thirtyDaysAgo.toISOString()),
      );

      // Build activity map
      const activityMap = new Map<string, Map<string, number>>();
      const recentlyActiveUsers = new Set<string>();
      
      sessionsData.forEach(s => {
        recentlyActiveUsers.add(s.creator_id);
        if (!activityMap.has(s.creator_id)) {
          activityMap.set(s.creator_id, new Map());
        }
        const userActivity = activityMap.get(s.creator_id)!;
        userActivity.set(s.session_type, (userActivity.get(s.session_type) || 0) + 1);
      });

      // 7. Score and build suggestions
      const scored: SuggestedUser[] = candidates.map(profile => {
        let score = 0;
        const role = rolesMap.get(profile.user_id) || null;
        
        // Distance scoring
        const distanceKm: number | null = null;
        // Note: profiles don't have lat/lon, so we skip geo-scoring for now
        // In a production app, you might geocode the location string or store coordinates
        
        // Role scoring
        if (role === "instructor") {
          score += WEIGHTS.instructorBonus;
        } else if (role === "certified") {
          score += WEIGHTS.certifiedBonus;
        }

        // Shared groups scoring (max 3)
        const sharedCount = Math.min(sharedGroupsCount.get(profile.user_id) || 0, 3);
        score += sharedCount * WEIGHTS.sharedGroupBonus;

        // Recent activity scoring
        if (recentlyActiveUsers.has(profile.user_id)) {
          score += WEIGHTS.recentActivityBonus;
        }

        // Generate activity summary
        const userActivity = activityMap.get(profile.user_id);
        let activitySummary = t("freediver");
        if (userActivity && userActivity.size > 0) {
          const sorted = Array.from(userActivity.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 2)
            .map(([type]) => mapSessionType(type));
          if (sorted.length > 0) {
            activitySummary = sorted.join(", ");
          }
        }

        return {
          id: profile.id,
          user_id: profile.user_id,
          name: profile.name,
          last_name: (profile as { last_name?: string | null }).last_name ?? null,
          avatar_url: profile.avatar_url,
          location: profile.location,
          role,
          activitySummary,
          score,
          distanceKm,
        };
      });

      // Sort by score descending
      scored.sort((a, b) => b.score - a.score);

      setSuggestions(scored);
    } catch (err) {
      console.error("Error fetching discover suggestions:", err);
      setSuggestions([]);
    } finally {
      setLoading(false);
    }
  }, [user, location]);

  useEffect(() => {
    fetchSuggestions();
  }, [fetchSuggestions]);

  // Toggle follow with optimistic update
  const toggleFollow = useCallback(async (targetUserId: string) => {
    if (!user) return { success: false, isNowFollowing: false };

    const wasFollowing = followingIds.has(targetUserId);

    // Optimistic update
    setFollowingIds(prev => {
      const next = new Set(prev);
      if (wasFollowing) {
        next.delete(targetUserId);
      } else {
        next.add(targetUserId);
      }
      return next;
    });

    try {
      if (wasFollowing) {
        await unfollowUser(user.id, targetUserId);
      } else {
        await followUser(user.id, targetUserId);
      }

      // Update followsNobody state
      setFollowsNobody(followingIds.size === 0 && wasFollowing);

      return { success: true, isNowFollowing: !wasFollowing };
    } catch (err) {
      console.error("Error toggling follow:", err);
      
      // Revert on error
      setFollowingIds(prev => {
        const next = new Set(prev);
        if (wasFollowing) {
          next.add(targetUserId);
        } else {
          next.delete(targetUserId);
        }
        return next;
      });

      return { success: false, isNowFollowing: wasFollowing };
    }
  }, [user, followingIds]);

  // Filter suggestions by search query.
  // Each whitespace-separated token must match name, last_name, or location.
  // Single-token queries stay backward-compatible (still match any of the three).
  const filteredSuggestions = searchQuery.trim()
    ? (() => {
        const tokens = searchQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
        return suggestions.filter(s => {
          const name = s.name?.toLowerCase() ?? "";
          const last = s.last_name?.toLowerCase() ?? "";
          const loc = s.location?.toLowerCase() ?? "";
          return tokens.every(t => name.includes(t) || last.includes(t) || loc.includes(t));
        });
      })()
    : suggestions;

  return {
    suggestions: filteredSuggestions,
    loading,
    followingIds,
    followsNobody,
    searchQuery,
    setSearchQuery,
    toggleFollow,
    refetch: fetchSuggestions,
  };
};

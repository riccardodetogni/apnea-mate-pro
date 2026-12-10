import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface UserProfileData {
  id: string;
  user_id: string;
  name: string;
  last_name: string | null;
  avatar_url: string | null;
  location: string | null;
  bio: string | null;
  search_visibility: boolean;
  has_insurance: boolean;
  insurance_provider: string | null;
  freediving_since: number | null;
}

export interface UserSession {
  id: string;
  title: string;
  date_time: string;
  session_type: string;
  level: string;
  spot: {
    name: string;
    location: string;
  } | null;
}

export const useUserProfile = (userId: string | undefined) => {
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [role, setRole] = useState<string>("regular");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Fetch profile
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("id, user_id, name, last_name, avatar_url, location, bio, search_visibility, has_insurance, insurance_provider, freediving_since")
        .eq("user_id", userId)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!profileData) {
        setError("User not found");
        setLoading(false);
        return;
      }

      setProfile(profileData as unknown as UserProfileData);

      // Fetch user role
      const { data: roleData } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);

      if (roleData && roleData.length > 0) {
        const roleOrder = ["admin", "instructor", "certified", "regular"];
        const highestRole = roleOrder.find(r => roleData.some(ur => ur.role === r)) || "regular";
        setRole(highestRole);
      }

      // Fetch sessions CREATED by this user (public sessions only)
      const { data: sessionsData } = await supabase
        .from("sessions")
        .select(`
          id,
          title,
          date_time,
          session_type,
          level,
          spots:spot_id (name, location)
        `)
        .eq("creator_id", userId)
        .eq("is_public", true)
        .eq("status", "active")
        .gte("date_time", new Date().toISOString())
        .order("date_time", { ascending: true })
        .limit(5);

      if (sessionsData) {
        setSessions(
          sessionsData.map((s: any) => ({
            id: s.id,
            title: s.title,
            date_time: s.date_time,
            session_type: s.session_type,
            level: s.level,
            spot: s.spots,
          }))
        );
      }
    } catch (err) {
      console.error("Error fetching user profile:", err);
      setError("Failed to load profile");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const isCertified = role === "certified" || role === "instructor" || role === "admin";
  const isInstructor = role === "instructor" || role === "admin";

  return {
    profile,
    sessions,
    role,
    loading,
    error,
    isCertified,
    isInstructor,
    refresh: fetchProfile,
  };
};

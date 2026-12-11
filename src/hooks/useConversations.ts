import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect } from "react";
import { uniqueChannel } from "@/lib/realtime";
import { useBlocks } from "@/hooks/useBlocks";

export interface ConversationListItem {
  id: string;
  type: "session" | "group" | "dm" | "event";
  session_id: string | null;
  event_id: string | null;
  group_id: string | null;
  created_at: string;
  // Derived
  name: string;
  avatarInitial: string;
  avatarUrl: string | null;
  /** The other participant of a DM; null for group chats. */
  otherUserId: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

async function fetchConversations(userId: string): Promise<ConversationListItem[]> {
  // Get all conversations where user is a participant
  const { data: participations, error: pError } = await supabase
    .from("conversation_participants")
    .select("conversation_id, last_read_at")
    .eq("user_id", userId);

  if (pError || !participations?.length) return [];

  const conversationIds = participations.map((p) => p.conversation_id);
  const lastReadMap = new Map(participations.map((p) => [p.conversation_id, p.last_read_at]));

  // Fetch conversations
  const { data: conversations, error: cError } = await supabase
    .from("conversations")
    .select("*")
    .in("id", conversationIds);

  if (cError || !conversations) return [];

  // For each conversation, get last message + unread count
  const results: ConversationListItem[] = [];

  for (const conv of conversations) {
    // Last message
    const { data: lastMsgArr } = await supabase
      .from("messages")
      .select("content, created_at, sender_id, deleted_at")
      .eq("conversation_id", conv.id)
      .order("created_at", { ascending: false })
      .limit(1);

    const lastMsg = (lastMsgArr?.[0] as { content: string; created_at: string; sender_id: string; deleted_at: string | null } | undefined) || null;
    const lastMessagePreview = lastMsg
      ? (lastMsg.deleted_at ? "Messaggio eliminato" : lastMsg.content)
      : null;
    const lastRead = lastReadMap.get(conv.id);

    // Unread count
    let unreadCount = 0;
    if (lastRead) {
      const { count } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", conv.id)
        .gt("created_at", lastRead)
        .neq("sender_id", userId);
      unreadCount = count || 0;
    } else if (lastMsg) {
      // Never read — count all messages not from self
      const { count } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", conv.id)
        .neq("sender_id", userId);
      unreadCount = count || 0;
    }

    // Resolve name based on type
    let name = "Chat";
    let avatarInitial = "C";
    let avatarUrl: string | null = null;
    let otherUserId: string | null = null;

    if (conv.type === "session" && conv.session_id) {
      const { data: session } = await supabase
        .from("sessions")
        .select("title")
        .eq("id", conv.session_id)
        .single();
      name = session?.title || "Sessione";
      avatarInitial = name.charAt(0).toUpperCase();
    } else if (conv.type === "group" && conv.group_id) {
      const { data: group } = await supabase
        .from("groups")
        .select("name, avatar_url")
        .eq("id", conv.group_id)
        .single();
      name = group?.name || "Gruppo";
      avatarInitial = name.charAt(0).toUpperCase();
      avatarUrl = group?.avatar_url || null;
    } else if (conv.type === "event" && conv.event_id) {
      const { data: evt } = await supabase
        .from("events")
        .select("title")
        .eq("id", conv.event_id)
        .single();
      name = evt?.title || "Evento";
      avatarInitial = name.charAt(0).toUpperCase();
    } else if (conv.type === "dm") {
      // Find the other participant
      const { data: otherParticipants } = await supabase
        .from("conversation_participants")
        .select("user_id")
        .eq("conversation_id", conv.id)
        .neq("user_id", userId);

      if (otherParticipants?.[0]) {
        otherUserId = otherParticipants[0].user_id;
        const { data: profile } = await supabase
          .from("profiles")
          .select("name, last_name, avatar_url")
          .eq("user_id", otherParticipants[0].user_id)
          .single();
        const parts = [profile?.name, profile?.last_name]
          .filter((v): v is string => typeof v === "string" && v.trim().length > 0);
        name = parts.join(" ") || "Utente";
        avatarInitial = name.charAt(0).toUpperCase();
        avatarUrl = profile?.avatar_url || null;
      }

    }

    results.push({
      id: conv.id,
      type: conv.type as "session" | "group" | "dm" | "event",
      session_id: conv.session_id,
      event_id: conv.event_id,
      group_id: conv.group_id,
      created_at: conv.created_at,
      name,
      avatarInitial,
      avatarUrl,
      otherUserId,
      lastMessage: lastMessagePreview,
      lastMessageAt: lastMsg?.created_at || null,
      unreadCount,
    });
  }

  // Sort by last message time (newest first)
  results.sort((a, b) => {
    const aTime = a.lastMessageAt || a.created_at;
    const bTime = b.lastMessageAt || b.created_at;
    return new Date(bTime).getTime() - new Date(aTime).getTime();
  });

  return results;
}

export const useConversations = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: conversations = [], isLoading: loading, refetch } = useQuery({
    queryKey: ["conversations", user?.id],
    queryFn: () => fetchConversations(user!.id),
    enabled: !!user,
  });

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(uniqueChannel(`conversations-${user.id}`))
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["conversations", user.id] });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["conversations", user.id] });
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "conversation_participants", filter: `user_id=eq.${user.id}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["conversations", user.id] });
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, queryClient]);

  // DMs with a user you blocked disappear from the list and the unread badge.
  // `conversations` keeps them, so an open thread can still resolve its header.
  const { isBlocked } = useBlocks();
  const visibleConversations = conversations.filter(
    (c) => !(c.type === "dm" && isBlocked(c.otherUserId)),
  );
  const totalUnread = visibleConversations.reduce((sum, c) => sum + c.unreadCount, 0);

  return { conversations, visibleConversations, loading, totalUnread, refetch };
};

// Adds the user to a conversation unless they are already in it. Session, event
// and group members are added by the sync_chat_membership triggers (and a new
// conversation seeds its members), so a blind INSERT would answer 409 on every
// chat open. Plain INSERT, not upsert: RLS blocks upsert for non-participants.
const ensureParticipant = async (conversationId: string, userId: string) => {
  const { data: existing } = await supabase
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (existing) return;
  await supabase.from("conversation_participants").insert({
    conversation_id: conversationId,
    user_id: userId,
  });
};

// Helper: get or create a conversation for a session
export const getOrCreateSessionConversation = async (sessionId: string, userId: string): Promise<string> => {
  const { data: existingId } = await supabase.rpc('find_conversation_by_session', { _session_id: sessionId });

  if (existingId) {
    await ensureParticipant(existingId, userId);
    return existingId;
  }

  const convId = crypto.randomUUID();

  const { error } = await supabase
    .from("conversations")
    .insert({ id: convId, type: "session", session_id: sessionId });

  if (error) {
    const { data: retryId } = await supabase.rpc('find_conversation_by_session', { _session_id: sessionId });

    if (retryId) {
      await ensureParticipant(retryId, userId);
      return retryId;
    }
    throw new Error("Failed to create session conversation");
  }

  await ensureParticipant(convId, userId);

  return convId;
};

// Helper: get or create a conversation for a group
export const getOrCreateGroupConversation = async (groupId: string, userId: string): Promise<string> => {
  const { data: existingId } = await supabase.rpc('find_conversation_by_group', { _group_id: groupId });

  if (existingId) {
    await ensureParticipant(existingId, userId);
    return existingId;
  }

  const convId = crypto.randomUUID();

  const { error } = await supabase
    .from("conversations")
    .insert({ id: convId, type: "group", group_id: groupId });

  if (error) {
    const { data: retryId } = await supabase.rpc('find_conversation_by_group', { _group_id: groupId });

    if (retryId) {
      await ensureParticipant(retryId, userId);
      return retryId;
    }
    throw new Error("Failed to create group conversation");
  }

  await ensureParticipant(convId, userId);

  return convId;
};

// Helper: get or create a DM conversation
export const getOrCreateDMConversation = async (currentUserId: string, otherUserId: string): Promise<string> => {
  const { data: myConvs } = await supabase
    .from("conversation_participants")
    .select("conversation_id")
    .eq("user_id", currentUserId);

  if (myConvs?.length) {
    const convIds = myConvs.map((c) => c.conversation_id);

    const { data: dmConvs } = await supabase
      .from("conversations")
      .select("id")
      .in("id", convIds)
      .eq("type", "dm");

    if (dmConvs?.length) {
      for (const dm of dmConvs) {
        const { data: otherP } = await supabase
          .from("conversation_participants")
          .select("user_id")
          .eq("conversation_id", dm.id)
          .eq("user_id", otherUserId)
          .limit(1);

        if (otherP?.length) return dm.id;
      }
    }
  }

  const convId = crypto.randomUUID();

  const { error } = await supabase
    .from("conversations")
    .insert({ id: convId, type: "dm" });

  if (error) throw new Error("Failed to create DM conversation");

  await supabase.from("conversation_participants").insert([
    { conversation_id: convId, user_id: currentUserId },
    { conversation_id: convId, user_id: otherUserId },
  ]);

  return convId;
};

// Helper: get or create a conversation for an event
export const getOrCreateEventConversation = async (eventId: string, userId: string): Promise<string> => {
  const { data: existingId } = await supabase.rpc('find_conversation_by_event', { _event_id: eventId });

  if (existingId) {
    await ensureParticipant(existingId, userId);
    return existingId;
  }

  const convId = crypto.randomUUID();

  const { error } = await supabase
    .from("conversations")
    .insert({ id: convId, type: "event", event_id: eventId });

  if (error) {
    const { data: retryId } = await supabase.rpc('find_conversation_by_event', { _event_id: eventId });

    if (retryId) {
      await ensureParticipant(retryId, userId);
      return retryId;
    }
    throw new Error("Failed to create event conversation");
  }

  await ensureParticipant(convId, userId);

  return convId;
};

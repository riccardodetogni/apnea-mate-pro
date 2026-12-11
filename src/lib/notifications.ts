import { supabase } from "@/integrations/supabase/client";
import type { Language } from "@/lib/i18n";
import { notificationText } from "@/lib/notificationText";

export type NotificationType =
  | "session_join_request"
  | "session_request_approved"
  | "session_request_rejected"
  | "session_cancelled"
  | "group_join_request"
  | "group_request_approved"
  | "group_verification_request"
  | "group_verification_rejected"
  | "new_follower"
  | "course_join_request"
  | "course_request_approved"
  | "course_request_rejected"
  | "event_join_request"
  | "event_request_approved"
  | "event_request_rejected"
  | "event_cancelled"
  | "course_cancelled"
  | "group_deleted"
  | "signature_reminder"
  | "signature_request"
  | "dive_log_signed"
  | "dive_log_created"
  | "register_closed"
  | "group_activity_published"
  | "group_member_joined"
  | "session_rescheduled"
  | "event_rescheduled"
  | "course_rescheduled"
  | "training_shared"
  | "content_report";


export interface NotificationMetadata {
  session_id?: string;
  session_title?: string;
  group_id?: string;
  group_name?: string;
  course_id?: string;
  course_title?: string;
  event_id?: string;
  event_title?: string;
  user_id?: string;
  user_name?: string;
  dive_log_id?: string;
  request_id?: string;
  requester_id?: string;
  register_id?: string;
  verifier_id?: string;
  activity_kind?: "session" | "event" | "course";
  activity_ids?: string[];
  count?: number;
  /** Disambiguates rows whose type was reused: rejected, verified, participant_left… */
  notice?: "rejected" | "verified" | "verification_removed" | "participant_left";
  reason?: string;
  share_id?: string;
  share_title?: string;
}

export interface CreateNotificationParams {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  metadata?: NotificationMetadata;
}

/** The recipient's chosen app language, or null when unknown. */
async function recipientLanguage(userId: string): Promise<Language | null> {
  const { data } = await supabase
    .from("profiles")
    .select("preferred_language")
    .eq("user_id", userId)
    .maybeSingle();
  const lang = data?.preferred_language;
  return lang === "it" || lang === "en" ? lang : null;
}

export async function createNotification({
  userId,
  type,
  title,
  message,
  metadata = {},
}: CreateNotificationParams) {
  // The stored title/message are also the push text, so write them in the
  // recipient's language, not the sender's (the in-app list re-renders them
  // for the reader anyway). Types notificationText doesn't know keep the
  // caller's text.
  let text = { title, message };
  try {
    const lang = await recipientLanguage(userId);
    if (lang) text = notificationText({ type, title, message, metadata }, lang);
  } catch (err) {
    console.error("Recipient language lookup failed:", err);
  }

  // Use type assertion to work around the types not being regenerated yet
  const { error } = await supabase.from("notifications" as any).insert({
    user_id: userId,
    type,
    title: text.title,
    message: text.message,
    metadata,
  } as any);

  if (error) {
    console.error("Error creating notification:", error);
  }

  return { error };
}

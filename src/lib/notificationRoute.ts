import type { NotificationMetadata, NotificationType } from "@/lib/notifications";

/**
 * Map a notification to the in-app route it should open.
 *
 * This logic previously lived only inside NotificationsDrawer's click handler.
 * It is extracted here because push notifications need the same mapping, and
 * two copies would inevitably drift.
 *
 * There is a deliberate SQL twin of this function (public.notification_route)
 * used by the push dispatcher, so the server can precompute the route into the
 * push payload. That means adding a new notification type does NOT require an
 * app update for deep linking to work — the tap handler just follows
 * payload.route. Keep the two in step when adding types.
 */
export function notificationRoute(
  type: NotificationType | string,
  metadata: NotificationMetadata = {},
): string {
  if (
    type === "signature_request" ||
    type === "signature_reminder" ||
    type === "dive_log_signed" ||
    type === "dive_log_created" ||
    type === "register_closed"
  ) {
    return metadata.dive_log_id ? `/logbook/${metadata.dive_log_id}` : "/logbook";
  }

  if (type === "group_verification_request") return "/admin";
  if (type === "content_report") return "/admin?tab=reports";

  if (type === "training_shared") {
    return metadata.share_id ? `/training?share=${metadata.share_id}` : "/training";
  }

  // One published activity opens it; a multi-date batch carries no activity id
  // and opens the group. Must precede the generic "group_" prefix below.
  if (type === "group_activity_published") {
    if (metadata.session_id) return `/sessions/${metadata.session_id}`;
    if (metadata.event_id) return `/events/${metadata.event_id}`;
    if (metadata.course_id) return `/courses/${metadata.course_id}`;
    return metadata.group_id ? `/groups/${metadata.group_id}` : "/community";
  }

  if (type.startsWith("session_") && metadata.session_id) {
    return `/sessions/${metadata.session_id}`;
  }
  if (type.startsWith("group_") && metadata.group_id) {
    return `/groups/${metadata.group_id}`;
  }
  if (type.startsWith("course_") && metadata.course_id) {
    return `/courses/${metadata.course_id}`;
  }
  if (type.startsWith("event_") && metadata.event_id) {
    return `/events/${metadata.event_id}`;
  }
  if (type === "new_follower" && metadata.user_id) {
    return `/users/${metadata.user_id}`;
  }

  return "/community";
}

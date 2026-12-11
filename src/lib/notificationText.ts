import { getLanguage, getLocale, t, tIn, type Language } from "@/lib/i18n";
import type { NotificationMetadata } from "@/lib/notifications";

/**
 * Title and message of a notification in the READER's language.
 *
 * Most rows are written by the sender's device (or by SQL) in a fixed language,
 * so an English user saw "Richiesta approvata!" and the like. The type and
 * metadata say what happened; the stored title/message stay as the fallback
 * for rows whose metadata is not enough (and for types that are already
 * written in the recipient's language, like group_activity_published).
 */

interface NotificationLike {
  type: string;
  title: string;
  message: string;
  metadata?: NotificationMetadata | Record<string, unknown> | null;
}

type Kind = "session" | "event" | "course";

const kindOf = (type: string): Kind | null =>
  type.startsWith("session_") ? "session" : type.startsWith("event_") ? "event" : type.startsWith("course_") ? "course" : null;

const activityTitle = (m: Record<string, unknown>, kind: Kind | null) =>
  (kind && (m[`${kind}_title`] as string | undefined)) || "";

const localeFor = (lang?: Language) => (lang ? (lang === "en" ? "en-GB" : "it-IT") : getLocale());

const formatDateTime = (iso: string, lang?: Language) =>
  new Date(iso).toLocaleString(localeFor(lang), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const formatDate = (isoDate: string, lang?: Language) =>
  new Date(`${isoDate}T12:00:00`).toLocaleDateString(localeFor(lang), { day: "numeric", month: "short", year: "numeric" });

/** "DD/MM/YYYY" inside SQL-written Italian text, re-rendered for the reader. */
const dateFromText = (text: string, lang?: Language): string | null => {
  const m = text.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? formatDate(`${m[3]}-${m[2]}-${m[1]}`, lang) : null;
};

/**
 * `lang` renders the text for someone else (the recipient, when the row is
 * written); without it, for whoever is reading now.
 */
export function notificationText(n: NotificationLike, lang?: Language): { title: string; message: string } {
  const tr: typeof t = (key, params) => (lang ? tIn(lang, key, params) : t(key, params));
  const m = (n.metadata ?? {}) as Record<string, unknown>;
  const kind = kindOf(n.type);
  const title = activityTitle(m, kind);
  const name = (m.user_name as string | undefined) || tr("nSomeone");
  const group = (m.group_name as string | undefined) || "";
  const stored = { title: n.title, message: n.message };
  const notice = m.notice as string | undefined;

  switch (n.type) {
    case "session_join_request":
    case "event_join_request":
    case "course_join_request":
      return title ? { title: tr("nJoinRequestTitle"), message: tr("nJoinRequestMsg", { name, title }) } : stored;

    case "session_request_approved":
    case "event_request_approved":
    case "course_request_approved":
      return title ? { title: tr("nApprovedTitle"), message: tr("nApprovedMsg", { title }) } : stored;

    case "session_request_rejected":
    case "event_request_rejected":
    case "course_request_rejected":
      return title ? { title: tr("nRejectedTitle"), message: tr("nRejectedMsg", { title }) } : stored;

    case "session_cancelled":
    case "event_cancelled":
    case "course_cancelled": {
      if (!title) return stored;
      // "Participant left" reused session_cancelled; those rows carry the leaver.
      if (notice === "participant_left" || (n.type === "session_cancelled" && m.user_id && !m.reason)) {
        return { title: tr("nParticipantLeftTitle"), message: tr("nParticipantLeftMsg", { name, title }) };
      }
      const cancelledTitle =
        kind === "event" ? tr("nEventCancelledTitle") : kind === "course" ? tr("nCourseCancelledTitle") : tr("nSessionCancelledTitle");
      return {
        title: cancelledTitle,
        message: m.reason === "group_deleted" ? tr("nCancelledGroupDeletedMsg", { title }) : tr("nCancelledMsg", { title }),
      };
    }

    case "session_rescheduled":
    case "event_rescheduled":
    case "course_rescheduled": {
      if (!title) return stored;
      const when = m.date_time
        ? formatDateTime(m.date_time as string, lang)
        : m.start_date
          ? m.end_date && m.end_date !== m.start_date
            ? `${formatDate(m.start_date as string, lang)} – ${formatDate(m.end_date as string, lang)}`
            : formatDate(m.start_date as string, lang)
          : "";
      const movedTitle =
        kind === "event" ? tr("nEventMovedTitle") : kind === "course" ? tr("nCourseMovedTitle") : tr("nSessionMovedTitle");
      return { title: movedTitle, message: [`"${title}"`, when, m.location as string | undefined].filter(Boolean).join(" · ") };
    }

    case "group_request_approved":
      if (!group) return stored;
      // The group type was reused for rejections and verification changes.
      if (notice === "rejected") return { title: tr("nRejectedTitle"), message: tr("nGroupRejectedMsg", { group }) };
      if (notice === "verified") return { title: tr("nGroupVerifiedTitle"), message: tr("nGroupVerifiedMsg", { group }) };
      if (notice === "verification_removed") return { title: tr("nGroupUnverifiedTitle"), message: tr("nGroupUnverifiedMsg", { group }) };
      if (notice) return stored;
      return { title: tr("nApprovedTitle"), message: tr("nGroupApprovedMsg", { group }) };

    case "group_deleted":
      return group ? { title: tr("nGroupDeletedTitle"), message: tr("nGroupDeletedMsg", { group }) } : stored;

    case "group_verification_request":
      return group ? { title: tr("nVerificationRequestTitle"), message: group } : stored;

    case "content_report":
      return { title: tr("nContentReportTitle"), message: n.message };

    case "group_verification_rejected":
      return group ? { title: tr("nVerificationRejectedTitle"), message: group } : stored;

    case "new_follower":
      return { title: tr("nNewFollowerTitle"), message: tr("nNewFollowerMsg", { name }) };

    // Written by SQL in Italian; the date and signer only exist in the text.
    case "dive_log_signed": {
      const date = dateFromText(n.message, lang);
      const signer = n.message.match(/^(.*) ha firmato/)?.[1];
      return date
        ? { title: tr("nDiveSignedTitle"), message: tr("nDiveSignedMsg", { name: signer && signer !== "Un istruttore" ? signer : tr("nAnInstructor"), date }) }
        : stored;
    }
    case "dive_log_created": {
      const date = dateFromText(n.message, lang);
      return date ? { title: tr("nDiveCreatedTitle"), message: tr("nDiveCreatedMsg", { date }) } : stored;
    }
    case "register_closed": {
      const date = dateFromText(n.message, lang);
      const reg = n.message.match(/"(.*)"/)?.[1];
      return date && reg ? { title: tr("nRegisterClosedTitle"), message: tr("nRegisterClosedMsg", { title: reg, date }) } : stored;
    }

    case "training_shared": {
      const shareTitle = m.share_title as string | undefined;
      return shareTitle && group
        ? { title: tr("nTrainingSharedTitle"), message: tr("nTrainingSharedMsg", { name, title: shareTitle, group }) }
        : stored;
    }

    default:
      return stored;
  }
}

/** date-fns locale for relative times ("2 minutes ago"), by the app language. */
export const isEnglish = () => getLanguage() === "en";

// Emails every participant whose session / event / course was cancelled.
//
// Runs on a Lovable-managed schedule (every minute). The trigger is the in-app
// notification: every cancellation path already writes one `<kind>_cancelled`
// row per participant (organiser cancels, organiser deletes, group deleted via
// delete_group_internal), so reading those rows covers all of them in one
// place. Before this, cancellations reached participants only in-app
// (testbook SESS-08 expected an email).
//
// Each processed row gets metadata.emailed_at, and the send uses an
// idempotency key per notification, so nobody is emailed twice.

import { createClient } from "npm:@supabase/supabase-js@2";
import { createHash, timingSafeEqual } from "node:crypto";
import { sendAppEmail } from "../_shared/send-app-email.ts";
import { normalizeLang, type EmailLang } from "../_shared/email-lang.ts";
import { formatAppDate, formatAppDateTime } from "../_shared/datetime.ts";

type Kind = "session" | "event" | "course";
const TYPES: Record<string, Kind> = {
  session_cancelled: "session",
  event_cancelled: "event",
  course_cancelled: "course",
};
// Only recent rows: the first run must not email old cancellations.
const WINDOW_MS = 2 * 60 * 60_000;
const BATCH = 100;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function authorized(req: Request, serviceKey: string): boolean {
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!bearer) return false;
  if (bearer === serviceKey) return true;
  const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
  const provided = digest(bearer);
  return [Deno.env.get("LOVABLE_CRON_SECRET"), Deno.env.get("LOVABLE_CRON_SECRET_PREVIOUS")]
    .filter((v): v is string => !!v)
    .some((secret) => timingSafeEqual(provided, digest(secret)));
}

// "Participant left" reused session_cancelled (see src/lib/notificationText.ts).
function isParticipantLeft(type: string, m: Record<string, unknown>): boolean {
  return m.notice === "participant_left" || (type === "session_cancelled" && !!m.user_id && !m.reason);
}

// deno-lint-ignore no-explicit-any
async function loadActivity(admin: any, kind: Kind, id: string) {
  const table = kind === "session" ? "sessions" : kind === "event" ? "events" : "courses";
  const cols = kind === "session"
    ? "id, title, status, date_time, spots(name)"
    : "id, title, status, start_date, end_date, location";
  const { data } = await admin.from(table).select(cols).eq("id", id).maybeSingle();
  return data;
}

// deno-lint-ignore no-explicit-any
function dateLabel(kind: Kind, a: any, lang: EmailLang): string | undefined {
  if (!a) return undefined;
  if (kind === "session") return a.date_time ? formatAppDateTime(a.date_time, lang) : undefined;
  if (!a.start_date) return undefined;
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };
  const start = formatAppDate(a.start_date, lang, opts);
  return !a.end_date || a.end_date === a.start_date ? start : `${start} – ${formatAppDate(a.end_date, lang, opts)}`;
}

Deno.serve(async (req) => {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (!authorized(req, serviceKey)) return json({ error: "forbidden" }, 401);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const since = new Date(Date.now() - WINDOW_MS).toISOString();

  const { data: rows, error } = await admin
    .from("notifications")
    .select("id, user_id, type, metadata, created_at")
    .in("type", Object.keys(TYPES))
    .gte("created_at", since)
    .is("metadata->>emailed_at", null)
    .order("created_at", { ascending: true })
    .limit(BATCH);
  if (error) return json({ error: error.message }, 500);

  const stats = { read: rows?.length ?? 0, sent: 0, skipped: 0, failed: 0 };

  for (const n of rows ?? []) {
    const m = (n.metadata ?? {}) as Record<string, unknown>;
    const kind = TYPES[n.type];
    const mark = async (outcome: string) => {
      await admin
        .from("notifications")
        .update({ metadata: { ...m, emailed_at: new Date().toISOString(), email_outcome: outcome } })
        .eq("id", n.id);
    };

    try {
      if (isParticipantLeft(n.type, m)) {
        stats.skipped++;
        await mark("not_a_cancellation");
        continue;
      }
      const activityId = m[`${kind}_id`] as string | undefined;
      const activity = activityId ? await loadActivity(admin, kind, activityId) : null;
      // Still there and not cancelled: not a real cancellation, no email.
      if (activity && activity.status !== "cancelled") {
        stats.skipped++;
        await mark("activity_not_cancelled");
        continue;
      }
      // Gone: only rows written by delete_<kind>_cascade (reason "deleted")
      // count. The trg_notifications_guard trigger refuses client inserts for
      // activities that don't exist, so a forged row can't get this far.
      if (!activity && m.reason !== "deleted") {
        stats.skipped++;
        await mark("activity_missing");
        continue;
      }
      // Never the text from the row when the database has the real one.
      const title = (activity?.title as string | undefined) ?? (m[`${kind}_title`] as string | undefined) ?? "";

      const { data: profile } = await admin
        .from("profiles")
        .select("email, name, preferred_language")
        .eq("user_id", n.user_id)
        .maybeSingle();
      if (!profile?.email || !title) {
        stats.skipped++;
        await mark("no_recipient");
        continue;
      }
      const lang = normalizeLang(profile.preferred_language);
      const location = kind === "session" ? activity?.spots?.name : activity?.location;

      await sendAppEmail(admin, {
        templateName: "activity-cancelled",
        recipientEmail: profile.email,
        idempotencyKey: `activity-cancelled-${n.id}`,
        templateData: {
          lang,
          recipientName: profile.name,
          kind,
          title,
          date: dateLabel(kind, activity, lang),
          location: location ?? undefined,
          groupDeleted: m.reason === "group_deleted",
        },
      });
      stats.sent++;
      await mark("sent");
    } catch (e) {
      stats.failed++;
      console.error("send-cancellation-emails: notification", n.id, e);
      // Left unmarked: retried on the next run while inside the window.
    }
  }

  return json(stats);
});

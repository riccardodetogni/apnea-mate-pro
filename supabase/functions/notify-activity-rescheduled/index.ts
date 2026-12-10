import { sendAppEmail } from "../_shared/send-app-email.ts";
// Tells the participants of a session / event / course that its organiser
// moved it (new date, time or place).
//
// Called by the app right after a successful edit that changed the schedule
// or location. Before this, a reschedule reached nobody: confirmed
// participants kept the old date in mind and in their logbooks.
//
// Channels, like notify-group-activity:
//   - in-app: a `<kind>_rescheduled` row in notifications per participant
//     (push follows through the trg_notifications_push trigger; routing works
//     through the existing session_/event_/course_ prefixes);
//   - email:  activity-rescheduled(-en), in each recipient's language.
//
// The body only names the activity and what it used to be. Everything else is
// re-read with the service role, and the caller must be its creator.

import { createClient } from "npm:@supabase/supabase-js@2";
import { normalizeLang, type EmailLang } from "../_shared/email-lang.ts";
import { formatAppDate, formatAppDateTime } from "../_shared/datetime.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

type Kind = "session" | "event" | "course";
const KINDS: Kind[] = ["session", "event", "course"];
const EMAIL_CONCURRENCY = 8;
// The same move announced twice within this window is a double tap, not news.
const DEDUPE_WINDOW_MS = 10 * 60_000;

interface Activity {
  id: string;
  title: string;
  creator_id: string;
  status: string;
  location: string | null;
  dateTime?: string;
  startDate?: string;
  endDate?: string;
}

interface Previous {
  dateTime?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

async function loadActivity(admin: any, kind: Kind, id: string): Promise<Activity | null> {
  if (kind === "session") {
    const { data, error } = await admin
      .from("sessions")
      .select("id, title, date_time, creator_id, status, spot:spots(name)")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      id: data.id,
      title: data.title,
      creator_id: data.creator_id,
      status: data.status,
      location: (data.spot as any)?.name ?? null,
      dateTime: data.date_time,
    };
  }
  const table = kind === "event" ? "events" : "courses";
  const { data, error } = await admin
    .from(table)
    .select("id, title, start_date, end_date, location, creator_id, status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    title: data.title,
    creator_id: data.creator_id,
    status: data.status,
    location: data.location ?? null,
    startDate: data.start_date,
    endDate: data.end_date,
  };
}

function dateLabel(d: { dateTime?: string; startDate?: string; endDate?: string }, lang: EmailLang): string | undefined {
  if (d.dateTime) return formatAppDateTime(d.dateTime, lang);
  if (!d.startDate) return undefined;
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };
  const start = formatAppDate(d.startDate, lang, opts);
  return !d.endDate || d.endDate === d.startDate ? start : `${start} – ${formatAppDate(d.endDate, lang, opts)}`;
}

const TEXT: Record<EmailLang, Record<Kind, string>> = {
  it: { session: "Sessione spostata", event: "Evento spostato", course: "Corso spostato" },
  en: { session: "Session moved", event: "Event moved", course: "Course moved" },
};

async function participantIds(admin: any, kind: Kind, id: string): Promise<string[]> {
  const table = kind === "session" ? "session_participants" : kind === "event" ? "event_participants" : "course_participants";
  const { data, error } = await admin
    .from(table)
    .select("user_id")
    .eq(`${kind}_id`, id)
    .in("status", ["confirmed", "pending"]);
  if (error) throw error;
  return [...new Set<string>((data ?? []).map((r: any) => r.user_id))];
}

async function runPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      try {
        await fn(item);
      } catch (e) {
        console.error("notify-activity-rescheduled worker error:", e);
      }
    }
  });
  await Promise.all(workers);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // 1. Caller, from their own JWT. Never from the body.
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader) return json({ error: "not_authenticated" }, 401);
    const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await anon.auth.getUser();
    if (userErr || !userData?.user) return json({ error: "not_authenticated" }, 401);
    const callerId = userData.user.id;

    // 2. Body: { kind, id, previous }
    let kind: Kind;
    let id: string;
    let previous: Previous = {};
    try {
      const body = await req.json();
      kind = body.kind;
      id = body.id;
      if (body.previous && typeof body.previous === "object") previous = body.previous;
    } catch {
      return json({ error: "invalid_json" }, 400);
    }
    if (!KINDS.includes(kind) || typeof id !== "string" || !id) return json({ error: "invalid_request" }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // 3. Re-read the activity; only its creator may announce a move.
    const activity = await loadActivity(admin, kind, id);
    if (!activity) return json({ error: "not_found" }, 404);
    if (activity.creator_id !== callerId) return json({ error: "forbidden" }, 403);
    if (activity.status === "cancelled") return json({ success: true, recipients: 0, reason: "cancelled" });

    const newKey = activity.dateTime ?? `${activity.startDate}/${activity.endDate}`;
    const type = `${kind}_rescheduled`;

    // 4. Same move already announced (double tap): say nothing twice.
    const { data: already, error: alreadyErr } = await admin
      .from("notifications")
      .select("id")
      .eq("type", type)
      .gte("created_at", new Date(Date.now() - DEDUPE_WINDOW_MS).toISOString())
      .contains("metadata", { [`${kind}_id`]: id, new_key: newKey })
      .limit(1);
    if (alreadyErr) throw alreadyErr;
    if (already && already.length > 0) return json({ success: true, recipients: 0, reason: "already_notified" });

    // 5. Participants (confirmed or still pending), minus the organiser.
    const ids = (await participantIds(admin, kind, id)).filter((u) => u !== callerId);
    if (ids.length === 0) return json({ success: true, recipients: 0 });

    const { data: recipients, error: recErr } = await admin
      .from("profiles")
      .select("user_id, email, name, preferred_language")
      .in("user_id", ids);
    if (recErr) throw recErr;

    // 6. In-app, in each recipient's language.
    const rows = (recipients ?? []).map((r: any) => {
      const lang = normalizeLang(r.preferred_language);
      const parts = [`"${activity.title}"`, dateLabel(activity, lang), activity.location].filter(Boolean);
      return {
        user_id: r.user_id,
        type,
        title: TEXT[lang][kind],
        message: parts.join(" · "),
        metadata: {
          [`${kind}_id`]: id,
          [`${kind}_title`]: activity.title,
          new_key: newKey,
          date_time: activity.dateTime ?? null,
          start_date: activity.startDate ?? null,
          end_date: activity.endDate ?? null,
          location: activity.location,
        },
      };
    });
    const { error: insErr } = await admin.from("notifications").insert(rows);
    if (insErr) throw insErr;

    // 7. Email, off the request path.
    const targets = (recipients ?? []).filter((r: any) => r.email);
    const sendEmails = runPool(targets, EMAIL_CONCURRENCY, async (r: any) => {
      const lang = normalizeLang(r.preferred_language);
      await sendAppEmail(admin, {
        templateName: "activity-rescheduled",
        recipientEmail: r.email,
        idempotencyKey: `activity-rescheduled-${kind}-${id}-${newKey}-${r.user_id}`,
        templateData: {
          lang,
          recipientName: r.name,
          kind,
          activityId: id,
          title: activity.title,
          newDate: dateLabel(activity, lang),
          previousDate: dateLabel(previous, lang),
          location: activity.location ?? undefined,
        },
      });
    });
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(sendEmails);
    else await sendEmails;

    return json({ success: true, recipients: rows.length, emails: targets.length });
  } catch (error: any) {
    console.error("notify-activity-rescheduled error:", error);
    return json({ error: error?.message ?? "internal_error" }, 500);
  }
});

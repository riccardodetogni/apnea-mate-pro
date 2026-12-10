import { sendAppEmail } from "../_shared/send-app-email.ts";
// Tells the members of a group that it has published new activities.
//
// Called by the app right after it creates sessions / an event / a course with
// a group_id. One call covers one publication: a multi-date session batch is a
// single call, so members get ONE aggregated notification and email instead of
// one per date.
//
// Channels:
//   - in-app: a `group_activity_published` row in notifications per member;
//   - push:   free, via the trg_notifications_push trigger on that insert
//             (gated by profiles.push_notify_social in the dispatcher);
//   - email:  send-transactional-email, gated by
//             profiles.email_notify_group_activity.
//
// The body only names what was created. Everything else is re-read with the
// service role, and the caller must be the creator of every activity, they must
// be fresh and not yet announced, so the endpoint cannot be used to spam a group.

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

const NOTIFICATION_TYPE = "group_activity_published";
const MAX_IDS = 50;
// Only a just-created publication may be announced.
const FRESH_WINDOW_MS = 30 * 60_000;
const PROFILE_CHUNK = 100;
const INSERT_CHUNK = 500;
const EMAIL_CONCURRENCY = 8;
// Items listed in the email / in-app message for a batch.
const MAX_LISTED_EMAIL = 5;
const MAX_LISTED_INAPP = 3;

interface Activity {
  id: string;
  title: string;
  group_id: string | null;
  creator_id: string;
  status: string;
  created_at: string;
  sortKey: string;
  location: string | null;
  // Session: date_time. Event/course: start_date + end_date (date only).
  dateTime?: string;
  startDate?: string;
  endDate?: string;
}

interface Recipient {
  user_id: string;
  email: string | null;
  name: string | null;
  preferred_language: string | null;
  email_notify_group_activity: boolean | null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const chunk = <T>(arr: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

async function loadActivities(admin: any, kind: Kind, ids: string[]): Promise<Activity[]> {
  if (kind === "session") {
    const { data, error } = await admin
      .from("sessions")
      .select("id, title, date_time, group_id, creator_id, status, created_at, spot:spots(name)")
      .in("id", ids);
    if (error) throw error;
    return (data ?? []).map((s: any) => ({
      id: s.id,
      title: s.title,
      group_id: s.group_id,
      creator_id: s.creator_id,
      status: s.status,
      created_at: s.created_at,
      sortKey: s.date_time,
      location: s.spot?.name ?? null,
      dateTime: s.date_time,
    }));
  }

  const table = kind === "event" ? "events" : "courses";
  const { data, error } = await admin
    .from(table)
    .select("id, title, start_date, end_date, location, group_id, creator_id, status, created_at")
    .in("id", ids);
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    id: r.id,
    title: r.title,
    group_id: r.group_id,
    creator_id: r.creator_id,
    status: r.status,
    created_at: r.created_at,
    sortKey: r.start_date,
    location: r.location ?? null,
    startDate: r.start_date,
    endDate: r.end_date,
  }));
}

function dateLabel(a: Activity, lang: EmailLang, short = false): string {
  if (a.dateTime) {
    return short
      ? formatAppDateTime(a.dateTime, lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
      : formatAppDateTime(a.dateTime, lang);
  }
  const opts: Intl.DateTimeFormatOptions = short
    ? { day: "numeric", month: "short" }
    : { day: "numeric", month: "long", year: "numeric" };
  const start = formatAppDate(a.startDate, lang, opts);
  return !a.endDate || a.endDate === a.startDate ? start : `${start} – ${formatAppDate(a.endDate, lang, opts)}`;
}

const NOUN: Record<EmailLang, Record<Kind, { newOne: string; newMany: string; others: string }>> = {
  it: {
    session: { newOne: "Nuova sessione", newMany: "nuove sessioni", others: "altre" },
    event: { newOne: "Nuovo evento", newMany: "nuovi eventi", others: "altri" },
    course: { newOne: "Nuovo corso", newMany: "nuovi corsi", others: "altri" },
  },
  en: {
    session: { newOne: "New session", newMany: "new sessions", others: "" },
    event: { newOne: "New event", newMany: "new events", others: "" },
    course: { newOne: "New course", newMany: "new courses", others: "" },
  },
};

function inAppText(kind: Kind, groupName: string, items: Activity[], lang: EmailLang) {
  const n = NOUN[lang][kind];
  const first = items[0];

  if (items.length === 1) {
    const parts = [`"${first.title}"`, dateLabel(first, lang)];
    if (first.location) parts.push(first.location);
    return {
      title: `${n.newOne} in ${groupName}`,
      message: parts.join(" · "),
    };
  }

  const dates = items.slice(0, MAX_LISTED_INAPP).map((a) => dateLabel(a, lang, true)).join(", ");
  const rest = items.length - MAX_LISTED_INAPP;
  const more = rest > 0 ? (lang === "en" ? ` and ${rest} more` : ` e ${n.others} ${rest}`) : "";
  return {
    title: `${items.length} ${n.newMany} in ${groupName}`,
    message: `"${first.title}" · ${dates}${more}`,
  };
}

async function runPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      try {
        await fn(item);
      } catch (e) {
        console.error("notify-group-activity worker error:", e);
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

    // 2. Body: { kind, ids }
    let kind: Kind;
    let ids: string[];
    try {
      const body = await req.json();
      kind = body.kind;
      ids = Array.isArray(body.ids) ? [...new Set<string>(body.ids.filter((x: unknown) => typeof x === "string"))] : [];
    } catch {
      return json({ error: "invalid_json" }, 400);
    }
    if (!KINDS.includes(kind) || ids.length === 0 || ids.length > MAX_IDS) {
      return json({ error: "invalid_request" }, 400);
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // 3. Re-read the activities and check the caller may announce them.
    const all = await loadActivities(admin, kind, ids);
    if (all.length !== ids.length) return json({ error: "not_found" }, 404);
    if (all.some((a) => a.creator_id !== callerId)) return json({ error: "forbidden" }, 403);

    const groupId = all[0].group_id;
    if (!groupId || all.some((a) => a.group_id !== groupId)) return json({ error: "invalid_group" }, 400);

    const now = Date.now();
    if (all.some((a) => now - new Date(a.created_at).getTime() > FRESH_WINDOW_MS)) {
      return json({ error: "not_fresh" }, 409);
    }

    const items = all.filter((a) => a.status === "active").sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    if (items.length === 0) return json({ success: true, recipients: 0, reason: "nothing_active" });
    const activityIds = items.map((a) => a.id);

    // 4. Announce once. A batch is always announced by a single call, so one id
    //    is enough to tell whether this publication has gone out already.
    const { data: already, error: alreadyErr } = await admin
      .from("notifications")
      .select("id")
      .eq("type", NOTIFICATION_TYPE)
      .gte("created_at", new Date(now - 2 * FRESH_WINDOW_MS).toISOString())
      .contains("metadata", { activity_ids: [activityIds[0]] })
      .limit(1);
    if (alreadyErr) throw alreadyErr;
    if (already && already.length > 0) return json({ success: true, recipients: 0, reason: "already_notified" });

    // 5. Group and its approved members (the creator is the owner even without a
    //    membership row), minus whoever published.
    const { data: group, error: groupErr } = await admin
      .from("groups")
      .select("id, name, created_by")
      .eq("id", groupId)
      .single();
    if (groupErr || !group) return json({ error: "group_not_found" }, 404);

    const { data: members, error: membersErr } = await admin
      .from("group_members")
      .select("user_id")
      .eq("group_id", groupId)
      .eq("status", "approved");
    if (membersErr) throw membersErr;

    const recipientIds = new Set<string>((members ?? []).map((m: any) => m.user_id));
    if (group.created_by) recipientIds.add(group.created_by);
    recipientIds.delete(callerId);
    if (recipientIds.size === 0) return json({ success: true, recipients: 0 });

    const recipients: Recipient[] = [];
    for (const part of chunk([...recipientIds], PROFILE_CHUNK)) {
      const { data, error } = await admin
        .from("profiles")
        .select("user_id, email, name, preferred_language, email_notify_group_activity")
        .in("user_id", part);
      if (error) throw error;
      recipients.push(...(data ?? []));
    }

    // 6. In-app (+ push through the notifications trigger), in each recipient's language.
    const single = items.length === 1;
    const idKey = `${kind}_id`;
    const titleKey = `${kind}_title`;
    const metadata: Record<string, unknown> = {
      group_id: groupId,
      group_name: group.name,
      activity_kind: kind,
      activity_ids: activityIds,
      count: items.length,
      // Single activity: opens it. Batch: no activity id, so it opens the group.
      ...(single ? { [idKey]: items[0].id, [titleKey]: items[0].title } : {}),
    };

    const rows = recipients.map((r) => {
      const { title, message } = inAppText(kind, group.name, items, normalizeLang(r.preferred_language));
      return { user_id: r.user_id, type: NOTIFICATION_TYPE, title, message, metadata };
    });
    for (const part of chunk(rows, INSERT_CHUNK)) {
      const { error } = await admin.from("notifications").insert(part);
      if (error) throw error;
    }

    // 7. Email, off the request path: the in-app rows above are the dedupe
    //    marker, and send-transactional-email only renders and enqueues.
    const emailTargets = recipients.filter((r) => r.email && r.email_notify_group_activity !== false);
    const sendEmails = runPool(emailTargets, EMAIL_CONCURRENCY, async (r) => {
      const lang = normalizeLang(r.preferred_language);
      const error = await sendAppEmail(admin, {
          templateName: "group-activity-published",
          recipientEmail: r.email,
          idempotencyKey: `group-activity-${kind}-${activityIds[0]}-${r.user_id}`,
          templateData: {
            lang,
            recipientName: r.name,
            groupName: group.name,
            groupId,
            kind,
            count: items.length,
            activityId: single ? items[0].id : undefined,
            items: items.slice(0, MAX_LISTED_EMAIL).map((a) => ({
              title: a.title,
              date: dateLabel(a, lang),
              location: a.location ?? undefined,
            })),
            moreCount: Math.max(0, items.length - MAX_LISTED_EMAIL),
          },
      }).then(() => null, (e) => e);
      if (error) console.error("group activity email failed", { userId: r.user_id, error });
    });

    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(sendEmails);
    else await sendEmails;

    return json({ success: true, recipients: recipients.length, emails: emailTargets.length });
  } catch (error: any) {
    console.error("notify-group-activity error:", error);
    return json({ error: error?.message ?? "internal_error" }, 500);
  }
});

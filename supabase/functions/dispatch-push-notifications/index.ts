// Drains the push_notifications pgmq queue and delivers to APNs (iOS) and
// FCM v1 (Android).
//
// Provider choice: @capacitor/push-notifications hands back a raw APNs token on
// iOS, so talking to APNs directly avoids pulling the Firebase iOS SDK,
// GoogleService-Info.plist, CocoaPods and a third-party privacy disclosure into
// the app purely to reach a service Apple already gives us. Android still needs
// FCM. Because device_push_tokens.platform is stored per row, swapping to a
// single provider later is a change in this file only.
//
// Safe to deploy before credentials exist: without APNS_* / FCM_* env vars the
// dispatcher logs and marks messages skipped instead of erroring in a loop.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.90.1";
import { createHash, timingSafeEqual } from "node:crypto";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const BATCH_SIZE = 50;
const VISIBILITY_TIMEOUT_S = 30;
const MAX_ATTEMPTS = 5;

interface QueueMessage {
  kind: "notification" | "chat";
  user_id: string;
  notification_id?: string;
  conversation_id?: string;
  type?: string;
  title: string;
  body: string;
  route: string;
}

interface TokenRow {
  id: string;
  token: string;
  platform: "ios" | "android" | "web";
}

// ---------------------------------------------------------------------------
// APNs — ES256 JWT, refreshed at most hourly (Apple requires 20-60 min cadence)
// ---------------------------------------------------------------------------
let apnsJwt: { token: string; mintedAt: number } | null = null;

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  const raw = atob(body);
  const buf = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
  return buf.buffer;
}

function b64url(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Accept either naming. APNS_KEY_P8 / APNS_TOPIC are the APNs-spec terms
// (apns-topic is literally the bundle id); APNS_PRIVATE_KEY / APNS_BUNDLE_ID
// read more obviously. Supporting both means a secret set under either name
// works, instead of the dispatcher silently skipping every message forever
// because it was looking for a differently-named variable.
const apnsPrivateKey = () => Deno.env.get("APNS_KEY_P8") ?? Deno.env.get("APNS_PRIVATE_KEY");
const apnsTopic = () => Deno.env.get("APNS_TOPIC") ?? Deno.env.get("APNS_BUNDLE_ID");

async function getApnsJwt(): Promise<string | null> {
  const p8 = apnsPrivateKey();
  const keyId = Deno.env.get("APNS_KEY_ID");
  const teamId = Deno.env.get("APNS_TEAM_ID");
  if (!p8 || !keyId || !teamId) return null;

  if (apnsJwt && Date.now() - apnsJwt.mintedAt < 45 * 60 * 1000) return apnsJwt.token;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(p8),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );

  const header = b64url(JSON.stringify({ alg: "ES256", kid: keyId }));
  const claims = b64url(JSON.stringify({ iss: teamId, iat: Math.floor(Date.now() / 1000) }));
  const signingInput = `${header}.${claims}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      new TextEncoder().encode(signingInput),
    ),
  );

  const token = `${signingInput}.${b64url(sig)}`;
  apnsJwt = { token, mintedAt: Date.now() };
  return token;
}

interface SendResult {
  ok: boolean;
  invalidToken: boolean;
  error?: string;
  providerId?: string;
}

async function sendApns(token: string, msg: QueueMessage, badge: number): Promise<SendResult> {
  const jwt = await getApnsJwt();
  const topic = apnsTopic();
  if (!jwt || !topic) return { ok: false, invalidToken: false, error: "apns_not_configured" };

  // Sandbox for development builds; production for TestFlight/App Store.
  // A token minted by the wrong environment is rejected with BadDeviceToken,
  // which is indistinguishable from a genuinely dead token — so on that error
  // we retry the other environment before writing the token off. Dev builds
  // (Xcode) and TestFlight builds of the same app can then coexist.
  const primary = Deno.env.get("APNS_HOST") ?? "api.push.apple.com";
  const secondary = primary.includes("sandbox")
    ? "api.push.apple.com"
    : "api.sandbox.push.apple.com";

  const attempt = async (host: string): Promise<SendResult> => {
    const res = await fetch(`https://${host}/3/device/${token}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${jwt}`,
        "apns-topic": topic,
        "apns-push-type": "alert",
        "apns-priority": "10",
        ...(msg.notification_id ? { "apns-collapse-id": msg.notification_id.slice(0, 64) } : {}),
        "content-type": "application/json",
      },
      body: JSON.stringify({
        aps: {
          alert: { title: msg.title, body: msg.body },
          sound: "default",
          badge,
        },
        route: msg.route,
        notification_id: msg.notification_id ?? null,
        type: msg.type ?? msg.kind,
      }),
    });

    if (res.status === 200) {
      return { ok: true, invalidToken: false, providerId: res.headers.get("apns-id") ?? undefined };
    }

    const text = await res.text().catch(() => "");
    // 410 Unregistered / 400 BadDeviceToken mean the install is gone for good.
    const invalid = res.status === 410 || text.includes("BadDeviceToken") || text.includes("Unregistered");
    return { ok: false, invalidToken: invalid, error: `apns_${host}_${res.status}:${text.slice(0, 200)}` };
  };

  const first = await attempt(primary);
  if (first.ok || !first.invalidToken) return first;

  const second = await attempt(secondary);
  if (second.ok) return second;
  return { ...second, error: `${first.error} | ${second.error}` };
}


// ---------------------------------------------------------------------------
// FCM v1 — RS256 service-account JWT exchanged for an OAuth access token
// ---------------------------------------------------------------------------
let fcmToken: { token: string; expiresAt: number } | null = null;

async function getFcmAccessToken(): Promise<string | null> {
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT_JSON");
  if (!raw) return null;
  if (fcmToken && Date.now() < fcmToken.expiresAt - 60_000) return fcmToken.token;

  const sa = JSON.parse(raw) as { client_email: string; private_key: string };
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signingInput = `${header}.${claims}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput)),
  );
  const assertion = `${signingInput}.${b64url(sig)}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  fcmToken = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return fcmToken.token;
}

async function sendFcm(token: string, msg: QueueMessage): Promise<SendResult> {
  const accessToken = await getFcmAccessToken();
  const projectId = Deno.env.get("FCM_PROJECT_ID");
  if (!accessToken || !projectId) {
    return { ok: false, invalidToken: false, error: "fcm_not_configured" };
  }

  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: msg.title, body: msg.body },
        data: {
          route: msg.route,
          notification_id: msg.notification_id ?? "",
          type: msg.type ?? msg.kind,
        },
        android: {
          priority: "HIGH",
          notification: {
            channel_id: msg.kind === "chat" ? "chat" : "social",
            sound: "default",
            ...(msg.notification_id ? { tag: msg.notification_id } : {}),
          },
        },
      },
    }),
  });

  if (res.ok) {
    const json = await res.json().catch(() => ({}));
    return { ok: true, invalidToken: false, providerId: json?.name };
  }
  const text = await res.text().catch(() => "");
  const invalid = text.includes("UNREGISTERED") || text.includes("INVALID_ARGUMENT");
  return { ok: false, invalidToken: invalid, error: `fcm_${res.status}:${text.slice(0, 200)}` };
}

// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Only the scheduler may drain the queue.
  //
  // This is enforced here rather than relying on the platform's verify_jwt,
  // because (a) the function was observed answering 200 to a completely
  // unauthenticated POST, and (b) verify_jwt would accept ANY valid JWT,
  // including the anon key that every app user holds.
  //
  // The exposure is not push injection — recipients come from the queue payload,
  // not the request. It is that each read increments read_ct, so a handful of
  // unsolicited calls would exhaust the retry budget and archive undelivered
  // notifications to the DLQ.
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const isServiceRoleJwt = (token: string): boolean => {
    try {
      const part = token.split(".")[1];
      if (!part) return false;
      const json = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
      return JSON.parse(json)?.role === "service_role";
    } catch {
      return false;
    }
  };
  // Lovable-managed schedules authenticate with LOVABLE_CRON_SECRET (not a JWT).
  // The legacy pg_cron jobs read the service-role key from a vault secret that
  // disappeared in October, so pushes stopped; both are accepted.
  const isCronSecret = (token: string): boolean => {
    const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
    const provided = digest(token);
    return [Deno.env.get("LOVABLE_CRON_SECRET"), Deno.env.get("LOVABLE_CRON_SECRET_PREVIOUS")]
      .filter((v): v is string => !!v)
      .some((secret) => timingSafeEqual(provided, digest(secret)));
  };
  if (!bearer || (bearer !== serviceKey && !isServiceRoleJwt(bearer) && !isCronSecret(bearer))) {
    return new Response(JSON.stringify({ error: "forbidden" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }


  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);

  const stats = { read: 0, sent: 0, skipped: 0, failed: 0, invalidated: 0 };

  const { data: batch, error: readErr } = await supabase.rpc("read_push_batch", {
    batch_size: BATCH_SIZE,
    vt: VISIBILITY_TIMEOUT_S,
  });

  if (readErr) {
    console.error("read_push_batch failed", readErr);
    return new Response(JSON.stringify({ error: readErr.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  for (const row of (batch ?? []) as Array<{ msg_id: number; read_ct: number; message: QueueMessage }>) {
    stats.read++;
    const msg = row.message;

    try {
      // Preferences. A muted user is a successful no-op, not a failure.
      const { data: profile } = await supabase
        .from("profiles")
        .select("push_enabled, push_notify_chat, push_notify_social")
        .eq("user_id", msg.user_id)
        .maybeSingle();

      const wants =
        profile?.push_enabled !== false &&
        (msg.kind === "chat"
          ? profile?.push_notify_chat !== false
          : profile?.push_notify_social !== false);

      if (!wants) {
        stats.skipped++;
        await supabase.rpc("delete_push", { message_id: row.msg_id });
        continue;
      }

      const { data: tokens } = await supabase
        .from("device_push_tokens")
        .select("id, token, platform")
        .eq("user_id", msg.user_id)
        .is("revoked_at", null);

      const rows = (tokens ?? []) as TokenRow[];
      if (rows.length === 0) {
        stats.skipped++;
        await supabase.rpc("delete_push", { message_id: row.msg_id });
        continue;
      }

      // iOS badge = unread count, computed here so the number is always truthful.
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", msg.user_id)
        .eq("read", false);
      const badge = count ?? 0;

      let anySent = false;
      for (const tokenRow of rows) {
        const result =
          tokenRow.platform === "ios"
            ? await sendApns(tokenRow.token, msg, badge)
            : tokenRow.platform === "android"
              ? await sendFcm(tokenRow.token, msg)
              : { ok: false, invalidToken: false, error: "web_push_unsupported" };

        if (result.ok) {
          anySent = true;
          stats.sent++;
        } else if (result.invalidToken) {
          stats.invalidated++;
          await supabase
            .from("device_push_tokens")
            .update({ revoked_at: new Date().toISOString() })
            .eq("id", tokenRow.id);
        } else {
          stats.failed++;
        }

        await supabase.from("push_send_log").insert({
          user_id: msg.user_id,
          token_id: tokenRow.id,
          notification_id: msg.notification_id ?? null,
          status: result.ok ? "sent" : result.invalidToken ? "invalid_token" : "failed",
          provider_message_id: result.providerId ?? null,
          error_message: result.error ?? null,
        });
      }

      if (anySent) {
        await supabase.rpc("delete_push", { message_id: row.msg_id });
      } else if (row.read_ct >= MAX_ATTEMPTS) {
        // Give up, but keep the payload: a message that could never be
        // delivered is exactly the thing worth being able to inspect later.
        await supabase.rpc("archive_push_to_dlq", { message_id: row.msg_id, payload: msg });
      }
      // Otherwise leave it: the visibility timeout will re-present it.
    } catch (e) {
      stats.failed++;
      console.error("push dispatch error", { msg_id: row.msg_id, error: String(e) });
      if (row.read_ct >= MAX_ATTEMPTS) {
        await supabase.rpc("archive_push_to_dlq", { message_id: row.msg_id, payload: msg });
      }
    }
  }

  return new Response(JSON.stringify(stats), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});

// Account deletion.
//
// Apple guideline 5.1.1(v) requires an app that supports account creation to let
// the user INITIATE deletion from inside the app; "deactivate" is explicitly not
// enough. Google Play requires the same plus a publicly reachable web URL. This
// app had no deletion path at all, which is a certain rejection on both stores.
//
// RETENTION POLICY — read before changing.
// Apnea Mate is not a pure social app: the registro / libretti features are dive
// register records with legal record-keeping value for the diving centre, and a
// dive log countersigned by an instructor is evidence about the INSTRUCTOR's
// activity too, not only the diver's. So deletion is:
//
//   * hard delete  — the auth user, and personal/social content that belongs
//                    solely to this user (profile, sessions they created,
//                    messages, group memberships, follows, push tokens);
//   * anonymise    — dive logs and register entries that are part of a centre's
//                    records. The row survives with the personal identifiers
//                    stripped, so the register stays internally consistent and
//                    other divers' records do not develop holes.
//
// Whatever is decided here MUST match what /privacy tells users.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.90.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  // 1. Identify the caller from their own JWT. Deletion is only ever self-service:
  //    we never accept a user id from the request body.
  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "not_authenticated" }, 401);

  const anon = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );

  const { data: userData, error: userErr } = await anon.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "not_authenticated" }, 401);
  const userId = userData.user.id;

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // 2. Everything happens inside public.delete_user_account(), in ONE database
  //    transaction: anonymise the retained register records, delete the
  //    personal and social content, then the auth user. Either all of it
  //    happens or none of it does.
  //
  //    This used to be a sequence of separate calls with errors swallowed. When
  //    the final auth deletion failed (dive_logs.user_id referenced auth.users
  //    with no ON DELETE rule, and the closed-register guard blocked the
  //    anonymisation) the user was left with a scrubbed profile, no messages or
  //    memberships, and a working login: dropped into onboarding as
  //    "Utente eliminato".
  const { error } = await admin.rpc("delete_user_account", { _uid: userId });
  if (error) {
    console.error("[delete-account] failed, nothing was deleted", { userId, error: error.message });
    return json({ error: "delete_failed", detail: error.message }, 500);
  }

  console.log("[delete-account] completed", { userId });
  return json({ ok: true });
});

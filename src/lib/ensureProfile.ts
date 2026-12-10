import { supabase } from "@/integrations/supabase/client";
import { reconcileLanguageOnSignIn } from "@/lib/syncLanguage";

/**
 * Creates the signed-in user's `profiles` row (and default role) when it is
 * missing, and does nothing when it already exists.
 *
 * Why this exists: profile creation used to rely solely on the
 * `on_auth_user_created` trigger on `auth.users`. That trigger is absent on the
 * staging database (auth-schema triggers do not survive a project clone), which
 * left accounts with no profile row at all — an onboarding loop that could never
 * save, a generic "Utente" name, and an unusable profile page. Recovering in a
 * `public` RPC the app calls makes signup self-healing in every environment,
 * regardless of the trigger.
 *
 * Never throws: a failure here must not block rendering the app.
 */
export async function ensureProfile(): Promise<void> {
  const { error } = await supabase.rpc("ensure_profile");
  if (error) console.error("ensure_profile failed:", error);
  // Settle the language between this device and the profile on every sign-in.
  await reconcileLanguageOnSignIn();
}

/**
 * Where an authenticated user should land. Onboarding is considered incomplete
 * while `location` is unset — but only after we know a profile row exists, so a
 * missing row cannot pin the user to /onboarding forever.
 */
export async function resolvePostAuthRoute(userId: string): Promise<string> {
  const read = () =>
    supabase.from("profiles").select("location").eq("user_id", userId).maybeSingle();

  let { data: profile } = await read();

  if (!profile) {
    await ensureProfile();
    ({ data: profile } = await read());
  }

  return profile?.location ? "/community" : "/onboarding";
}

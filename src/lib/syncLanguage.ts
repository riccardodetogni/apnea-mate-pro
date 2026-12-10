import { supabase } from "@/integrations/supabase/client";
import { getLanguage, setLanguage, type Language } from "@/lib/i18n";

/**
 * `profiles.preferred_language` is the user's language for the app and for
 * backend emails (and marketing exports). `preferred_language_chosen` tells an
 * explicit pick (the IT/EN toggle) apart from a guess taken from the device:
 * a pick follows the user to every device, a guess follows the latest device.
 *
 * Everything here is best-effort: it never throws.
 */

// A pick made while signed out (Auth/Landing toggle), saved at the next sign-in.
const PENDING_CHOICE_KEY = "apnea-mate-lang-pending";

const isLanguage = (v: unknown): v is Language => v === "it" || v === "en";

async function currentUserId(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user?.id ?? null;
}

async function writeLanguage(uid: string, lang: Language, chosen: boolean): Promise<boolean> {
  const { error } = await supabase
    .from("profiles")
    .update({ preferred_language: lang, preferred_language_chosen: chosen })
    .eq("user_id", uid);
  if (error) console.error("saving preferred_language failed:", error);
  return !error;
}

const readPendingChoice = (): Language | null => {
  try {
    const v = localStorage.getItem(PENDING_CHOICE_KEY);
    return isLanguage(v) ? v : null;
  } catch {
    return null;
  }
};

const setPendingChoice = (lang: Language | null) => {
  try {
    if (lang) localStorage.setItem(PENDING_CHOICE_KEY, lang);
    else localStorage.removeItem(PENDING_CHOICE_KEY);
  } catch {
    /* storage unavailable: the pick stays device-only */
  }
};

/** The user picked a language: save it to the profile as their choice. */
export async function saveLanguageChoice(lang: Language): Promise<void> {
  try {
    const uid = await currentUserId();
    if (!uid) {
      setPendingChoice(lang);
      return;
    }
    if (await writeLanguage(uid, lang, true)) setPendingChoice(null);
  } catch (e) {
    console.error("saveLanguageChoice failed:", e);
  }
}

/**
 * On sign-in, settle the language between this device and the profile:
 * a pick made while signed out wins and is saved; otherwise a pick stored on
 * the profile is applied here; otherwise the device language is saved as the
 * profile's best guess.
 */
export async function reconcileLanguageOnSignIn(): Promise<void> {
  try {
    const uid = await currentUserId();
    if (!uid) return;

    const pending = readPendingChoice();
    if (pending) {
      if (await writeLanguage(uid, pending, true)) setPendingChoice(null);
      return;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("preferred_language, preferred_language_chosen")
      .eq("user_id", uid)
      .maybeSingle();
    if (error || !data) {
      if (error) console.error("reading preferred_language failed:", error);
      return;
    }

    const device = getLanguage();
    if (data.preferred_language_chosen) {
      if (isLanguage(data.preferred_language) && data.preferred_language !== device) {
        setLanguage(data.preferred_language);
      }
    } else if (data.preferred_language !== device) {
      await writeLanguage(uid, device, false);
    }
  } catch (e) {
    console.error("reconcileLanguageOnSignIn failed:", e);
  }
}

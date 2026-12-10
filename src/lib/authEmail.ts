import { supabase } from "@/integrations/supabase/client";
import { authRedirectUrl, isNative } from "@/lib/platform";
import { getLanguage } from "@/lib/i18n";

/**
 * Everything the auth pages share about the emails Supabase sends (sign-up
 * confirmation, password reset). Kept in its own module so the lazy-loaded
 * pages don't have to import each other and end up in the same chunk.
 */

/** Remembered address, so the code-entry pages can prefill it. */
export const PENDING_RESET_EMAIL_KEY = "apnea-mate-pending-reset-email";
export const PENDING_SIGNUP_EMAIL_KEY = "apnea-mate-pending-signup-email";

/**
 * Where the link in an auth email lands.
 *
 * The query string is also read by auth-email-hook. `src=app` makes it send the
 * code-only email, because a link tapped on the phone opens Safari, never the
 * app. `lang` picks the email's language.
 *
 * App sign-ups land on /email-confirmed, which tells the user to go back to the
 * app instead of carrying on in the browser. On native the host is SITE_URL,
 * the same host the reset redirect has always used, so Supabase's redirect
 * allow-list needs no new entry.
 */
export const signupEmailRedirect = () =>
  authRedirectUrl(
    isNative
      ? `/email-confirmed?src=app&lang=${getLanguage()}`
      : `/auth?lang=${getLanguage()}`,
  );

export const recoveryEmailRedirect = () =>
  authRedirectUrl(`/reset-password?lang=${getLanguage()}${isNative ? "&src=app" : ""}`);

/** Resend the sign-up email, landing where the original one did. */
export const resendSignupEmail = (email: string) =>
  supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: signupEmailRedirect() },
  });

/**
 * Supabase lets each project pick an email OTP length between 6 and 10 digits,
 * and the email shows whatever the project is set to. The inputs used to cap at
 * 6, so a longer code was silently truncated and could never verify.
 */
export const OTP_MIN_LENGTH = 6;
export const OTP_MAX_LENGTH = 10;

export const normalizeOtp = (raw: string) => raw.replace(/\D/g, "").slice(0, OTP_MAX_LENGTH);

export const isPlausibleOtp = (code: string) =>
  code.length >= OTP_MIN_LENGTH && code.length <= OTP_MAX_LENGTH;

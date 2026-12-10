import { t } from "@/lib/i18n";

/**
 * Supabase auth error code. Newer responses carry `code`; older ones only a
 * message, so the few messages the app branches on are mapped too.
 */
export function authErrorCode(error: unknown): string | undefined {
  const e = error as { code?: string; message?: string } | null | undefined;
  if (e?.code) return e.code;
  const message = e?.message ?? "";
  if (message.includes("Invalid login credentials")) return "invalid_credentials";
  if (message.includes("Email not confirmed")) return "email_not_confirmed";
  if (message.includes("already registered")) return "user_already_exists";
  if (message.includes("you can only request this after")) return "over_email_send_rate_limit";
  return undefined;
}

/**
 * Seconds Supabase asks us to wait before sending another email
 * ("For security purposes, you can only request this after 42 seconds.").
 */
export function retryAfterSeconds(error: unknown): number | null {
  const message = (error as { message?: string } | null)?.message ?? "";
  const match = /after (\d+) seconds?/.exec(message);
  return match ? Number(match[1]) : null;
}

/** A user-facing, translated message for a Supabase auth error. */
export function authErrorMessage(error: unknown): string {
  switch (authErrorCode(error)) {
    case "invalid_credentials":
      return t("authInvalidCredentials");
    case "email_not_confirmed":
      return t("emailNotConfirmedLogin");
    case "user_already_exists":
    case "email_exists":
      return t("authAlreadyRegisteredDesc");
    case "weak_password":
      return t("authWeakPassword");
    case "same_password":
      return t("authSamePassword");
    case "over_email_send_rate_limit":
    case "over_request_rate_limit": {
      const seconds = retryAfterSeconds(error);
      return seconds ? t("authRetryIn", { seconds }) : t("authRateLimited");
    }
    case "email_address_invalid":
      return t("authInvalidEmail");
    case "otp_expired":
      return t("confirmCodeInvalid");
    default:
      console.error("Unmapped auth error:", error);
      return t("authGenericError");
  }
}

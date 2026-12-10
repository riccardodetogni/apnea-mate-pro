import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CheckCircle, Loader2, Smartphone, TriangleAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { appDeepLink, isNative, storageRemove } from "@/lib/platform";
import { PENDING_SIGNUP_EMAIL_KEY } from "@/lib/authEmail";
import { resolvePostAuthRoute } from "@/lib/ensureProfile";
import { t } from "@/lib/i18n";
import { useLanguage } from "@/contexts/LanguageContext";
import { Logo } from "@/components/brand/Logo";

type Stage = "verifying" | "choose" | "confirmed" | "invalid";
type LinkType = "signup" | "recovery";

/**
 * Where the link in an in-app auth email lands. auth-email-hook swaps
 * Supabase's verify link for /auth/confirm?token_hash=…&type=… on emails the
 * app asked for (src=app).
 *
 * The path is a Universal Link, so on a phone with the app it opens the app,
 * which verifies the token right here and carries on signed in. When a browser
 * opens it instead (a mail app's built-in browser, a computer), the page offers
 * to hand the same link to the app through the custom scheme, or to finish in
 * the browser the way /email-confirmed and /reset-password?src=app always have.
 */
const AuthConfirm = () => {
  useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tokenHash = searchParams.get("token_hash");
  const typeParam = searchParams.get("type");
  const type: LinkType | null = typeParam === "signup" || typeParam === "recovery" ? typeParam : null;
  const [stage, setStage] = useState<Stage>(
    !tokenHash || !type ? "invalid" : isNative ? "verifying" : "choose",
  );
  // The token works once: a second verifyOtp would fail and replace the success.
  const started = useRef(false);

  const verify = async () => {
    if (started.current) return;
    started.current = true;
    if (!tokenHash || !type) {
      setStage("invalid");
      return;
    }
    setStage("verifying");
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error || !data.user) {
      setStage("invalid");
      return;
    }
    if (type === "recovery") {
      // ResetPassword finds the session and opens straight on the new-password form.
      navigate(isNative ? "/reset-password" : "/reset-password?src=app", { replace: true });
      return;
    }
    await storageRemove(PENDING_SIGNUP_EMAIL_KEY);
    if (isNative) {
      navigate(await resolvePostAuthRoute(data.user.id), { replace: true });
      return;
    }
    // A sign-up started in the app: end the browser session so the user carries
    // on in the app, as /email-confirmed does.
    await supabase.auth.signOut({ scope: "local" });
    setStage("confirmed");
  };

  useEffect(() => {
    if (isNative) void verify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (stage === "verifying") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const icon =
    stage === "confirmed" ? (
      <CheckCircle className="w-8 h-8 text-primary" />
    ) : stage === "invalid" ? (
      <TriangleAlert className="w-8 h-8 text-primary" />
    ) : (
      <Smartphone className="w-8 h-8 text-primary" />
    );

  const title =
    stage === "confirmed"
      ? t("confirmCodeSuccess")
      : stage === "invalid"
        ? t("emailLinkInvalidTitle")
        : type === "recovery"
          ? t("resetPassword")
          : t("confirmCodeTitle");

  const description =
    stage === "confirmed"
      ? t("emailConfirmedBackToApp")
      : stage === "invalid"
        ? isNative
          ? t("authLinkInvalidInApp")
          : t("emailLinkInvalidDesc")
        : t("authLinkOpenAppDesc");

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-[380px] animate-fade-in text-center">
        <Logo variant="app" className="w-16 h-16 mx-auto mb-6" />
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
          {icon}
        </div>
        <h1 className="text-xl font-bold text-foreground mb-2">{title}</h1>
        <p className="text-sm text-muted mb-6">{description}</p>

        {stage === "invalid" && isNative ? (
          <Button
            variant="primaryGradient"
            size="lg"
            className="w-full h-12"
            onClick={() =>
              navigate(type === "recovery" ? "/reset-password" : "/confirm-email", { replace: true })
            }
          >
            {t("authLinkEnterCode")}
          </Button>
        ) : (
          <>
            <Button asChild variant="primaryGradient" size="lg" className="w-full h-12 mb-3">
              <a
                href={appDeepLink(
                  stage === "choose"
                    ? `/auth/confirm?${searchParams.toString()}`
                    : stage === "confirmed"
                      ? "/auth?confirmed=1"
                      : "/auth",
                )}
              >
                <Smartphone className="w-5 h-5" />
                {t("openApp")}
              </a>
            </Button>
            {stage === "choose" ? (
              <button
                type="button"
                onClick={() => void verify()}
                className="text-sm text-muted-foreground hover:underline"
              >
                {t("authLinkContinueInBrowser")}
              </button>
            ) : (
              <p className="text-xs text-muted">{t("emailConfirmedOtherDevice")}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default AuthConfirm;

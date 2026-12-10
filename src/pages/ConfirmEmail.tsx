import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { t } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { useCooldown } from "@/hooks/useCooldown";
import { Loader2, MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { storageGet, storageRemove } from "@/lib/platform";
import { PENDING_SIGNUP_EMAIL_KEY, isPlausibleOtp, resendSignupEmail } from "@/lib/authEmail";
import { authErrorMessage, retryAfterSeconds } from "@/lib/authErrors";
import { resolvePostAuthRoute } from "@/lib/ensureProfile";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { CodeEntryForm } from "@/components/auth/CodeEntryForm";

/**
 * Email confirmation by emailed code.
 *
 * In-app sign-ups get an email that carries only the code (auth-email-hook):
 * a link tapped on the phone opens Safari and would finish sign-up there,
 * leaving the app stuck on this screen. verifyOtp() confirms the address and
 * opens the session, and the usual post-auth routing takes over.
 *
 * If the user confirms through a link anyway (older email, another device),
 * the app signs in with the credentials it kept from sign-up when it comes back
 * to the foreground, or when they tap "already confirmed" here.
 */
const ConfirmEmail = () => {
  useLanguage();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [checking, setChecking] = useState(false);
  const resendCooldown = useCooldown();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, completePendingSignup } = useAuth();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const remembered = await storageGet(PENDING_SIGNUP_EMAIL_KEY);
      if (!cancelled && remembered) setEmail(remembered);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Signed in, by the code below or by another path (app resume after
  // confirming via the link): move on to onboarding or the app.
  useEffect(() => {
    if (!user) return;
    (async () => {
      await storageRemove(PENDING_SIGNUP_EMAIL_KEY);
      navigate(await resolvePostAuthRoute(user.id), { replace: true });
    })();
  }, [user, navigate]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !isPlausibleOtp(code)) {
      toast({ title: t("error"), description: t("confirmCodeInvalid"), variant: "destructive" });
      return;
    }

    setVerifying(true);
    const { data, error } = await supabase.auth.verifyOtp({
      email: trimmedEmail,
      token: code,
      type: "signup",
    });
    setVerifying(false);

    if (error || !data.user) {
      toast({ title: t("error"), description: t("confirmCodeInvalid"), variant: "destructive" });
      return;
    }

    // verifyOtp opened the session; the user effect above routes onward.
    toast({ title: t("confirmCodeSuccess") });
  };

  const handleResend = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      toast({ title: t("error"), description: t("authInvalidEmail"), variant: "destructive" });
      return;
    }
    setResending(true);
    const { error } = await resendSignupEmail(trimmedEmail);
    setResending(false);
    if (error) {
      const wait = retryAfterSeconds(error);
      if (wait) resendCooldown.start(wait);
      toast({ title: t("error"), description: authErrorMessage(error), variant: "destructive" });
      return;
    }
    resendCooldown.start();
    toast({ title: t("resendCode"), description: t("resendCodeSent") });
  };

  // "I confirmed through the link": sign in with the sign-up credentials if this
  // app session still has them, otherwise hand over to the login form.
  const handleAlreadyConfirmed = async () => {
    setChecking(true);
    const result = await completePendingSignup();
    setChecking(false);
    if (result === "signed_in") return; // the user effect above navigates
    if (result === "not_confirmed") {
      toast({ title: t("error"), description: t("confirmNotYetConfirmed"), variant: "destructive" });
      return;
    }
    navigate("/auth?mode=login&from=confirm");
  };

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-[380px] animate-fade-in">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
            <MailCheck className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">{t("confirmCodeTitle")}</h1>
          <p className="text-sm text-muted mt-1">{t("confirmCodeSubtitle")}</p>
        </div>

        <CodeEntryForm
          idPrefix="confirm"
          email={email}
          onEmailChange={setEmail}
          code={code}
          onCodeChange={setCode}
          onSubmit={handleVerify}
          busy={verifying}
          submitLabel={t("confirmCodeVerify")}
          submitIcon={<MailCheck className="w-5 h-5" />}
        />

        <div className="flex flex-col items-center gap-3 mt-6 text-sm">
          <button
            type="button"
            onClick={handleResend}
            disabled={resending || resendCooldown.active}
            className="text-primary font-medium hover:underline disabled:opacity-60"
          >
            {resending
              ? t("loading")
              : resendCooldown.active
                ? t("resendIn", { seconds: resendCooldown.remaining })
                : t("resendCode")}
          </button>
          <button
            type="button"
            onClick={handleAlreadyConfirmed}
            disabled={checking}
            className="text-muted-foreground hover:underline disabled:opacity-60 inline-flex items-center gap-2"
          >
            {checking && <Loader2 className="w-4 h-4 animate-spin" />}
            {t("confirmAlreadyConfirmed")}
          </button>
          <button
            type="button"
            onClick={() => navigate("/auth")}
            className="text-muted-foreground hover:underline"
          >
            {t("backToLogin")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmEmail;

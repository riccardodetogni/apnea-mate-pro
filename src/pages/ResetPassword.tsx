import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { t } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { Lock, Loader2, CheckCircle, KeyRound, Smartphone } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { supabase } from "@/integrations/supabase/client";
import { appDeepLink, isNative, storageGet, storageRemove } from "@/lib/platform";
import { PENDING_RESET_EMAIL_KEY, isPlausibleOtp } from "@/lib/authEmail";
import { authErrorMessage } from "@/lib/authErrors";
import { useLanguage } from "@/contexts/LanguageContext";
import { CodeEntryForm } from "@/components/auth/CodeEntryForm";

type Stage = "checking" | "code" | "password" | "success";

/**
 * Password reset, with two ways in.
 *
 * 1. Link (web): the recovery URL lands here with tokens in the hash, Supabase
 *    picks them up, a session exists, and we go straight to the new-password form.
 *
 * 2. Code (native, and as a web fallback): an emailed link cannot open back into
 *    the native shell, so the same email also carries a code. The user enters
 *    it, verifyOtp() establishes the session, and the identical new-password
 *    form follows.
 *
 * A reset requested from the app carries src=app. If its link is opened in a
 * browser anyway, the new password is set there and the success screen sends
 * the user back to the app instead of to the web login.
 */
const ResetPassword = () => {
  useLanguage();
  const [searchParams] = useSearchParams();
  const requestedFromApp = !isNative && searchParams.get("src") === "app";
  const [stage, setStage] = useState<Stage>("checking");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // A recovery link may still be settling into a session; getSession waits
      // for Supabase to finish reading it from the URL.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) {
        setStage("password");
        return;
      }
      const remembered = await storageGet(PENDING_RESET_EMAIL_KEY);
      if (cancelled) return;
      if (remembered) setEmail(remembered);
      setStage("code");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !isPlausibleOtp(code)) {
      toast({ title: t("error"), description: t("resetCodeInvalid"), variant: "destructive" });
      return;
    }

    setVerifying(true);
    const { error } = await supabase.auth.verifyOtp({
      email: trimmedEmail,
      token: code,
      type: "recovery",
    });
    setVerifying(false);

    if (error) {
      toast({ title: t("error"), description: t("resetCodeInvalid"), variant: "destructive" });
      return;
    }

    await storageRemove(PENDING_RESET_EMAIL_KEY);
    setStage("password");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!password || !confirmPassword) {
      toast({ title: t("error"), description: t("resetEnterBothPasswords"), variant: "destructive" });
      return;
    }

    if (password !== confirmPassword) {
      toast({ title: t("error"), description: t("authPasswordsMismatch"), variant: "destructive" });
      return;
    }

    if (password.length < 6) {
      toast({ title: t("error"), description: t("authPasswordTooShort"), variant: "destructive" });
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        toast({ title: t("error"), description: authErrorMessage(error), variant: "destructive" });
      } else {
        setStage("success");
        toast({
          title: t("passwordUpdated"),
          description: t("passwordUpdatedDesc"),
        });

        // Sign out to force a fresh login with the new password.
        await supabase.auth.signOut();

        // Requested from the app: stay on the success screen, which points
        // back to the app, rather than continuing into the web login.
        if (!requestedFromApp) {
          setTimeout(() => {
            navigate("/auth");
          }, 2000);
        }
      }
    } catch (error) {
      console.error(error);
      toast({ title: t("error"), description: t("authGenericError"), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (stage === "checking") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (stage === "success") {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px] animate-fade-in text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
            <CheckCircle className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-xl font-bold text-foreground mb-2">{t("passwordUpdated")}</h1>
          {requestedFromApp ? (
            <>
              <p className="text-sm text-muted mb-6">{t("passwordUpdatedBackToApp")}</p>
              <Button asChild variant="primaryGradient" size="lg" className="w-full h-12 mb-3">
                <a href={appDeepLink("/auth")}>
                  <Smartphone className="w-5 h-5" />
                  {t("openApp")}
                </a>
              </Button>
              <p className="text-xs text-muted">{t("emailConfirmedOtherDevice")}</p>
            </>
          ) : (
            <>
              <p className="text-sm text-muted mb-6">{t("passwordUpdatedDesc")}</p>
              <p className="text-sm text-muted">{t("redirecting")}</p>
            </>
          )}
        </div>
      </div>
    );
  }

  if (stage === "code") {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px] animate-fade-in">
          <div className="text-center mb-8">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
              <KeyRound className="w-8 h-8 text-primary" />
            </div>
            <h1 className="text-2xl font-bold text-foreground">{t("resetCodeTitle")}</h1>
            <p className="text-sm text-muted mt-1">{t("resetCodeSubtitle")}</p>
          </div>

          <CodeEntryForm
            idPrefix="reset"
            email={email}
            onEmailChange={setEmail}
            code={code}
            onCodeChange={setCode}
            onSubmit={handleVerifyCode}
            busy={verifying}
            submitLabel={t("resetCodeVerify")}
            submitIcon={<KeyRound className="w-5 h-5" />}
          />

          <p className="text-center text-sm mt-6">
            <button
              type="button"
              onClick={() => navigate("/auth")}
              className="text-primary font-medium hover:underline"
            >
              {t("backToLogin")}
            </button>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-[380px] animate-fade-in">
        <div className="text-center mb-8">
          <Logo variant="app" className="w-20 h-20 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-foreground">{t("resetPassword")}</h1>
          <p className="text-sm text-muted mt-1">{t("resetEnterNewPassword")}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="password">{t("newPassword")}</Label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="rounded-xl h-12"
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">{t("confirmNewPassword")}</Label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className="rounded-xl h-12"
            />
          </div>

          <Button
            type="submit"
            variant="primaryGradient"
            size="lg"
            className="w-full h-12 text-base"
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
            {loading ? t("loading") : t("updatePassword")}
          </Button>
        </form>

        <p className="text-center text-sm mt-6">
          <button
            type="button"
            onClick={() => navigate("/auth")}
            className="text-primary font-medium hover:underline"
          >
            {t("backToLogin")}
          </button>
        </p>
      </div>
    </div>
  );
};

export default ResetPassword;

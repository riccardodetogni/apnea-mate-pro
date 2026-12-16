import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { isNative, storageGet, storageSet } from "@/lib/platform";
import {
  PENDING_RESET_EMAIL_KEY,
  PENDING_SIGNUP_EMAIL_KEY,
  recoveryEmailRedirect,
  resendSignupEmail,
} from "@/lib/authEmail";
import { authErrorCode, authErrorMessage, retryAfterSeconds } from "@/lib/authErrors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { t } from "@/lib/i18n";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/hooks/use-toast";
import { useCooldown } from "@/hooks/useCooldown";
import { Mail, Loader2, ArrowLeft, CheckCircle, Info, KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { resolvePostAuthRoute } from "@/lib/ensureProfile";
import { Logo } from "@/components/brand/Logo";
import { localISODate } from "@/lib/format";

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
  }
}

type AuthMode = "login" | "register" | "forgotPassword";

const LanguageToggle = () => {
  const { language, setLanguage } = useLanguage();
  return (
    // Below the status bar in the native app (edge-to-edge Android, iOS notch).
    <div
      className="absolute right-4 z-10"
      style={{ top: "max(1rem, calc(env(safe-area-inset-top) + 0.5rem))" }}
    >
      <div
        role="group"
        aria-label="Language"
        className="flex items-center rounded-full overflow-hidden border"
        style={{
          background: "hsl(var(--muted))",
          borderColor: "hsl(var(--border))",
        }}
      >
        {(["it", "en"] as const).map((lng) => {
          const active = language === lng;
          return (
            <button
              key={lng}
              type="button"
              onClick={() => setLanguage(lng)}
              aria-pressed={active}
              className="px-3 py-1.5 text-xs font-semibold tracking-wider transition-colors"
              style={{
                background: active ? "hsl(var(--primary) / 0.12)" : "transparent",
                color: active ? "hsl(var(--primary))" : "hsl(var(--muted-foreground))",
              }}
            >
              {lng.toUpperCase()}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const Auth = () => {
  // Subscribe to the language so the whole page re-renders on the toggle, not
  // just the toggle itself.
  useLanguage();
  const [searchParams] = useSearchParams();
  const initialMode: AuthMode = searchParams.get("mode") === "register" ? "register" : "login";
  // Arrived from /email-confirmed (deep link) or "already confirmed" on the code screen.
  const confirmedViaLink = searchParams.get("confirmed") === "1";
  const cameFromConfirmation = confirmedViaLink || searchParams.get("from") === "confirm";
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [resending, setResending] = useState(false);
  const resendCooldown = useCooldown();

  const { signIn, signUp, user, completePendingSignup } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    if (user) {
      (async () => {
        // Send the user to onboarding or the app, creating their profile row
        // first if signup never produced one.
        const home = await resolvePostAuthRoute(user.id);
        // If they came from a protected page (RequireAuth) or the OAuth consent
        // screen, go back there. Onboarding still wins for a half-registered
        // account, except on the OAuth consent screen, which must round-trip.
        const rawNext = searchParams.get("next");
        const isSafeNext =
          typeof rawNext === "string" && rawNext.startsWith("/") && !rawNext.startsWith("//");
        const useNext =
          isSafeNext && (home !== "/onboarding" || rawNext.startsWith("/.lovable/"));
        navigate(useNext ? rawNext : home, { replace: true });
      })();
    }
  }, [user, navigate]);

  // Coming back from an email confirmation: prefill the address, and if this
  // app session still holds the sign-up credentials, sign in straight away.
  useEffect(() => {
    if (!cameFromConfirmation) return;
    setMode("login");
    let cancelled = false;
    (async () => {
      const remembered = await storageGet(PENDING_SIGNUP_EMAIL_KEY);
      if (!cancelled && remembered) setEmail((current) => current || remembered);
      if (confirmedViaLink) await completePendingSignup();
    })();
    return () => {
      cancelled = true;
    };
  }, [cameFromConfirmation, confirmedViaLink, completePendingSignup]);

  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const calculateAge = (dob: string): number => {
    const birth = new Date(dob);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age;
  };

  const showError = (description: string, title: string = t("error")) =>
    toast({ title, description, variant: "destructive" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !password) {
      showError(t("authFillEmailPassword"));
      return;
    }

    if (!validateEmail(trimmedEmail)) {
      showError(t("authInvalidEmail"));
      return;
    }

    if (mode === "register") {
      if (!firstName.trim() || !lastName.trim()) {
        showError(t("authEnterFullName"));
        return;
      }
      if (firstName.trim().length > 60 || lastName.trim().length > 60) {
        showError(t("authNameTooLong"));
        return;
      }
      if (!birthDate) {
        showError(t("authEnterBirthDate"));
        return;
      }
      const dob = new Date(birthDate);
      if (isNaN(dob.getTime()) || dob >= new Date()) {
        showError(t("authInvalidBirthDate"));
        return;
      }
      if (calculateAge(birthDate) < 18) {
        showError(t("authMustBeAdult"));
        return;
      }
      if (password !== confirmPassword) {
        showError(t("authPasswordsMismatch"));
        return;
      }
    }

    if (password.length < 6) {
      showError(t("authPasswordTooShort"));
      return;
    }

    setLoading(true);

    try {
      if (mode === "login") {
        const { error } = await signIn(trimmedEmail, password);
        setNeedsConfirmation(authErrorCode(error) === "email_not_confirmed");
        if (error) showError(authErrorMessage(error), t("authLoginErrorTitle"));
      } else {
        const { error, alreadyRegistered } = await signUp(trimmedEmail, password, {
          name: firstName.trim(),
          lastName: lastName.trim(),
          birthDate,
        });
        if (alreadyRegistered) {
          showError(t("authAlreadyRegisteredDesc"), t("authAlreadyRegisteredTitle"));
          setMode("login");
          setPassword("");
          setConfirmPassword("");
        } else if (error) {
          showError(authErrorMessage(error), t("authSignupErrorTitle"));
        } else {
          // GTM: notifica "Registrazione Completa" per il trigger ADV
          window.dataLayer = window.dataLayer || [];
          window.dataLayer.push({ event: "account_activated" });
          // Remember the address so the code screen can prefill it.
          await storageSet(PENDING_SIGNUP_EMAIL_KEY, trimmedEmail);
          if (isNative) {
            // The email the app gets carries only the code (see auth-email-hook),
            // so go straight to code entry.
            navigate("/confirm-email");
            return;
          }
          // Registration successful - show confirmation screen
          setConfirmationSent(true);
          resendCooldown.start();
        }
      }
    } catch (error) {
      console.error(error);
      showError(t("authGenericError"));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail) {
      showError(t("authEnterEmail"));
      return;
    }

    if (!validateEmail(trimmedEmail)) {
      showError(t("authInvalidEmail"));
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: recoveryEmailRedirect(),
      });

      if (error) {
        showError(authErrorMessage(error));
      } else {
        // Remember the address so the code form can prefill it. In the app the
        // emailed link cannot reopen the native shell, so the user comes back
        // via the code that the same email carries.
        await storageSet(PENDING_RESET_EMAIL_KEY, trimmedEmail);
        toast({
          title: t("resetLinkSent"),
          description: isNative ? t("resetLinkSentAppDesc") : t("resetLinkSentDesc"),
        });
        if (isNative) {
          // Go straight to code entry. The interstitial below offers it as a
          // secondary button, which reads as optional — so an app user taps the
          // emailed link instead, lands in Safari, and never gets back here.
          navigate("/reset-password");
          return;
        }
        setResetEmailSent(true);
      }
    } catch (error) {
      console.error(error);
      showError(t("authGenericError"));
    } finally {
      setLoading(false);
    }
  };

  const switchToLogin = () => {
    setMode("login");
    setResetEmailSent(false);
    setConfirmationSent(false);
    setNeedsConfirmation(false);
  };

  const handleResendConfirmation = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !validateEmail(trimmedEmail)) {
      showError(t("authInvalidEmail"));
      return;
    }
    setResending(true);
    try {
      const { error } = await resendSignupEmail(trimmedEmail);
      if (error) {
        const wait = retryAfterSeconds(error);
        if (wait) resendCooldown.start(wait);
        showError(authErrorMessage(error));
      } else {
        await storageSet(PENDING_SIGNUP_EMAIL_KEY, trimmedEmail);
        resendCooldown.start();
        toast({
          title: t("resendCode"),
          description: t("resendCodeSent"),
        });
        if (isNative) navigate("/confirm-email");
      }
    } catch (error) {
      console.error(error);
      showError(t("authGenericError"));
    } finally {
      setResending(false);
    }
  };

  // Email Confirmation Sent View
  if (confirmationSent) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12 relative">
        <LanguageToggle />
        <div className="w-full max-w-[380px] animate-fade-in text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Mail className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-xl font-bold text-foreground mb-2">
            {t("confirmEmailTitle")}
          </h1>
          <p className="text-sm text-muted mb-4">
            {isNative ? t("confirmEmailAppDesc") : t("confirmEmailLinkDesc")}
          </p>
          <p className="text-sm text-muted mb-6">
            {t("confirmEmailSentTo")} <strong className="text-foreground">{email}</strong>
          </p>
          <div className="bg-card border rounded-xl p-4 mb-6 text-left">
            <p className="text-sm text-card-foreground/70">
              {t("confirmEmailTipSpam")}<br/>
              {t("confirmEmailTipExpiry")}<br/>
              {t("confirmEmailTipAfter")}
            </p>
          </div>
          {/* The link only works in a browser; the code works everywhere, app included. */}
          <Button
            variant="primaryGradient"
            size="lg"
            className="w-full h-12 mb-3"
            onClick={() => navigate("/confirm-email")}
          >
            <KeyRound className="w-5 h-5" />
            {t("enterCodeInstead")}
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="w-full h-12"
            onClick={switchToLogin}
          >
            <ArrowLeft className="w-5 h-5" />
            {t("backToLogin")}
          </Button>
        </div>
      </div>
    );
  }

  // Forgot Password View
  if (mode === "forgotPassword") {
    if (resetEmailSent) {
      return (
         <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12 relative">
           <LanguageToggle />
           <div className="w-full max-w-[380px] animate-fade-in text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
              <CheckCircle className="w-8 h-8 text-primary" />
            </div>
            <h1 className="text-xl font-bold text-foreground mb-2">
              {t("resetLinkSent")}
            </h1>
            <p className="text-sm text-muted mb-6">
              {isNative ? t("resetLinkSentAppDesc") : t("resetLinkSentDesc")}
            </p>
            <p className="text-sm text-muted mb-6">
              {t("resetEmailSentTo")} <strong className="text-foreground">{email}</strong>
            </p>
            {/* In the app the emailed link cannot reopen the native shell, so the
                code in the same email is the way back in. Offered on web too, as
                a fallback when a mail client mangles the link. */}
            <Button
              variant="primaryGradient"
              size="lg"
              className="w-full h-12 mb-3"
              onClick={() => navigate("/reset-password")}
            >
              <Info className="w-5 h-5" />
              {t("enterCodeInstead")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full h-12"
              onClick={switchToLogin}
            >
              <ArrowLeft className="w-5 h-5" />
              {t("backToLogin")}
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12 relative">
        <LanguageToggle />
        <div className="w-full max-w-[380px] animate-fade-in">
          {/* Logo and title */}
          <div className="text-center mb-8">
            <Logo variant="app" className="w-20 h-20 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-foreground">
              {t("resetPassword")}
            </h1>
            <p className="text-sm text-muted mt-1">
              {t("resetPasswordSubtitle")}
            </p>
          </div>

          {/* Email form */}
          <form onSubmit={handleForgotPassword} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">{t("email")}</Label>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="mario@esempio.it"
                className="rounded-xl h-12"
                autoFocus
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
                <Mail className="w-5 h-5" />
              )}
              {loading ? t("loading") : t("sendResetLink")}
            </Button>
          </form>

          <p className="text-center text-sm mt-6">
            <button
              type="button"
              onClick={switchToLogin}
              className="text-primary font-medium hover:underline flex items-center justify-center gap-2 mx-auto"
            >
              <ArrowLeft className="w-4 h-4" />
              {t("backToLogin")}
            </button>
          </p>
        </div>
      </div>
    );
  }

  // Login/Register View
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12 relative">
      <LanguageToggle />
      <div className="w-full max-w-[380px] animate-fade-in">
        {/* Logo and title */}
        <div className="text-center mb-8">
          <Logo variant="app" className="w-20 h-20 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-foreground">
            {mode === "login" ? t("welcomeBack") : t("createAccount")}
          </h1>
          <p className="text-sm text-muted mt-1">
            {mode === "login" ? t("loginSubtitle") : t("registerSubtitle")}
          </p>
        </div>

        {mode === "login" && confirmedViaLink && (
          <div className="mb-6 rounded-xl border border-primary/30 bg-primary/5 p-3 flex gap-2">
            <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <p className="text-sm text-card-foreground">{t("authEmailConfirmedLogin")}</p>
          </div>
        )}

        {mode === "register" && (
          <div
            className="mb-6 rounded-xl p-3 flex gap-2"
            style={{
              background: "hsl(var(--primary) / 0.06)",
              border: "1px solid hsl(var(--primary) / 0.20)",
            }}
          >
            <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "hsl(var(--primary))" }}>
                {t("registerPersonalInfoTitle")}
              </p>
              <p className="text-xs leading-relaxed" style={{ color: "hsl(var(--foreground) / 0.75)" }}>
                {t("registerPersonalInfoDesc")}
              </p>
            </div>
          </div>
        )}

        {/* Email form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="firstName">{t("authFirstName")}</Label>
                  <Input
                    id="firstName"
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Mario"
                    maxLength={60}
                    autoComplete="given-name"
                    className="rounded-xl h-12"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">{t("authLastName")}</Label>
                  <Input
                    id="lastName"
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Rossi"
                    maxLength={60}
                    autoComplete="family-name"
                    className="rounded-xl h-12"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="birthDate">{t("authBirthDate")}</Label>
                <Input
                  id="birthDate"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  max={localISODate()}
                  autoComplete="bday"
                  className="rounded-xl h-12"
                />
                <p className="text-xs text-muted">{t("authMustBeAdultHint")}</p>
              </div>
            </>
          )}

          <div className="space-y-2">
            <Label htmlFor="email">{t("email")}</Label>
            <Input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mario@esempio.it"
              className="rounded-xl h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">{t("password")}</Label>
            <Input
              id="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="rounded-xl h-12"
            />
          </div>

          {mode === "register" && (
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">{t("confirmPassword")}</Label>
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
          )}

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
              <Mail className="w-5 h-5" />
            )}
            {loading ? t("loading") : (mode === "login" ? t("login") : t("register"))}
          </Button>
        </form>

        {mode === "login" && needsConfirmation && (
          <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4 text-center">
            <p className="text-sm text-card-foreground mb-3">
              {t("notReceivedConfirmation")}
            </p>
            {/* Native users cannot use the emailed link; the same email carries a code. */}
            <Button
              type="button"
              variant="primaryGradient"
              size="sm"
              className="w-full h-10 mb-2"
              onClick={async () => {
                const trimmedEmail = email.trim().toLowerCase();
                if (trimmedEmail) await storageSet(PENDING_SIGNUP_EMAIL_KEY, trimmedEmail);
                navigate("/confirm-email");
              }}
            >
              <KeyRound className="w-4 h-4" />
              {t("enterCodeInstead")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full h-10"
              onClick={handleResendConfirmation}
              disabled={resending || resendCooldown.active}
            >
              {resending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              {resending
                ? t("authSending")
                : resendCooldown.active
                  ? t("resendIn", { seconds: resendCooldown.remaining })
                  : t("resendConfirmationEmail")}
            </Button>
          </div>
        )}

        {/* Switch mode */}
        <p className="text-center text-sm text-muted mt-6">
          {mode === "login" ? t("noAccount") : t("hasAccount")}{" "}
          <button
            type="button"
            onClick={() => setMode(mode === "login" ? "register" : "login")}
            className="text-primary font-medium hover:underline"
          >
            {mode === "login" ? t("register") : t("login")}
          </button>
        </p>

        {mode === "login" && (
          <p className="text-center text-sm mt-3">
            <button
              type="button"
              onClick={() => setMode("forgotPassword")}
              className="text-muted hover:text-foreground transition-colors"
            >
              {t("forgotPassword")}
            </button>
          </p>
        )}
      </div>
    </div>
  );
};

export default Auth;

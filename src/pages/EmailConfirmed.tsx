import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CheckCircle, Loader2, Smartphone, TriangleAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { appDeepLink, isNative } from "@/lib/platform";
import { t } from "@/lib/i18n";
import { useLanguage } from "@/contexts/LanguageContext";
import { Logo } from "@/components/brand/Logo";

type Stage = "checking" | "confirmed" | "invalid";

/**
 * Where the link in an in-app sign-up email lands (see signupEmailRedirect).
 *
 * Those emails lead with the code, but the link is still there for someone
 * reading the email on another device, and older emails only had the link. It
 * opens in a browser, where Supabase has just confirmed the address and opened
 * a web session. Carrying on into onboarding here would split the user between
 * Safari and the app, so this page ends the browser session and sends them back
 * to the app instead.
 */
const EmailConfirmed = () => {
  useLanguage();
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>("checking");

  useEffect(() => {
    // Inside the app (a future universal link) there is nothing to bounce.
    if (isNative) {
      navigate("/auth?confirmed=1", { replace: true });
      return;
    }
    // An expired or already-used link comes back with error_code in the hash
    // instead of tokens. Supabase leaves an error hash in place, and checking it
    // first keeps an unrelated, older browser session from reading as success.
    const urlParams = `${window.location.search}&${window.location.hash.replace(/^#/, "")}`;
    if (/(^|[?&])error(_code|_description)?=/.test(urlParams)) {
      setStage("invalid");
      return;
    }
    let cancelled = false;
    (async () => {
      // getSession waits for Supabase to finish reading the tokens from the URL.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) {
        await supabase.auth.signOut({ scope: "local" });
        if (!cancelled) setStage("confirmed");
      } else {
        setStage("invalid");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  if (stage === "checking") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const confirmed = stage === "confirmed";

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-[380px] animate-fade-in text-center">
        <Logo variant="app" className="w-16 h-16 mx-auto mb-6" />
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
          {confirmed ? (
            <CheckCircle className="w-8 h-8 text-primary" />
          ) : (
            <TriangleAlert className="w-8 h-8 text-primary" />
          )}
        </div>
        <h1 className="text-xl font-bold text-foreground mb-2">
          {confirmed ? t("confirmCodeSuccess") : t("emailLinkInvalidTitle")}
        </h1>
        <p className="text-sm text-muted mb-6">
          {confirmed ? t("emailConfirmedBackToApp") : t("emailLinkInvalidDesc")}
        </p>
        <Button asChild variant="primaryGradient" size="lg" className="w-full h-12 mb-3">
          <a href={appDeepLink(confirmed ? "/auth?confirmed=1" : "/auth")}>
            <Smartphone className="w-5 h-5" />
            {t("openApp")}
          </a>
        </Button>
        <p className="text-xs text-muted">{t("emailConfirmedOtherDevice")}</p>
      </div>
    </div>
  );
};

export default EmailConfirmed;

import { Link, useLocation } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { useTermsAcceptance } from "@/hooks/useTermsAcceptance";
import { t } from "@/lib/i18n";

// Pages that must stay reachable without accepting: sign-in flows, onboarding
// (which asks for the terms itself) and the legal pages the gate links to.
const OPEN_PATHS = [
  "/",
  "/auth",
  "/admin-login",
  "/reset-password",
  "/confirm-email",
  "/email-confirmed",
  "/auth/confirm",
  "/onboarding",
  "/terms",
  "/privacy",
  "/unsubscribe",
];

/**
 * One-time acceptance of the current Terms of use for users who signed up
 * before they existed (or before a new TERMS_VERSION). New users accept them
 * in onboarding. Required by App Store guideline 1.2 for apps with user content.
 */
export const TermsGate = () => {
  const { user } = useAuth();
  const { profile } = useProfile();
  const { accepted, accept } = useTermsAcceptance();
  const { pathname } = useLocation();

  const onboarded = !!profile?.location;
  if (!user || !onboarded || accepted !== false) return null;
  if (OPEN_PATHS.includes(pathname) || pathname.startsWith("/.lovable/")) return null;

  const handleAccept = async () => {
    try {
      await accept.mutateAsync();
    } catch (e) {
      toast({ title: t("safetyActionFailed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-gate-title"
      className="fixed inset-0 z-[100] bg-background/95 backdrop-blur-sm flex items-end sm:items-center justify-center"
    >
      <div className="w-full max-w-[430px] bg-card rounded-t-3xl sm:rounded-3xl border border-border p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
        <div className="w-12 h-12 rounded-full bg-primary/15 flex items-center justify-center">
          <ShieldCheck className="w-6 h-6 text-primary" />
        </div>
        <h2 id="terms-gate-title" className="text-xl font-bold text-card-foreground">
          {t("termsGateTitle")}
        </h2>
        <p className="text-sm text-card-foreground/80">{t("termsGateIntro")}</p>
        <ul className="list-disc pl-5 space-y-2 text-sm text-card-foreground">
          <li>{t("termsGatePoint1")}</li>
          <li>{t("termsGatePoint2")}</li>
          <li>{t("termsGatePoint3")}</li>
        </ul>
        <Link to="/terms" className="text-sm text-primary underline inline-block">
          {t("termsGateRead")}
        </Link>
        <Button size="lg" className="w-full" onClick={handleAccept} disabled={accept.isPending}>
          {accept.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : t("termsAccept")}
        </Button>
      </div>
    </div>
  );
};

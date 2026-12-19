import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { useLanguage } from "@/contexts/LanguageContext";
import { getPrivacyPolicy, getPrivacyLastUpdated } from "@/lib/privacyPolicy";
import { SectionBlock } from "@/components/legal/LegalSection";

const PrivacyPolicy = () => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const policy = getPrivacyPolicy(language);
  const lastUpdated = getPrivacyLastUpdated(language);

  useEffect(() => {
    const prevTitle = document.title;
    const prevDescEl = document.querySelector('meta[name="description"]');
    const prevDesc = prevDescEl?.getAttribute("content") ?? null;

    document.title = `${policy.pageTitle} — Apnea Mate`;
    const desc =
      language === "en"
        ? "Apnea Mate Privacy Policy — how we process personal data under GDPR."
        : "Informativa Privacy di Apnea Mate — come trattiamo i dati personali ai sensi del GDPR.";
    if (prevDescEl) {
      prevDescEl.setAttribute("content", desc);
    }
    return () => {
      document.title = prevTitle;
      if (prevDescEl && prevDesc !== null) {
        prevDescEl.setAttribute("content", prevDesc);
      }
    };
  }, [language, policy.pageTitle]);

  return (
    // Status-bar clearance in the apps; 0 on the website.
    <div className="min-h-screen bg-background" style={{ paddingTop: "var(--app-safe-top)" }}>
      <div className="max-w-3xl mx-auto px-6 py-8">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            if (window.history.length > 1) {
              navigate(-1);
            } else {
              navigate("/community");
            }
          }}
          className="mb-4 -ml-2"
        >
          <ChevronLeft className="w-4 h-4 mr-1" />
          {t("back")}
        </Button>

        <h1 className="text-2xl font-bold text-foreground mb-2">
          {policy.pageTitle}
        </h1>
        <p className="text-sm text-muted-foreground mb-4">{policy.intro}</p>

        {policy.langDisclaimer && (
          <div className="p-3 rounded-xl bg-muted/40 border border-border mb-6">
            <p className="text-xs text-muted-foreground">
              {policy.langDisclaimer}
            </p>
          </div>
        )}

        <div className="space-y-1">
          {policy.sections.map((s) => (
            <SectionBlock key={s.number} section={s} />
          ))}
        </div>

        <p className="mt-10 pt-4 border-t border-border text-xs text-muted-foreground">
          {policy.lastUpdatedLabel}: {lastUpdated}
        </p>
      </div>
    </div>
  );
};

export default PrivacyPolicy;
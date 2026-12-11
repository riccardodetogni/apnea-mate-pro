import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { useLanguage } from "@/contexts/LanguageContext";
import { getTermsOfUse, getTermsLastUpdated } from "@/lib/termsOfUse";
import { SectionBlock } from "@/components/legal/LegalSection";

/** Public page: terms of use and community guidelines (zero tolerance, App Store 1.2). */
const Terms = () => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const terms = getTermsOfUse(language);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = `${terms.pageTitle} — Apnea Mate`;
    return () => {
      document.title = prevTitle;
    };
  }, [terms.pageTitle]);

  return (
    <div className="min-h-screen bg-background safe-area-top">
      <div className="max-w-3xl mx-auto px-6 py-8">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
          className="mb-4 -ml-2"
        >
          <ChevronLeft className="w-4 h-4 mr-1" />
          {t("back")}
        </Button>

        <h1 className="text-2xl font-bold text-foreground mb-2">{terms.pageTitle}</h1>
        <p className="text-sm text-muted-foreground mb-4">{terms.intro}</p>

        {terms.langDisclaimer && (
          <div className="p-3 rounded-xl bg-muted/40 border border-border mb-6">
            <p className="text-xs text-muted-foreground">{terms.langDisclaimer}</p>
          </div>
        )}

        <div className="space-y-1">
          {terms.sections.map((s) => (
            <SectionBlock key={s.number} section={s} />
          ))}
        </div>

        <p className="mt-10 pt-4 border-t border-border text-xs text-muted-foreground">
          {terms.lastUpdatedLabel}: {getTermsLastUpdated(language)}
        </p>
      </div>
    </div>
  );
};

export default Terms;

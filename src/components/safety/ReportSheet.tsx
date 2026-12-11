import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { t, type TranslationKey } from "@/lib/i18n";
import {
  REPORT_REASONS,
  useSubmitReport,
  type ReportReason,
  type ReportTargetType,
} from "@/hooks/useReports";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: ReportTargetType;
  targetId: string;
}

const titleKey = (type: ReportTargetType): TranslationKey =>
  type === "user" ? "safetyReportTitleUser" : type === "message" ? "safetyReportTitleMessage" : "safetyReportTitleContent";

/** Bottom sheet to report a user or a piece of content (App Store guideline 1.2). */
export const ReportSheet = ({ open, onOpenChange, targetType, targetId }: Props) => {
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const submit = useSubmitReport();

  useEffect(() => {
    if (open) {
      setReason("");
      setDetails("");
    }
  }, [open, targetId]);

  const handleSend = async () => {
    if (!reason) return;
    try {
      const result = await submit.mutateAsync({ targetType, targetId, reason, details });
      if (result === "own") {
        toast({ title: t("safetyCannotReportOwn"), variant: "destructive" });
        return;
      }
      toast({ title: result === "already" ? t("safetyReportAlready") : t("safetyReportSent") });
      onOpenChange(false);
    } catch (e) {
      toast({ title: t("safetyReportFailed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <SheetHeader className="text-left">
          <SheetTitle>{t(titleKey(targetType))}</SheetTitle>
          <SheetDescription>{t("safetyReportIntro")}</SheetDescription>
        </SheetHeader>

        <div className="space-y-4 mt-4">
          <div className="space-y-2">
            <Label>{t("safetyReasonLabel")}</Label>
            <RadioGroup value={reason} onValueChange={(v) => setReason(v as ReportReason)} className="gap-1">
              {REPORT_REASONS.map((r) => (
                <label
                  key={r}
                  htmlFor={`report-reason-${r}`}
                  className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5 cursor-pointer"
                >
                  <RadioGroupItem id={`report-reason-${r}`} value={r} />
                  <span className="text-sm text-foreground">{t(`safetyReason_${r}` as TranslationKey)}</span>
                </label>
              ))}
            </RadioGroup>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="report-details">{t("safetyDetailsLabel")}</Label>
            <Textarea
              id="report-details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder={t("safetyDetailsPlaceholder")}
              className="text-base"
            />
          </div>

          <Button onClick={handleSend} disabled={!reason || submit.isPending} className="w-full">
            {submit.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : t("safetySendReport")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
};

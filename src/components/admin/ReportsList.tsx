import { useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Flag, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { fullName } from "@/lib/format";
import { t, type TranslationKey } from "@/lib/i18n";
import { useAllReports, useUpdateReport, type ReportStatus } from "@/hooks/useReports";

const statusVariant = (s: ReportStatus) =>
  s === "open" ? "destructive" : s === "actioned" ? "default" : "secondary";

/** Admin queue of user reports (App Store guideline 1.2: act on reports within 24 hours). */
export const ReportsList = () => {
  const { data: reports = [], isLoading } = useAllReports(true);
  const update = useUpdateReport();
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="text-center py-12 text-muted">
        <Flag className="w-12 h-12 mx-auto mb-3 opacity-50" />
        <p>{t("reportsEmpty")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{t("reportHowToAct")}</p>
      {reports.map((r) => {
        const draft = notesDraft[r.id] ?? r.admin_notes ?? "";
        return (
          <div key={r.id} className="bg-card rounded-xl border border-white/8 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className="text-[10px]">
                  {t(`reportType_${r.target_type}` as TranslationKey)}
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  {t(`safetyReason_${r.reason}` as TranslationKey)}
                </Badge>
              </div>
              <Badge variant={statusVariant(r.status)} className="text-[10px] shrink-0">
                {t(`reportStatus_${r.status}` as TranslationKey)}
              </Badge>
            </div>

            {r.snapshot && (
              <p className="text-sm text-card-foreground whitespace-pre-wrap break-words border-l-2 border-destructive/60 pl-3">
                {r.snapshot}
              </p>
            )}
            {r.details && (
              <p className="text-xs text-white/70 whitespace-pre-wrap break-words">
                <span className="font-medium">{t("reportDetails")}: </span>
                {r.details}
              </p>
            )}

            <div className="text-xs text-white/60 space-y-0.5">
              <p>
                {t("reportAuthor")}:{" "}
                {r.reported_user_id ? (
                  <Link to={`/users/${r.reported_user_id}`} className="underline">
                    {fullName(r.reported, "—")}
                  </Link>
                ) : (
                  "—"
                )}
              </p>
              <p>
                {t("reportReportedBy")}:{" "}
                <Link to={`/users/${r.reporter_id}`} className="underline">
                  {fullName(r.reporter, "—")}
                </Link>{" "}
                · {new Date(r.created_at).toLocaleString()}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Select
                value={r.status}
                onValueChange={async (v) => {
                  try {
                    await update.mutateAsync({ id: r.id, status: v as ReportStatus });
                  } catch (e) {
                    toast({ title: t("error"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
                  }
                }}
              >
                <SelectTrigger className="h-8 text-xs flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">{t("reportStatus_open")}</SelectItem>
                  <SelectItem value="actioned">{t("reportStatus_actioned")}</SelectItem>
                  <SelectItem value="dismissed">{t("reportStatus_dismissed")}</SelectItem>
                </SelectContent>
              </Select>
              {r.route && (
                <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1">
                  <Link to={r.route}>
                    <ExternalLink className="w-3.5 h-3.5" /> {t("reportOpenTarget")}
                  </Link>
                </Button>
              )}
            </div>

            <div className="space-y-1.5">
              <Textarea
                value={draft}
                onChange={(e) => setNotesDraft((s) => ({ ...s, [r.id]: e.target.value }))}
                placeholder={t("adminNotesPlaceholder")}
                rows={2}
                className="text-xs"
              />
              {draft !== (r.admin_notes ?? "") && (
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  onClick={async () => {
                    try {
                      await update.mutateAsync({ id: r.id, admin_notes: draft });
                      toast({ title: t("saveNotes") });
                    } catch (e) {
                      toast({ title: t("error"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
                    }
                  }}
                >
                  {t("saveNotes")}
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

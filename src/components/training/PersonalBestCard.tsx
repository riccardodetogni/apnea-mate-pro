import { useState } from "react";
import { t, getLocale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { parseStaticTime } from "@/hooks/usePersonalBests";
import { isPbStale } from "@/lib/trainingStats";
import { formatTime } from "@/types/training";
import { Gauge, Pencil, RefreshCw } from "lucide-react";

interface PersonalBestCardProps {
  personalBest: number | null;
  personalBestAt: string | null;
  /** The public STA record from the profile, offered as a starting point. */
  profileStatic: number | null;
  onMeasure: () => void;
  onSave: (seconds: number) => Promise<void>;
}

/** The dry PB that drives the tables: show it, re-test it, or type it in. */
export const PersonalBestCard = ({ personalBest, personalBestAt, profileStatic, onMeasure, onSave }: PersonalBestCardProps) => {
  const [editOpen, setEditOpen] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const parsed = parseStaticTime(value);
  const valid = parsed !== null && parsed > 0;
  const stale = isPbStale(personalBestAt);

  const openEdit = () => {
    setValue(personalBest ? formatTime(personalBest) : "");
    setEditOpen(true);
  };

  const save = async (seconds: number) => {
    setSaving(true);
    try {
      await onSave(seconds);
      setEditOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="card-session !rounded-2xl !p-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[hsl(38,92%,50%)]/20 flex items-center justify-center shrink-0">
            <Gauge className="w-5 h-5 text-[hsl(38,92%,55%)]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs uppercase tracking-wider text-[hsl(var(--card-muted))]">{t("dryPb")}</div>
            {personalBest ? (
              <>
                <div className="text-2xl font-bold font-mono text-card-foreground leading-tight">
                  {formatTime(personalBest)}
                </div>
                {personalBestAt && (
                  <div className="text-xs text-[hsl(var(--card-muted))]">
                    {t("pbMeasuredOn", {
                      date: new Date(personalBestAt).toLocaleDateString(getLocale(), { day: "numeric", month: "short" }),
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="text-sm text-[hsl(var(--card-soft))] mt-0.5 leading-snug">{t("noPbYet")}</div>
            )}
          </div>
          {personalBest !== null && (
            <button
              onClick={openEdit}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[hsl(var(--card-muted))] hover:bg-white/10"
              aria-label={t("pbEditManually")}
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
        </div>

        {stale && (
          <div className="mt-3 rounded-lg bg-[hsl(38,92%,50%)]/15 px-3 py-2 text-xs text-[hsl(38,92%,70%)] flex gap-2 items-center">
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            {t("pbStaleHint")}
          </div>
        )}

        <div className="mt-3 flex gap-2">
          <Button variant="primaryGradient" size="sm" className="rounded-full flex-1" onClick={onMeasure}>
            {personalBest ? t("pbRetest") : t("measurePb")}
          </Button>
          {personalBest === null && (
            <Button variant="outline" size="sm" className="rounded-full flex-1" onClick={openEdit}>
              {t("pbEnterManually")}
            </Button>
          )}
        </div>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("dryPb")}</DialogTitle>
            <DialogDescription>{t("pbManualHint")}</DialogDescription>
          </DialogHeader>
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="3:30"
            inputMode="numeric"
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && valid && save(parsed!)}
          />
          {profileStatic !== null && profileStatic !== personalBest && (
            <button
              className="text-left text-xs text-primary font-medium"
              onClick={() => setValue(formatTime(profileStatic))}
            >
              {t("pbUseProfileStatic", { time: formatTime(profileStatic) })}
            </button>
          )}
          <Button onClick={() => valid && save(parsed!)} disabled={!valid || saving}>
            {t("save")}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
};

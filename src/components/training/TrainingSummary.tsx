import { useEffect, useRef, useState } from "react";
import { t, TranslationKey } from "@/lib/i18n";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { saveTrainingSession, updateTrainingSessionFeedback } from "@/hooks/useTrainingData";
import { EFFORT_LEVELS, SessionResult, formatTime, summariseHolds, isTableSession } from "@/types/training";
import { CheckCircle, CircleStop, Trophy, Wind, CloudOff, Check } from "lucide-react";

interface TrainingSummaryProps {
  result: SessionResult;
  /** Current dry PB, to tell whether a PB test beat it. */
  personalBest: number | null;
  setPersonalBest: (seconds: number) => Promise<void>;
  onClose: () => void;
}

type SaveState = "saving" | "saved" | "error";

const EFFORT_KEYS: Record<number, TranslationKey> = {
  1: "effort1",
  2: "effort2",
  3: "effort3",
  4: "effort4",
  5: "effort5",
};

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl bg-card border border-[hsl(var(--card-border))] p-3">
    <div className="text-[11px] uppercase tracking-wider text-[hsl(var(--card-muted))]">{label}</div>
    <div className="text-lg font-bold font-mono text-card-foreground mt-0.5">{value}</div>
  </div>
);

/**
 * End-of-run screen. The run is saved as soon as this mounts, so leaving
 * without tapping anything still keeps it in the history; effort and notes are
 * an optional update on top.
 */
export const TrainingSummary = ({ result, personalBest, setPersonalBest, onClose }: TrainingSummaryProps) => {
  const { user } = useAuth();
  const [saveState, setSaveState] = useState<SaveState>("saving");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [effort, setEffort] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pbState, setPbState] = useState<"none" | "new" | "set">("none");
  const savedOnce = useRef(false);
  // The PB as it was when the run ended; the prop updates once a new PB is saved.
  const [pbBefore] = useState(personalBest);

  // A free static counts like a PB test: one open hold that can set a new PB.
  const isPbTest = result.mode === "pb_test" || result.mode === "static";
  const stats = summariseHolds(result.rounds);
  const held = result.maxHoldSeconds ?? 0;
  const beatsPb = isPbTest && held > 0 && (pbBefore === null || held > pbBefore);

  const save = async () => {
    if (!user) return;
    setSaveState("saving");
    try {
      const id = await saveTrainingSession(user.id, result);
      setSessionId(id);
      setSaveState("saved");
    } catch (e) {
      console.error("[training] save failed", e);
      setSaveState("error");
    }
  };

  useEffect(() => {
    if (savedOnce.current) return;
    savedOnce.current = true;
    void save();
    // A better PB test result becomes the reference PB straight away.
    if (beatsPb) {
      setPersonalBest(held)
        .then(() => setPbState("new"))
        .catch((e) => console.error("[training] PB update failed", e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = async () => {
    if (sessionId && (effort !== null || notes.trim())) {
      setSubmitting(true);
      try {
        await updateTrainingSessionFeedback(sessionId, effort, notes.trim() || null);
      } catch (e) {
        console.error("[training] feedback failed", e);
      }
      setSubmitting(false);
    }
    onClose();
  };

  const useAsReference = async () => {
    await setPersonalBest(held);
    setPbState("set");
  };

  const totalHolds = result.planned.filter((s) => s.phase === "hold").length;
  const isTable = isTableSession(result.mode);

  return (
    <div className="flex flex-col gap-5 pb-6">
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <div
          className={`w-16 h-16 rounded-full flex items-center justify-center ${
            pbState === "new" ? "bg-[hsl(38,92%,50%)]/20" : result.completed ? "bg-[hsl(142,71%,45%)]/20" : "bg-muted/40"
          }`}
        >
          {pbState === "new" ? (
            <Trophy className="w-8 h-8 text-[hsl(38,92%,50%)]" />
          ) : result.completed ? (
            <CheckCircle className="w-8 h-8 text-[hsl(142,71%,45%)]" />
          ) : (
            <CircleStop className="w-8 h-8 text-muted-foreground" />
          )}
        </div>
        <h2 className="text-2xl font-bold text-foreground">
          {pbState === "new"
            ? t("pbNew")
            : isPbTest
              ? t(result.mode === "static" ? "trainingComplete" : "pbTestDone")
              : result.completed
                ? t("trainingComplete")
                : t("trainingStopped")}
        </h2>
        {isPbTest && <div className="text-5xl font-bold font-mono text-foreground">{formatTime(held)}</div>}
        <SaveBadge state={saveState} onRetry={save} />
      </div>

      {isPbTest && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 flex gap-2.5">
          <Wind className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <p className="text-xs text-foreground/80 leading-relaxed">{t("recoveryTip")}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        {isTable && (
          <Stat label={t("statHolds")} value={`${stats.holdsCompleted}/${totalHolds}`} />
        )}
        {!isPbTest && stats.maxHoldSeconds !== null && (
          <Stat label={t("statLongest")} value={formatTime(stats.maxHoldSeconds)} />
        )}
        {result.firstContractionSeconds !== null && (
          <Stat
            label={t(isPbTest ? "statFirstContraction" : "statFirstContractionAvg")}
            value={formatTime(result.firstContractionSeconds)}
          />
        )}
        {(isTable || isPbTest) && <Stat label={t("statContractions")} value={String(stats.totalContractions)} />}
      </div>

      {isPbTest && !beatsPb && held > 0 && pbBefore !== null && (
        <div className="rounded-xl bg-card border border-[hsl(var(--card-border))] p-3 flex items-center justify-between gap-3">
          <div className="text-sm text-[hsl(var(--card-soft))]">
            {t("pbCurrent", { time: formatTime(pbBefore) })}
          </div>
          {pbState === "set" ? (
            <span className="text-xs text-[hsl(142,71%,45%)] flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> {t("pbSetDone")}
            </span>
          ) : (
            <Button size="sm" variant="outline" className="rounded-full" onClick={useAsReference}>
              {t("pbUseAsReference")}
            </Button>
          )}
        </div>
      )}

      <div>
        <div className="text-sm font-semibold text-foreground mb-2">{t("effortTitle")}</div>
        <div className="grid grid-cols-5 gap-1.5">
          {EFFORT_LEVELS.map((level) => (
            <button
              key={level}
              onClick={() => setEffort(effort === level ? null : level)}
              className={`rounded-xl border px-1 py-2 text-[11px] leading-tight transition-colors flex flex-col items-center justify-start ${
                effort === level
                  ? "border-primary bg-primary/15 text-primary font-semibold"
                  : "border-border bg-secondary/50 text-foreground/80"
              }`}
            >
              <div className="text-base font-bold">{level}</div>
              {t(EFFORT_KEYS[level])}
            </button>
          ))}
        </div>
        {isTable && effort !== null && effort <= 2 && result.completed && (
          <p className="text-xs text-muted-foreground mt-2">{t("suggestHarder")}</p>
        )}
        {isTable && effort === 5 && <p className="text-xs text-muted-foreground mt-2">{t("suggestEasier")}</p>}
      </div>

      <Textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value.slice(0, 2000))}
        placeholder={t("trainingNotesPlaceholder")}
        className="text-base min-h-[80px]"
      />

      <Button variant="primaryGradient" size="lg" className="rounded-full" onClick={finish} disabled={submitting}>
        {t("done")}
      </Button>
    </div>
  );
};

const SaveBadge = ({ state, onRetry }: { state: SaveState; onRetry: () => void }) => {
  if (state === "saving") return <div className="text-xs text-muted-foreground">{t("summarySaving")}</div>;
  if (state === "saved")
    return (
      <div className="text-xs text-[hsl(142,71%,40%)] flex items-center gap-1">
        <Check className="w-3.5 h-3.5" /> {t("summarySaved")}
      </div>
    );
  return (
    <div className="text-xs text-destructive flex items-center gap-2">
      <CloudOff className="w-3.5 h-3.5" /> {t("summarySaveError")}
      <button className="underline font-medium" onClick={onRetry}>
        {t("retry")}
      </button>
    </div>
  );
};

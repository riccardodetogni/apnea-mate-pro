import { TrainingStep, formatTime } from "@/types/training";
import { t } from "@/lib/i18n";
import { Play } from "lucide-react";

interface TrainingStepTableProps {
  steps: TrainingStep[];
  currentStepIndex: number;
  isRunning: boolean;
  /** Contraction marks per step index (seconds into the hold). */
  contractions?: Record<number, number[]>;
  actualSeconds?: (stepIndex: number) => number;
  endedEarly?: (stepIndex: number) => boolean;
}

/** CO2/O2 progress: one row per round (breathe + hold), with what really happened in finished holds. */
export const TrainingStepTable = ({
  steps,
  currentStepIndex,
  isRunning,
  contractions = {},
  actualSeconds,
  endedEarly,
}: TrainingStepTableProps) => {
  const rounds: { round: number; breathe: number; hold: number; holdIndex: number }[] = [];
  for (let i = 0; i < steps.length; i += 2) {
    const breatheStep = steps[i];
    const holdStep = steps[i + 1];
    if (breatheStep && holdStep) {
      rounds.push({
        round: breatheStep.round,
        breathe: breatheStep.durationSeconds,
        hold: holdStep.durationSeconds,
        holdIndex: i + 1,
      });
    }
  }

  const currentRound = steps[currentStepIndex]?.round ?? -1;

  return (
    <div className="w-full rounded-xl overflow-hidden bg-card border border-[hsl(var(--card-border))]">
      <div className="grid grid-cols-[40px_1fr_1fr] text-xs text-[hsl(var(--card-muted))] uppercase tracking-wider">
        <div className="p-2 text-center">#</div>
        <div className="p-2 text-center">{t("breathe")}</div>
        <div className="p-2 text-center">{t("hold")}</div>
      </div>
      {rounds.map((row, idx) => {
        const isActive = isRunning && row.round === currentRound;
        const isDone = row.holdIndex < currentStepIndex;
        const early = isDone && endedEarly?.(row.holdIndex);
        const actual = isDone && actualSeconds ? actualSeconds(row.holdIndex) : row.hold;
        const marks = contractions[row.holdIndex] ?? [];
        return (
          <div
            key={idx}
            className={`grid grid-cols-[40px_1fr_1fr] text-sm transition-colors ${
              isActive ? "bg-primary/20 text-card-foreground" : isDone ? "text-[hsl(var(--card-muted))]" : "text-[hsl(var(--card-soft))]"
            }`}
          >
            <div className="p-2 text-center flex items-center justify-center">
              {isActive ? (
                <Play className="w-3 h-3 text-primary fill-primary" />
              ) : (
                <span className="text-[hsl(var(--card-muted))]">{row.round}</span>
              )}
            </div>
            <div className="p-2 text-center font-mono self-center">{formatTime(row.breathe)}</div>
            <div className="p-2 text-center">
              <div className={`font-mono ${early ? "text-[hsl(38,92%,55%)]" : ""}`}>
                {early ? `${formatTime(actual)} / ${formatTime(row.hold)}` : formatTime(row.hold)}
              </div>
              {marks.length > 0 && (isDone || isActive) && (
                <div className="text-[10px] text-[hsl(var(--card-muted))] leading-tight">
                  {t("contractionsShort", { first: formatTime(marks[0]), count: marks.length })}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

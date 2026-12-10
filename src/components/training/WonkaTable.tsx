import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { haptic, keepAwake, allowSleep, onResume } from "@/lib/platform";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useTrainingAudio } from "@/hooks/useTrainingAudio";
import { HoldResult, SessionResult, TrainingStep, formatTime, summariseHolds } from "@/types/training";
import { CircularProgress } from "./CircularProgress";
import { TimerToolbar } from "./TrainingTimer";
import { ArrowLeft, Activity, Wind, Square, AlertTriangle, Play } from "lucide-react";

interface WonkaConfig {
  rounds: number;
  /** How long the hold continues after the first contraction. */
  afterContractionSeconds: number;
  /** The "one breath" between holds. */
  restSeconds: number;
  breatheUpSeconds: number;
}

const DEFAULT_CONFIG: WonkaConfig = { rounds: 6, afterContractionSeconds: 30, restSeconds: 6, breatheUpSeconds: 120 };

const PREP_SECONDS = 5;
/** Without a contraction by then, the hold ends anyway: no one should chase a contraction past this. */
const OPEN_HOLD_CAP_SECONDS = 180;
const COUNTDOWN_MARKS = [10, 5, 3, 2, 1];

type PhaseKind = "prep" | "breatheup" | "open" | "timed" | "rest";

interface Phase {
  kind: PhaseKind;
  round: number;
  startedAt: number;
  /** null for the open part of the hold (until the first contraction). */
  duration: number | null;
}

interface WonkaTableProps {
  tableToday: boolean;
  onBack: () => void;
  onDone: (result: SessionResult | null) => void;
}

/** The plan as steps, so history and "holds completed" work like the other tables. */
const plannedSteps = (c: WonkaConfig): TrainingStep[] => {
  const steps: TrainingStep[] = [{ phase: "breathe", durationSeconds: c.breatheUpSeconds, round: 1 }];
  for (let r = 1; r <= c.rounds; r++) {
    steps.push({ phase: "hold", durationSeconds: c.afterContractionSeconds, round: r, labelKey: "wonkaAfterContraction" });
    if (r < c.rounds) steps.push({ phase: "breathe", durationSeconds: c.restSeconds, round: r + 1, labelKey: "oneBreath" });
  }
  return steps;
};

/**
 * Wonka table: each hold is open until the first diaphragm contraction, then
 * continues for a fixed time; one breath between holds. It trains comfort
 * with contractions rather than a target time, so it can't run on the
 * fixed-schedule timer.
 */
export const WonkaTable = ({ tableToday, onBack, onDone }: WonkaTableProps) => {
  const [config, setConfig] = useState<WonkaConfig>(DEFAULT_CONFIG);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [now, setNow] = useState(Date.now());
  const audio = useTrainingAudio();

  const phaseRef = useRef<Phase | null>(null);
  const holdStartRef = useRef(0);
  const contractionsRef = useRef<number[]>([]);
  const roundsRef = useRef<HoldResult[]>([]);
  const lastCueRef = useRef<number | null>(null);
  const startedAtRef = useRef("");
  const doneRef = useRef(false);

  const enter = useCallback(
    (next: Phase) => {
      phaseRef.current = next;
      lastCueRef.current = null;
      setPhase(next);
      const label =
        next.kind === "breatheup" ? t("breathe")
        : next.kind === "open" ? t("hold")
        : next.kind === "timed" ? t("wonkaAfterContraction")
        : next.kind === "rest" ? t("oneBreath")
        : t("getReady");
      audio.speak(label);
      if (next.kind !== "prep") void haptic("phase");
    },
    [audio],
  );

  const finish = useCallback(
    (completed: boolean) => {
      if (doneRef.current) return;
      doneRef.current = true;
      setRunning(false);
      phaseRef.current = null;
      void allowSleep();
      setTimeout(() => audio.setSessionActive(false), 1500);
      const rounds = roundsRef.current;
      if (!completed && rounds.length === 0) {
        onDone(null);
        return;
      }
      const stats = summariseHolds(rounds);
      onDone({
        mode: "wonka",
        startedAt: startedAtRef.current,
        endedAt: new Date().toISOString(),
        completed,
        planned: plannedSteps(config),
        rounds,
        maxHoldSeconds: stats.maxHoldSeconds,
        firstContractionSeconds: stats.avgFirstContraction,
        personalBestSeconds: null,
        difficulty: null,
      });
    },
    [audio, config, onDone],
  );

  /** Close the current hold and move to the rest (or finish after the last round). */
  const endHold = useCallback(
    (at: number, endedEarly: boolean) => {
      const p = phaseRef.current;
      if (!p || (p.kind !== "open" && p.kind !== "timed")) return;
      roundsRef.current = [
        ...roundsRef.current,
        {
          round: p.round,
          plannedSeconds: null,
          actualSeconds: Math.round((at - holdStartRef.current) / 1000),
          contractions: contractionsRef.current,
          endedEarly,
        },
      ];
      contractionsRef.current = [];
      if (p.round >= config.rounds) {
        audio.speak(t("breathe"));
        void haptic("success");
        finish(true);
      } else {
        enter({ kind: "rest", round: p.round + 1, startedAt: at, duration: config.restSeconds });
      }
    },
    [audio, config.restSeconds, config.rounds, enter, finish],
  );

  const tick = useCallback(() => {
    const ts = Date.now();
    setNow(ts);
    // Loop so a resume after suspension catches up through several timed phases.
    for (let guard = 0; guard < 50; guard++) {
      const p = phaseRef.current;
      if (!p) return;
      const elapsed = (ts - p.startedAt) / 1000;
      if (p.duration === null) {
        if (elapsed >= OPEN_HOLD_CAP_SECONDS) endHold(p.startedAt + OPEN_HOLD_CAP_SECONDS * 1000, true);
        return;
      }
      const remaining = Math.ceil(p.duration - elapsed);
      if (remaining > 0) {
        const mark = COUNTDOWN_MARKS.find((m) => m === remaining && m < p.duration!);
        if (mark !== undefined && lastCueRef.current !== mark && ts - (p.startedAt + (p.duration - mark) * 1000) < 1500) {
          lastCueRef.current = mark;
          audio.speakCountdown(mark);
          if (mark <= 3) void haptic("tick");
        }
        return;
      }
      const endAt = p.startedAt + p.duration * 1000;
      if (p.kind === "prep") enter({ kind: "breatheup", round: 1, startedAt: endAt, duration: config.breatheUpSeconds });
      else if (p.kind === "breatheup" || p.kind === "rest") {
        holdStartRef.current = endAt;
        enter({ kind: "open", round: p.round, startedAt: endAt, duration: null });
      } else if (p.kind === "timed") endHold(endAt, false);
    }
  }, [audio, config.breatheUpSeconds, endHold, enter]);

  // The interval calls the latest tick through a ref, so re-renders (every
  // tick sets `now`) never tear down and rebuild the interval.
  const tickRef = useRef(tick);
  tickRef.current = tick;
  useEffect(() => {
    if (!running) return;
    tickRef.current();
    const id = setInterval(() => tickRef.current(), 200);
    const off = onResume(() => {
      void keepAwake();
      tickRef.current();
    });
    return () => {
      clearInterval(id);
      off();
    };
  }, [running]);

  useEffect(
    () => () => {
      audio.cleanup();
      void allowSleep();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const begin = () => {
    startedAtRef.current = new Date().toISOString();
    roundsRef.current = [];
    contractionsRef.current = [];
    doneRef.current = false;
    audio.setSessionActive(true);
    void keepAwake();
    window.scrollTo(0, 0);
    setRunning(true);
    enter({ kind: "prep", round: 1, startedAt: Date.now(), duration: PREP_SECONDS });
  };

  const markContraction = () => {
    const p = phaseRef.current;
    if (!p || (p.kind !== "open" && p.kind !== "timed")) return;
    const ts = Date.now();
    contractionsRef.current = [...contractionsRef.current, Math.round((ts - holdStartRef.current) / 1000)];
    void haptic("tick");
    if (p.kind === "open") {
      enter({ kind: "timed", round: p.round, startedAt: ts, duration: config.afterContractionSeconds });
    } else {
      setNow(ts); // re-render the counter
    }
  };

  if (!running || !phase) {
    const sliders: { field: keyof WonkaConfig; label: Parameters<typeof t>[0]; min: number; max: number; step: number; time?: boolean }[] = [
      { field: "rounds", label: "rounds", min: 3, max: 10, step: 1 },
      { field: "afterContractionSeconds", label: "wonkaAfterContractionTime", min: 10, max: 90, step: 5, time: true },
      { field: "restSeconds", label: "oneBreathSeconds", min: 3, max: 30, step: 1 },
      { field: "breatheUpSeconds", label: "firstBreathTime", min: 30, max: 300, step: 15, time: true },
    ];
    return (
      <div className="flex flex-col gap-5">
        <button onClick={onBack} className="flex items-center gap-2 text-[hsl(var(--muted))] text-sm">
          <ArrowLeft className="w-4 h-4" /> {t("back")}
        </button>
        <div>
          <h2 className="text-xl font-bold text-foreground">{t("wonkaTable")}</h2>
          <p className="text-sm text-muted-foreground mt-1">{t("wonkaTableHint")}</p>
        </div>

        {tableToday && (
          <div className="rounded-xl border border-[hsl(38,92%,50%)]/40 bg-[hsl(38,92%,50%)]/10 p-3 flex gap-2">
            <AlertTriangle className="w-4 h-4 text-[hsl(38,92%,45%)] shrink-0 mt-0.5" />
            <p className="text-xs text-foreground/80">{t("warnTableToday")}</p>
          </div>
        )}

        <div className="space-y-5">
          {sliders.map((s) => (
            <div key={s.field}>
              <label className="text-sm text-muted-foreground mb-2 block">
                {t(s.label)}: {s.time ? formatTime(config[s.field]) : s.field === "restSeconds" ? `${config[s.field]}s` : config[s.field]}
              </label>
              <Slider
                value={[config[s.field]]}
                onValueChange={([v]) => setConfig((c) => ({ ...c, [s.field]: v }))}
                min={s.min}
                max={s.max}
                step={s.step}
              />
            </div>
          ))}
        </div>

        <Button variant="primaryGradient" size="lg" className="rounded-full" onClick={begin}>
          <Play className="w-4 h-4" />
          {t("startTraining")}
        </Button>

        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 flex gap-2">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-xs text-muted leading-relaxed">{t("trainingSafetyNotice")}</p>
        </div>
      </div>
    );
  }

  const elapsed = Math.max(0, (now - phase.startedAt) / 1000);
  const inHold = phase.kind === "open" || phase.kind === "timed";
  const holdElapsed = inHold ? Math.floor((now - holdStartRef.current) / 1000) : 0;
  const remaining = phase.duration !== null ? Math.max(0, Math.ceil(phase.duration - elapsed)) : 0;
  const progress = phase.duration ? Math.min(1, elapsed / phase.duration) : 0;
  const label =
    phase.kind === "prep" ? t("getReady")
    : phase.kind === "breatheup" ? t("breathe")
    : phase.kind === "open" ? t("hold")
    : phase.kind === "timed" ? t("wonkaAfterContraction")
    : t("oneBreath");
  const ringPhase = inHold ? "hold" : "breathe";

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="w-full flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          {phase.kind === "prep" || phase.kind === "breatheup" ? t("breatheUpTitle") : `${t("round")} ${phase.round}/${config.rounds}`}
        </div>
        <TimerToolbar audio={audio} />
      </div>

      <div className={`text-2xl font-bold uppercase tracking-wider text-center ${inHold ? "text-[hsl(38,92%,50%)]" : "text-primary"}`}>
        {label}
      </div>

      <CircularProgress progress={progress} phase={ringPhase} size={240} strokeWidth={8}>
        <span className="text-5xl font-bold font-mono text-foreground">
          {phase.kind === "open" ? formatTime(holdElapsed) : phase.kind === "prep" ? remaining : formatTime(remaining)}
        </span>
        {phase.kind === "timed" && (
          <span className="text-xs text-muted-foreground mt-1">{t("holdTotal", { time: formatTime(holdElapsed) })}</span>
        )}
      </CircularProgress>

      {phase.kind === "open" && <p className="text-sm text-muted-foreground text-center -mt-2">{t("wonkaWaitContraction")}</p>}

      {inHold && (
        <button
          onClick={markContraction}
          className="w-full rounded-2xl border-2 border-[hsl(38,92%,50%)]/50 bg-[hsl(38,92%,50%)]/10 py-5 flex items-center justify-center gap-2 text-[hsl(38,92%,40%)] font-semibold text-base active:scale-[0.98] transition-transform"
        >
          <Activity className="w-5 h-5" />
          {t("contractionTap")}
          {contractionsRef.current.length > 0 && (
            <span className="ml-1 rounded-full bg-[hsl(38,92%,50%)] text-white text-xs px-2 py-0.5">
              {contractionsRef.current.length}
            </span>
          )}
        </button>
      )}

      <div className="flex items-center gap-4">
        {inHold && (
          <Button variant="outline" size="lg" className="rounded-full px-5" onClick={() => endHold(Date.now(), true)}>
            <Wind className="w-5 h-5" />
            {t("breatheNow")}
          </Button>
        )}
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="icon" className="rounded-full text-destructive" aria-label={t("stopTraining")}>
              <Square className="w-5 h-5" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("stopTraining")}</AlertDialogTitle>
              <AlertDialogDescription>{t("stopTrainingConfirm")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={() => finish(false)}>{t("confirm")}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {roundsRef.current.length > 0 && (
        <div className="w-full rounded-xl bg-card border border-[hsl(var(--card-border))] divide-y divide-[hsl(var(--card-border))]">
          {roundsRef.current.map((r) => (
            <div key={r.round} className="flex items-center justify-between px-3 py-2 text-sm text-[hsl(var(--card-soft))]">
              <span className="text-[hsl(var(--card-muted))] w-6">{r.round}</span>
              <span className="font-mono flex-1">{formatTime(r.actualSeconds)}</span>
              <span className="text-xs text-[hsl(var(--card-muted))]">
                {r.contractions.length > 0
                  ? t("contractionsShort", { first: formatTime(r.contractions[0]), count: r.contractions.length })
                  : t("noContraction")}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

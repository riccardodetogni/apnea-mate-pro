import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t, TranslationKey } from "@/lib/i18n";
import { haptic, keepAwake, allowSleep, onResume } from "@/lib/platform";
import { Button } from "@/components/ui/button";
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
import { useTrainingTimer } from "@/hooks/useTrainingTimer";
import { useTrainingAudio } from "@/hooks/useTrainingAudio";
import { SessionResult, TrainingStep, formatTime } from "@/types/training";
import { CircularProgress } from "./CircularProgress";
import { TimerToolbar } from "./TrainingTimer";
import { ArrowLeft, Activity, Wind, Square, AlertTriangle, Play } from "lucide-react";

interface PbTestProps {
  /** pb_test: the guided max. static: a free hold, optionally without breathe-up. */
  variant?: "pb_test" | "static";
  personalBest: number | null;
  /** A CO2/O2 table was already done today: a max attempt should wait. */
  tableToday: boolean;
  onDone: (result: SessionResult | null) => void;
}

type Phase = "intro" | "breatheup" | "hold";

/** Relaxed 1:2 breathing: 4 s in, 8 s out (5 breaths a minute). */
const INHALE = 4;
const EXHALE = 8;
const FINAL_BREATH = 6;
const BREATHE_UP_CHOICES: Record<"pb_test" | "static", number[]> = { pb_test: [1, 2, 3], static: [0, 1, 2, 3] };

/** The guided breathe-up: 1:2 cycles, silent counts, then one last deep breath with 3-2-1. */
export const buildBreatheUp = (minutes: number): TrainingStep[] => {
  const cycles = Math.max(0, Math.round((minutes * 60) / (INHALE + EXHALE)));
  const steps: TrainingStep[] = [];
  for (let i = 0; i < cycles; i++) {
    steps.push({ phase: "inhale", durationSeconds: INHALE, round: i + 1, countdown: [] });
    steps.push({ phase: "exhale", durationSeconds: EXHALE, round: i + 1, countdown: [] });
  }
  steps.push({
    phase: "inhale",
    durationSeconds: FINAL_BREATH,
    round: cycles + 1,
    labelKey: "lastDeepBreath",
    countdown: [3, 2, 1],
  });
  return steps;
};

/** "1 minuto e 30" / "2 minutes" — spoken elapsed time during the open hold. */
const elapsedPhrase = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const half = seconds % 60 === 30;
  if (m === 0) return t("cue30");
  const key: TranslationKey = m === 1 ? (half ? "cueMinute1Half" : "cueMinute1") : half ? "cueMinutesNHalf" : "cueMinutesN";
  return t(key, { m });
};

export const PbTest = ({ variant = "pb_test", personalBest, tableToday, onDone }: PbTestProps) => {
  const [phase, setPhase] = useState<Phase>("intro");
  const [minutes, setMinutes] = useState(2);
  const audio = useTrainingAudio();
  const steps = useMemo(() => buildBreatheUp(minutes), [minutes]);
  const startedAtRef = useRef<string>("");
  const doneRef = useRef(false);

  // Open-ended hold, timed from the wall clock like the table timer.
  const holdStartRef = useRef<number | null>(null);
  const [holdSeconds, setHoldSeconds] = useState(0);
  const [contractions, setContractions] = useState<number[]>([]);
  const lastMarkRef = useRef(0);

  const timer = useTrainingTimer({
    steps,
    mode: "quadratic",
    onPreparationStart: useCallback(() => {
      audio.setSessionActive(true);
      audio.speakPreparation();
    }, [audio]),
    onPhaseChange: useCallback(
      (step: TrainingStep) => {
        if (step.labelKey) audio.speak(t(step.labelKey as TranslationKey));
        else audio.speakPhase(step.phase);
        void haptic(step.labelKey ? "phase" : "tick");
      },
      [audio],
    ),
    onCountdown: useCallback(
      (s: number) => {
        audio.speakCountdown(s);
        void haptic("tick");
      },
      [audio],
    ),
  });

  // Breathe-up finished → the hold starts immediately.
  useEffect(() => {
    if (phase !== "breatheup" || !timer.isCompleted) return;
    holdStartRef.current = Date.now();
    lastMarkRef.current = 0;
    setHoldSeconds(0);
    setPhase("hold");
    audio.speak(t("hold"));
    void haptic("phase");
    // The table timer releases keep-awake when its steps end; the hold still needs it.
    void keepAwake();
  }, [phase, timer.isCompleted, audio]);

  const readHold = useCallback(
    () => (holdStartRef.current === null ? 0 : Math.floor((Date.now() - holdStartRef.current) / 1000)),
    [],
  );

  // Hold ticking + elapsed-time calls (every 30 s with full voice, every minute otherwise).
  useEffect(() => {
    if (phase !== "hold") return;
    const step = audio.cueMode === "full" ? 30 : 60;
    const tick = () => {
      const s = readHold();
      setHoldSeconds(s);
      const mark = Math.floor(s / step) * step;
      if (mark > 0 && mark > lastMarkRef.current) {
        lastMarkRef.current = mark;
        if (audio.cueMode !== "haptic") audio.speak(elapsedPhrase(mark));
        if (mark % 60 === 0) void haptic("phase");
      }
    };
    tick();
    const id = setInterval(tick, 250);
    const off = onResume(() => {
      void keepAwake();
      tick();
    });
    return () => {
      clearInterval(id);
      off();
    };
  }, [phase, audio, readHold]);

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
    setPhase("breatheup");
    window.scrollTo(0, 0);
    timer.start();
  };

  const markContraction = () => {
    setContractions((prev) => [...prev, readHold()]);
    void haptic("tick");
  };

  const endHold = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    const actual = readHold();
    holdStartRef.current = null;
    audio.speak(t("breathe"));
    void haptic("success");
    setTimeout(() => audio.setSessionActive(false), 1500);
    void allowSleep();
    onDone({
      mode: variant,
      startedAt: startedAtRef.current,
      endedAt: new Date().toISOString(),
      completed: true,
      planned: steps,
      rounds: [{ round: 1, plannedSeconds: null, actualSeconds: actual, contractions, endedEarly: false }],
      maxHoldSeconds: actual,
      firstContractionSeconds: contractions[0] ?? null,
      personalBestSeconds: personalBest,
      difficulty: null,
    });
  };

  const abort = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    timer.stop();
    onDone(null);
  };

  if (phase === "intro") {
    return (
      <div className="flex flex-col gap-5">
        <button onClick={() => onDone(null)} className="flex items-center gap-2 text-[hsl(var(--muted))] text-sm">
          <ArrowLeft className="w-4 h-4" /> {t("back")}
        </button>
        <div>
          <h2 className="text-xl font-bold text-foreground">{t(variant === "static" ? "freeStatic" : "pbTestTitle")}</h2>
          <p className="text-sm text-muted-foreground mt-1">{t(variant === "static" ? "freeStaticIntro" : "pbTestIntro")}</p>
        </div>

        <ol className="card-session !rounded-xl !p-4 space-y-2.5 text-sm text-[hsl(var(--card-soft))] list-decimal list-inside">
          {(["pbTestStep1", "pbTestStep2", "pbTestStep3", "pbTestStep4"] as const).map((k) => (
            <li key={k} className="leading-snug">
              {t(k)}
            </li>
          ))}
        </ol>

        {tableToday && (
          <div className="rounded-xl border border-[hsl(38,92%,50%)]/40 bg-[hsl(38,92%,50%)]/10 p-3 flex gap-2">
            <AlertTriangle className="w-4 h-4 text-[hsl(38,92%,45%)] shrink-0 mt-0.5" />
            <p className="text-xs text-foreground/80">{t("warnTableTodayBeforeMax")}</p>
          </div>
        )}

        <div>
          <div className="text-sm text-muted-foreground mb-2">{t("breatheUpLength")}</div>
          <div className="flex gap-2">
            {BREATHE_UP_CHOICES[variant].map((m) => (
              <button
                key={m}
                onClick={() => setMinutes(m)}
                className={`flex-1 rounded-full border py-2 text-sm transition-colors ${
                  minutes === m ? "border-primary bg-primary/15 text-primary font-semibold" : "border-border text-foreground/80"
                }`}
              >
                {m === 0 ? t("breatheUpNone") : `${m} min`}
              </button>
            ))}
          </div>
        </div>

        <Button variant="primaryGradient" size="lg" className="rounded-full" onClick={begin}>
          <Play className="w-4 h-4" />
          {t(variant === "static" ? "startTraining" : "pbTestStart")}
        </Button>

        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 flex gap-2">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-xs text-muted leading-relaxed">{t("trainingSafetyNotice")}</p>
        </div>
      </div>
    );
  }

  const stopButton = (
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
          <AlertDialogAction onClick={abort}>{t("confirm")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  if (phase === "breatheup") {
    const step = timer.currentStep;
    const label = timer.isPreparation
      ? t("getReady")
      : step?.labelKey
        ? t(step.labelKey as TranslationKey)
        : t(step?.phase ?? "inhale");
    const totalCycles = steps[steps.length - 1].round - 1; // 0 when there is no breathe-up
    return (
      <div className="flex flex-col items-center gap-6">
        <div className="w-full flex items-center justify-between">
          <div className="text-sm text-muted-foreground">{t("breatheUpTitle")}</div>
          <TimerToolbar audio={audio} />
        </div>
        <div className="text-2xl font-bold uppercase tracking-wider text-primary text-center">{label}</div>
        <CircularProgress progress={timer.progress} phase={timer.isPreparation ? "breathe" : step?.phase ?? "inhale"}>
          <span className="text-5xl font-bold font-mono text-foreground">{timer.secondsRemaining}</span>
          {!timer.isPreparation && step && step.round <= totalCycles && (
            <span className="text-xs text-muted-foreground mt-1">
              {step.round}/{totalCycles}
            </span>
          )}
        </CircularProgress>
        <p className="text-sm text-muted-foreground text-center max-w-xs">{t("breatheUpHint")}</p>
        {stopButton}
      </div>
    );
  }

  // Hold
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="w-full flex items-center justify-between">
        <div className="text-sm text-muted-foreground">{t(variant === "static" ? "freeStatic" : "pbTestTitle")}</div>
        <TimerToolbar audio={audio} />
      </div>
      <div className="text-2xl font-bold uppercase tracking-wider text-[hsl(38,92%,50%)]">{t("hold")}</div>
      <div className="text-7xl font-bold font-mono text-foreground tabular-nums">{formatTime(holdSeconds)}</div>
      {personalBest !== null && (
        <div className="text-xs text-muted-foreground -mt-2">{t("pbCurrent", { time: formatTime(personalBest) })}</div>
      )}

      <button
        onClick={markContraction}
        className="w-full rounded-2xl border-2 border-[hsl(38,92%,50%)]/50 bg-[hsl(38,92%,50%)]/10 py-8 flex flex-col items-center justify-center gap-1 text-[hsl(38,92%,40%)] font-semibold text-lg active:scale-[0.98] transition-transform"
      >
        <span className="flex items-center gap-2">
          <Activity className="w-6 h-6" />
          {t("contractionTap")}
          {contractions.length > 0 && (
            <span className="ml-1 rounded-full bg-[hsl(38,92%,50%)] text-white text-sm px-2.5 py-0.5">
              {contractions.length}
            </span>
          )}
        </span>
        <span className="text-xs font-normal text-muted-foreground h-4">
          {contractions.length > 0 && t("firstContractionAt", { time: formatTime(contractions[0]) })}
        </span>
      </button>

      <Button variant="primaryGradient" size="lg" className="w-full rounded-full h-14 text-lg mt-4" onClick={endHold}>
        <Wind className="w-5 h-5" />
        {t("breatheNow")}
      </Button>
    </div>
  );
};

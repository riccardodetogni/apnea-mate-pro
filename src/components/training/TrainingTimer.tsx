import { useEffect, useCallback, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { t, TranslationKey } from "@/lib/i18n";
import { haptic } from "@/lib/platform";
import { CueMode } from "@/lib/trainingPrefs";
import {
  TrainingStep,
  TrainingMode,
  Difficulty,
  HoldResult,
  SessionResult,
  formatTime,
  summariseHolds,
  isTableMode,
  TrainingPhase,
} from "@/types/training";
import { CircularProgress } from "./CircularProgress";
import { TrainingStepTable } from "./TrainingStepTable";
import { useTrainingTimer } from "@/hooks/useTrainingTimer";
import { useTrainingAudio, MusicTrack } from "@/hooks/useTrainingAudio";
import { Pause, Play, Square, Volume2, Volume1, Vibrate, Music, AlertTriangle, Activity, Wind } from "lucide-react";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface TrainingTimerProps {
  steps: TrainingStep[];
  mode: TrainingMode;
  /** The dry PB and difficulty the table was built from, recorded with the session. */
  personalBestSeconds?: number | null;
  difficulty?: Difficulty | null;
  /** The group share this run comes from, if any. */
  shareId?: string | null;
  /**
   * Called once when the run ends, completed or stopped. `null` means the run
   * was too short to be worth logging (stopped in the first seconds).
   */
  onDone: (result: SessionResult | null) => void;
}

/** A stopped run shorter than this, with no hold finished, is not logged. */
const MIN_LOGGED_SECONDS = 30;

const phaseTextColors: Record<string, string> = {
  breathe: "text-primary",
  inhale: "text-primary",
  hold: "text-[hsl(38,92%,50%)]",
  exhale: "text-[hsl(142,71%,45%)]",
};

const MUSIC_OPTIONS: { value: MusicTrack; label: "musicOcean" | "musicFocus" | "musicOff" }[] = [
  { value: "ocean", label: "musicOcean" },
  { value: "focus", label: "musicFocus" },
  { value: "off", label: "musicOff" },
];

const CUE_OPTIONS: {
  value: CueMode;
  label: "cueModeFull" | "cueModeMinimal" | "cueModeHaptic";
  hint: "cueModeFullHint" | "cueModeMinimalHint" | "cueModeHapticHint";
  Icon: typeof Volume2;
}[] = [
  { value: "full", label: "cueModeFull", hint: "cueModeFullHint", Icon: Volume2 },
  { value: "minimal", label: "cueModeMinimal", hint: "cueModeMinimalHint", Icon: Volume1 },
  { value: "haptic", label: "cueModeHaptic", hint: "cueModeHapticHint", Icon: Vibrate },
];

const optionClass = (active: boolean) =>
  `text-left px-3 py-2 rounded-lg text-sm transition-colors ${
    active ? "bg-primary/20 text-primary font-medium" : "hover:bg-accent/10 text-foreground"
  }`;

/** Music and cue-mode pickers, shared by the preparation and running screens. */
export const TimerToolbar = ({ audio }: { audio: ReturnType<typeof useTrainingAudio> }) => {
  const [musicOpen, setMusicOpen] = useState(false);
  const [cuesOpen, setCuesOpen] = useState(false);
  const CueIcon = CUE_OPTIONS.find((o) => o.value === audio.cueMode)?.Icon ?? Volume2;

  return (
    <div className="flex items-center gap-1">
      <Popover open={musicOpen} onOpenChange={setMusicOpen}>
        <PopoverTrigger asChild>
          <button className="p-2 rounded-full hover:bg-accent/10" aria-label={t("backgroundMusic")}>
            <Music className={`w-5 h-5 ${audio.musicTrack !== "off" ? "text-primary" : "text-muted-foreground"}`} />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-44 p-2" align="end">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground px-3 pt-1 pb-2">
            {t("backgroundMusic")}
          </div>
          <div className="flex flex-col gap-1">
            {MUSIC_OPTIONS.map(({ value, label }) => (
              <button
                key={value}
                onClick={() => {
                  audio.playMusic(value);
                  setMusicOpen(false);
                }}
                className={optionClass(audio.musicTrack === value)}
              >
                {t(label)}
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>

      <Popover open={cuesOpen} onOpenChange={setCuesOpen}>
        <PopoverTrigger asChild>
          <button className="p-2 rounded-full hover:bg-accent/10" aria-label={t("cueModeTitle")}>
            <CueIcon className={`w-5 h-5 ${audio.cueMode === "full" ? "text-muted-foreground" : "text-primary"}`} />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-2" align="end">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground px-3 pt-1 pb-2">
            {t("cueModeTitle")}
          </div>
          <div className="flex flex-col gap-1">
            {CUE_OPTIONS.map(({ value, label, hint, Icon }) => (
              <button
                key={value}
                onClick={() => {
                  audio.setCueMode(value);
                  setCuesOpen(false);
                }}
                className={`${optionClass(audio.cueMode === value)} flex gap-2.5 items-start`}
              >
                <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                <span>
                  <span className="block">{t(label)}</span>
                  <span className="block text-xs text-muted-foreground font-normal">{t(hint)}</span>
                </span>
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};

/** Space syntax: `hsl(${c} / 0.5)` is only valid CSS without commas. */
const ORB_COLORS: Record<TrainingPhase, string> = {
  inhale: "228 80% 58%",
  breathe: "228 80% 58%",
  hold: "38 92% 50%",
  exhale: "142 71% 45%",
};

/**
 * Guided-breathing pacer: grows over the inhale, holds, shrinks over the
 * exhale. A CSS animation (restarted per step via key) rather than a
 * transition, so pausing can freeze it with animation-play-state.
 */
const BreathingOrb = ({
  stepIndex,
  phase,
  durationSeconds,
  previousPhase,
  paused,
  secondsRemaining,
}: {
  stepIndex: number;
  phase: TrainingPhase;
  durationSeconds: number;
  previousPhase?: TrainingPhase;
  paused: boolean;
  secondsRemaining: number;
}) => {
  const animation =
    phase === "inhale" ? "orb-inhale" : phase === "exhale" ? "orb-exhale" : null;
  // A hold keeps the size the previous phase ended on.
  const restScale = previousPhase === "inhale" ? 1 : 0.55;
  const color = ORB_COLORS[phase];
  return (
    <div className="relative flex items-center justify-center" style={{ width: 240, height: 240 }}>
      <div className="absolute inset-0 rounded-full border-2" style={{ borderColor: `hsl(${color} / 0.25)` }} />
      <div
        key={stepIndex}
        className="breathing-orb absolute inset-3 rounded-full"
        style={{
          background: `radial-gradient(circle at 35% 30%, hsl(${color} / 0.55), hsl(${color} / 0.25))`,
          boxShadow: `0 0 40px hsl(${color} / 0.35)`,
          transform: animation ? undefined : `scale(${restScale})`,
          animation: animation ? `${animation} ${durationSeconds}s cubic-bezier(0.45, 0, 0.55, 1) forwards` : undefined,
          animationPlayState: paused ? "paused" : "running",
        }}
      />
      <span className="relative text-5xl font-bold font-mono text-foreground">{secondsRemaining}</span>
    </div>
  );
};

export const TrainingTimer = ({
  steps,
  mode,
  personalBestSeconds = null,
  difficulty = null,
  shareId = null,
  onDone,
}: TrainingTimerProps) => {
  const audio = useTrainingAudio();
  const tracksHolds = isTableMode(mode);
  const startedAtRef = useRef(new Date().toISOString());
  const doneRef = useRef(false);
  /** Contraction marks per step index, in seconds from the start of that hold. */
  const [contractions, setContractions] = useState<Record<number, number[]>>({});

  const onPreparationStart = useCallback(() => {
    // Marks the audio session as in-use so an inaudible keep-alive loop runs
    // whenever music is off. Without something actually playing, iOS suspends
    // the app at screen lock and the timer stops mid-hold.
    audio.setSessionActive(true);
    audio.speakPreparation();
  }, [audio]);

  const onPhaseChange = useCallback((step: TrainingStep) => {
    if (step.labelKey) audio.speak(t(step.labelKey as TranslationKey));
    else audio.speakPhase(step.phase);
    void haptic("phase");
  }, [audio]);

  const onCountdown = useCallback((seconds: number) => {
    audio.speakCountdown(seconds);
    if (seconds <= 3) void haptic("tick");
  }, [audio]);

  const onComplete = useCallback(() => {
    audio.beep(1200, 300);
    setTimeout(() => audio.beep(1200, 300), 400);
    void haptic("success");
    // Release the audio session shortly after the final beeps.
    setTimeout(() => audio.setSessionActive(false), 1500);
  }, [audio]);

  const onBeep = useCallback(() => {
    audio.beep(880, 150);
  }, [audio]);

  const timer = useTrainingTimer({
    steps,
    mode,
    onPhaseChange,
    onCountdown,
    onComplete,
    onBeep,
    onPreparationStart,
  });

  // Auto-start on mount
  useEffect(() => {
    window.scrollTo(0, 0);
    timer.start();
    return () => {
      audio.cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Turn the run so far into a loggable result. Must be called BEFORE
   * timer.stop(), which clears the clock the partial hold is read from.
   */
  const buildResult = (completed: boolean): SessionResult | null => {
    const lastIndex = completed ? steps.length : timer.currentStepIndex;
    const partialMs = completed || timer.isPreparation ? 0 : timer.getStepElapsedMs();
    const rounds: HoldResult[] = [];
    let runSeconds = 0;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const finished = i < lastIndex;
      const isCurrent = !completed && i === lastIndex && !timer.isPreparation;
      if (!finished && !isCurrent) break;
      const actual = finished ? timer.getStepActualSeconds(i) : Math.floor(partialMs / 1000);
      runSeconds += actual;
      if (!tracksHolds || step.phase !== "hold" || actual < 1) continue;
      rounds.push({
        round: step.round,
        plannedSeconds: step.durationSeconds,
        actualSeconds: actual,
        contractions: (contractions[i] ?? []).filter((c) => c <= actual),
        endedEarly: isCurrent || timer.wasStepEndedEarly(i),
      });
    }

    const anyHoldDone = rounds.some((r) => !r.endedEarly);
    if (!completed && runSeconds < MIN_LOGGED_SECONDS && !anyHoldDone) return null;

    const stats = summariseHolds(rounds);
    return {
      mode,
      startedAt: startedAtRef.current,
      endedAt: new Date().toISOString(),
      completed,
      planned: steps,
      rounds,
      maxHoldSeconds: stats.maxHoldSeconds,
      firstContractionSeconds: stats.avgFirstContraction,
      personalBestSeconds,
      difficulty,
      shareId,
    };
  };

  const finishRun = (completed: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const result = buildResult(completed);
    if (!completed) timer.stop();
    onDone(result);
  };

  // Hand the finished run over once the last step ends.
  useEffect(() => {
    if (timer.isCompleted) finishRun(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer.isCompleted]);

  const markContraction = () => {
    const index = timer.currentStepIndex;
    const at = Math.round(timer.getStepElapsedMs() / 1000);
    setContractions((prev) => ({ ...prev, [index]: [...(prev[index] ?? []), at] }));
    void haptic("tick");
  };

  if (timer.isCompleted) return null;

  // Preparation phase screen
  if (timer.isPreparation) {
    return (
      <div className="flex flex-col items-center gap-6">
        <div className="w-full flex items-center justify-end">
          <TimerToolbar audio={audio} />
        </div>

        <div className="text-2xl font-bold uppercase tracking-wider text-primary">
          {t("getReady")}
        </div>

        <CircularProgress progress={timer.progress} phase="breathe" size={240} strokeWidth={8}>
          <span className="text-5xl font-bold font-mono text-foreground">
            {timer.secondsRemaining}
          </span>
        </CircularProgress>
      </div>
    );
  }

  const currentPhase = timer.currentStep?.phase ?? "breathe";
  const inHold = tracksHolds && currentPhase === "hold";
  const holdContractions = inHold ? contractions[timer.currentStepIndex] ?? [] : [];

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="w-full flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          {t("round")} {timer.currentStep?.round ?? 1}/{timer.totalRounds}
        </div>
        <TimerToolbar audio={audio} />
      </div>

      <div className={`text-2xl font-bold uppercase tracking-wider text-center ${phaseTextColors[currentPhase]}`}>
        {timer.currentStep?.labelKey ? t(timer.currentStep.labelKey as TranslationKey) : t(currentPhase)}
      </div>

      {mode === "quadratic" && timer.currentStep ? (
        <BreathingOrb
          stepIndex={timer.currentStepIndex}
          phase={currentPhase}
          durationSeconds={timer.currentStep.durationSeconds}
          previousPhase={steps[timer.currentStepIndex - 1]?.phase}
          paused={timer.isPaused}
          secondsRemaining={timer.secondsRemaining}
        />
      ) : (
        <CircularProgress progress={timer.progress} phase={currentPhase} size={240} strokeWidth={8}>
          <span className="text-5xl font-bold font-mono text-foreground">
            {formatTime(timer.secondsRemaining)}
          </span>
        </CircularProgress>
      )}

      {inHold && (
        <div className="w-full flex flex-col items-center gap-2">
          <button
            onClick={markContraction}
            disabled={timer.isPaused}
            className="w-full rounded-2xl border-2 border-[hsl(38,92%,50%)]/50 bg-[hsl(38,92%,50%)]/10 py-4 flex items-center justify-center gap-2 text-[hsl(38,92%,40%)] font-semibold text-base active:scale-[0.98] transition-transform disabled:opacity-50"
          >
            <Activity className="w-5 h-5" />
            {t("contractionTap")}
            {holdContractions.length > 0 && (
              <span className="ml-1 rounded-full bg-[hsl(38,92%,50%)] text-white text-xs px-2 py-0.5">
                {holdContractions.length}
              </span>
            )}
          </button>
          <div className="text-xs text-muted-foreground h-4">
            {holdContractions.length > 0 && t("firstContractionAt", { time: formatTime(holdContractions[0]) })}
          </div>
        </div>
      )}

      <div className="flex items-center gap-4">
        {inHold && !timer.isPaused && (
          <Button variant="outline" size="lg" className="rounded-full px-5" onClick={timer.skipStep}>
            <Wind className="w-5 h-5" />
            {t("breatheNow")}
          </Button>
        )}
        {timer.isPaused ? (
          <Button variant="primaryGradient" size="lg" className="rounded-full px-8" onClick={timer.resume}>
            <Play className="w-5 h-5" />
            {t("resumeTraining")}
          </Button>
        ) : (
          <Button
            variant="outline"
            size={inHold ? "icon" : "lg"}
            className={inHold ? "rounded-full h-11 w-11" : "rounded-full px-8"}
            onClick={timer.pause}
            aria-label={t("pauseTraining")}
          >
            <Pause className="w-5 h-5" />
            {!inHold && t("pauseTraining")}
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
              <AlertDialogAction onClick={() => finishRun(false)}>
                {t("confirm")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {tracksHolds && (
        <div className="w-full mt-2">
          <TrainingStepTable
            steps={steps}
            currentStepIndex={timer.currentStepIndex}
            isRunning={timer.isRunning}
            contractions={contractions}
            actualSeconds={timer.getStepActualSeconds}
            endedEarly={timer.wasStepEndedEarly}
          />
        </div>
      )}

      {/* Dry-training safety notice. Shallow-water blackout gives no warning,
          so this stays visible for the whole session rather than being a
          one-time dismissable dialog. */}
      <div className="w-full mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 flex gap-2">
        <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
        <p className="text-xs text-muted leading-relaxed">{t("trainingSafetyNotice")}</p>
      </div>
    </div>
  );
};

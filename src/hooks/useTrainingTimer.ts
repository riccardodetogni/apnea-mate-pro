import { useState, useRef, useCallback, useEffect } from "react";
import { TrainingStep, TimerState, TrainingMode } from "@/types/training";
import { allowSleep, keepAwake, onResume } from "@/lib/platform";

const PREPARATION_SECONDS = 5;

/** UI refresh cadence. Correctness comes from elapsed time, not from this. */
const TICK_MS = 200;

/**
 * How late a cue may be and still be worth announcing.
 *
 * After the app has been suspended for a minute, many cues come due at once.
 * Replaying them would machine-gun "30 seconds… 20 seconds… 10 seconds…" at a
 * diver who has just surfaced. Phase changes get a longer grace period than
 * countdowns because missing a phase boundary is genuinely disorienting.
 */
const COUNTDOWN_STALE_MS = 1_500;
const PHASE_STALE_MS = 4_000;

/** Preparation is modelled as a step at index -1 so one schedule covers everything. */
const PREP_INDEX = -1;

interface Scheduled {
  index: number;
  step: TrainingStep | null;
  startMs: number;
  endMs: number;
}

type CueKind = "phase" | "countdown" | "complete";

interface Cue {
  atMs: number;
  kind: CueKind;
  stepIndex: number;
  value?: number;
}

interface UseTrainingTimerProps {
  steps: TrainingStep[];
  mode?: TrainingMode;
  onPhaseChange?: (step: TrainingStep) => void;
  onCountdown?: (seconds: number) => void;
  onComplete?: () => void;
  onBeep?: () => void;
  onPreparationStart?: () => void;
}

/**
 * Apnea training timer.
 *
 * Correctness note — this hook used to decrement `secondsRemaining` inside a
 * setInterval(1000). That makes state an accumulator, so every error is
 * permanent: setInterval fires late under load (speech synthesis + React
 * re-renders + an animating SVG ring), and backgrounding or a screen lock
 * freezes it outright. A 90-second hold with 30 seconds backgrounded finished
 * 30 seconds late and the app had no idea. For a CO2/O2 table that is the one
 * failure mode you cannot ship.
 *
 * Now the schedule is computed once at start() and all state is *derived* from
 * wall-clock elapsed time, so a tick that arrives late — or not at all — is
 * self-correcting. Two layers keep it honest while backgrounded:
 *   1. keep-awake, so the screen does not sleep in the normal case;
 *   2. an active audio session (see AppDelegate + UIBackgroundModes), so iOS
 *      does not suspend us while cues are playing.
 *
 * A third layer used to schedule an OS local notification at every phase
 * boundary. It was removed: Capacitor presents local notifications in the
 * foreground too, so a diver watching the timer got a banner and a system sound
 * on top of the spoken cue and the beep at every phase. The audio session above
 * is what actually keeps us alive while pocketed, which is what that layer was
 * insuring against.
 */
export const useTrainingTimer = ({
  steps,
  mode,
  onPhaseChange,
  onCountdown,
  onComplete,
  onBeep,
  onPreparationStart,
}: UseTrainingTimerProps) => {
  const [state, setState] = useState<TimerState>({
    currentStepIndex: 0,
    secondsRemaining: steps.length > 0 ? steps[0].durationSeconds : 0,
    isPaused: false,
    isRunning: false,
    isCompleted: false,
    isPreparation: false,
  });

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scheduleRef = useRef<Scheduled[]>([]);
  const cuesRef = useRef<Cue[]>([]);
  const nextCueRef = useRef(0);

  const startedAtRef = useRef<number | null>(null);
  const pausedAccumMsRef = useRef(0);
  const pauseStartedAtRef = useRef<number | null>(null);
  const totalMsRef = useRef(0);
  /** Last step index announced aloud, so a resume can re-announce a missed phase. */
  const lastAnnouncedPhaseRef = useRef<number | null>(null);
  /** Time cut from the schedule by holds ended early; added to elapsed. */
  const skippedMsRef = useRef(0);
  /** Actual running time of each step that was ended early. */
  const endedEarlyRef = useRef(new Map<number, number>());

  // Keep the latest callbacks in a ref so the ticking effect never needs to be
  // torn down and rebuilt when a parent re-renders with new closures.
  const cbRef = useRef({ onPhaseChange, onCountdown, onComplete, onBeep, onPreparationStart });
  useEffect(() => {
    cbRef.current = { onPhaseChange, onCountdown, onComplete, onBeep, onPreparationStart };
  }, [onPhaseChange, onCountdown, onComplete, onBeep, onPreparationStart]);

  const clearTimer = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  /**
   * Milliseconds of *running* time since start, excluding paused stretches.
   *
   * Date.now(), not performance.now(): some WebKit builds freeze
   * performance.now() while the app is suspended, which is precisely the case
   * this rewrite defends against.
   */
  const elapsed = useCallback(() => {
    if (startedAtRef.current === null) return 0;
    const pausedNow = pauseStartedAtRef.current !== null ? Date.now() - pauseStartedAtRef.current : 0;
    const e = Date.now() - startedAtRef.current - pausedAccumMsRef.current - pausedNow + skippedMsRef.current;
    // Guard against a backwards wall-clock jump (NTP correction, manual change).
    return e < 0 ? 0 : e;
  }, []);

  const getCountdownThresholds = useCallback(
    (phaseDuration: number): number[] => {
      if (mode === "quadratic") return [3, 2, 1];
      if (phaseDuration > 150) return [150, 120, 90, 60, 30, 20, 10, 5, 3, 2, 1];
      if (phaseDuration > 120) return [120, 90, 60, 30, 20, 10, 5, 3, 2, 1];
      if (phaseDuration > 90) return [90, 60, 30, 20, 10, 5, 3, 2, 1];
      if (phaseDuration > 60) return [60, 30, 20, 10, 5, 3, 2, 1];
      if (phaseDuration > 30) return [20, 10, 5, 3, 2, 1];
      return [10, 5, 3, 2, 1];
    },
    [mode],
  );

  /** Absolute timeline for this run: preparation, then every step. */
  const buildSchedule = useCallback((source: TrainingStep[]): Scheduled[] => {
    const out: Scheduled[] = [];
    let cursor = 0;
    out.push({
      index: PREP_INDEX,
      step: null,
      startMs: 0,
      endMs: PREPARATION_SECONDS * 1000,
    });
    cursor = PREPARATION_SECONDS * 1000;
    source.forEach((step, i) => {
      const endMs = cursor + step.durationSeconds * 1000;
      out.push({ index: i, step, startMs: cursor, endMs });
      cursor = endMs;
    });
    return out;
  }, []);

  const buildCues = useCallback(
    (schedule: Scheduled[]): Cue[] => {
      const out: Cue[] = [];

      for (const s of schedule) {
        if (s.index === PREP_INDEX) {
          // Preparation counts 3-2-1; "get ready" itself is spoken by start().
          for (const n of [3, 2, 1]) {
            out.push({ atMs: s.endMs - n * 1000, kind: "countdown", stepIndex: PREP_INDEX, value: n });
          }
          continue;
        }
        // Entering a step announces the phase and beeps.
        out.push({ atMs: s.startMs, kind: "phase", stepIndex: s.index });

        const duration = s.step!.durationSeconds;
        for (const n of s.step!.countdown ?? getCountdownThresholds(duration)) {
          if (n >= duration) continue; // would collide with the phase cue
          out.push({ atMs: s.endMs - n * 1000, kind: "countdown", stepIndex: s.index, value: n });
        }
      }

      const last = schedule[schedule.length - 1];
      out.push({ atMs: last.endMs, kind: "complete", stepIndex: last.index });

      out.sort((a, b) => a.atMs - b.atMs);
      return out;
    },
    [getCountdownThresholds],
  );

  const finish = useCallback(() => {
    clearTimer();
    startedAtRef.current = null;
    pauseStartedAtRef.current = null;
    void allowSleep();
  }, [clearTimer]);

  const emit = useCallback((cue: Cue) => {
    const { onPhaseChange: pc, onCountdown: cd, onBeep: bp } = cbRef.current;
    if (cue.kind === "phase") {
      const entry = scheduleRef.current.find((s) => s.index === cue.stepIndex);
      if (entry?.step) {
        pc?.(entry.step);
        bp?.();
      }
    } else if (cue.kind === "countdown" && cue.value !== undefined) {
      cd?.(cue.value);
    }
  }, []);

  /**
   * Emit whatever is due, collapsing a backlog instead of replaying it.
   *
   * A phase cue supersedes any countdown queued before it, so after a long gap
   * the user hears the phase they are actually in rather than a stale count.
   *
   * Staleness suppresses *repetition*, not information. A countdown from 90
   * seconds ago is noise and gets dropped. A phase change is dropped only if we
   * have already announced that phase — otherwise a diver returning to the app
   * mid-table would be told nothing about where they are, which is exactly when
   * they most need to know.
   */
  const flushCues = useCallback(
    (e: number): { completed: boolean } => {
      const cues = cuesRef.current;
      let lastPhase: Cue | null = null;
      let lastCountdown: Cue | null = null;
      let completed = false;

      while (nextCueRef.current < cues.length && cues[nextCueRef.current].atMs <= e) {
        const cue = cues[nextCueRef.current++];
        if (cue.kind === "complete") {
          completed = true;
        } else if (cue.kind === "phase") {
          lastPhase = cue;
          lastCountdown = null;
        } else {
          lastCountdown = cue;
        }
      }

      if (lastPhase) {
        const isNewPhase = lastAnnouncedPhaseRef.current !== lastPhase.stepIndex;
        if (isNewPhase || e - lastPhase.atMs <= PHASE_STALE_MS) {
          lastAnnouncedPhaseRef.current = lastPhase.stepIndex;
          emit(lastPhase);
        }
      }
      if (lastCountdown && e - lastCountdown.atMs <= COUNTDOWN_STALE_MS) emit(lastCountdown);

      return { completed };
    },
    [emit],
  );

  const tick = useCallback(() => {
    if (startedAtRef.current === null) return;
    const e = elapsed();
    const { completed } = flushCues(e);

    if (completed || e >= totalMsRef.current) {
      finish();
      setState((prev) => ({
        ...prev,
        secondsRemaining: 0,
        isRunning: false,
        isCompleted: true,
        isPreparation: false,
      }));
      cbRef.current.onComplete?.();
      return;
    }

    const current = scheduleRef.current.find((s) => e < s.endMs);
    if (!current) return;

    setState((prev) => {
      const secondsRemaining = Math.max(0, Math.ceil((current.endMs - e) / 1000));
      const currentStepIndex = current.index === PREP_INDEX ? 0 : current.index;
      const isPreparation = current.index === PREP_INDEX;
      if (
        prev.secondsRemaining === secondsRemaining &&
        prev.currentStepIndex === currentStepIndex &&
        prev.isPreparation === isPreparation
      ) {
        return prev; // avoid a re-render when nothing visible changed
      }
      return { ...prev, secondsRemaining, currentStepIndex, isPreparation };
    });
  }, [elapsed, flushCues, finish]);

  const start = useCallback(() => {
    if (steps.length === 0) return;

    const schedule = buildSchedule(steps);
    scheduleRef.current = schedule;
    cuesRef.current = buildCues(schedule);
    nextCueRef.current = 0;
    lastAnnouncedPhaseRef.current = null;
    skippedMsRef.current = 0;
    endedEarlyRef.current = new Map();
    totalMsRef.current = schedule[schedule.length - 1].endMs;

    startedAtRef.current = Date.now();
    pausedAccumMsRef.current = 0;
    pauseStartedAtRef.current = null;

    setState({
      currentStepIndex: 0,
      secondsRemaining: PREPARATION_SECONDS,
      isPaused: false,
      isRunning: true,
      isCompleted: false,
      isPreparation: true,
    });

    cbRef.current.onPreparationStart?.();
    void keepAwake();
  }, [steps, buildSchedule, buildCues]);

  const pause = useCallback(() => {
    if (pauseStartedAtRef.current === null) pauseStartedAtRef.current = Date.now();
    setState((s) => ({ ...s, isPaused: true }));
    void allowSleep();
  }, []);

  const resume = useCallback(() => {
    if (pauseStartedAtRef.current !== null) {
      pausedAccumMsRef.current += Date.now() - pauseStartedAtRef.current;
      pauseStartedAtRef.current = null;
    }
    setState((s) => ({ ...s, isPaused: false }));
    void keepAwake();
  }, []);

  /** The schedule entry the run is in right now (preparation included). */
  const currentEntry = useCallback((): Scheduled | null => {
    if (startedAtRef.current === null) return null;
    const e = elapsed();
    return scheduleRef.current.find((s) => e < s.endMs) ?? null;
  }, [elapsed]);

  /** Running milliseconds since the current step began; 0 in preparation or when idle. */
  const getStepElapsedMs = useCallback((): number => {
    const cur = currentEntry();
    if (!cur || cur.index === PREP_INDEX) return 0;
    return Math.max(0, elapsed() - cur.startMs);
  }, [currentEntry, elapsed]);

  /**
   * End the current step now and move on to the next one — "I breathed" during
   * a hold. Shifting the clock keeps the derived-time model intact: everything
   * after this point simply happens earlier. Countdown cues for the part that
   * was cut are skipped; the next phase cue fires normally.
   */
  const skipStep = useCallback(() => {
    if (startedAtRef.current === null || pauseStartedAtRef.current !== null) return;
    const e = elapsed();
    const cur = scheduleRef.current.find((s) => e < s.endMs);
    if (!cur || cur.index === PREP_INDEX) return;
    endedEarlyRef.current.set(cur.index, e - cur.startMs);
    skippedMsRef.current += cur.endMs - e;
    const cues = cuesRef.current;
    while (nextCueRef.current < cues.length && cues[nextCueRef.current].atMs < cur.endMs) nextCueRef.current++;
    tick();
  }, [elapsed, tick]);

  /** Seconds a step actually ran: its planned length unless it was ended early. */
  const getStepActualSeconds = useCallback(
    (index: number): number => {
      const early = endedEarlyRef.current.get(index);
      if (early !== undefined) return Math.round(early / 1000);
      return steps[index]?.durationSeconds ?? 0;
    },
    [steps],
  );

  const wasStepEndedEarly = useCallback((index: number) => endedEarlyRef.current.has(index), []);

  const stop = useCallback(() => {
    finish();
    pausedAccumMsRef.current = 0;
    skippedMsRef.current = 0;
    nextCueRef.current = 0;
    lastAnnouncedPhaseRef.current = null;
    setState({
      currentStepIndex: 0,
      secondsRemaining: steps.length > 0 ? steps[0].durationSeconds : 0,
      isPaused: false,
      isRunning: false,
      isCompleted: false,
      isPreparation: false,
    });
  }, [finish, steps]);

  // Ticking. Deliberately depends only on run/pause flags — `steps` is captured
  // into scheduleRef at start(), so a parent re-render cannot restart the clock.
  useEffect(() => {
    if (!state.isRunning || state.isPaused || state.isCompleted) {
      clearTimer();
      return;
    }
    tick(); // paint immediately rather than waiting a full interval
    intervalRef.current = setInterval(tick, TICK_MS);
    return () => clearTimer();
  }, [state.isRunning, state.isPaused, state.isCompleted, tick, clearTimer]);

  // Re-sync the moment the app comes back. Because state is derived, a single
  // tick is all it takes — there is no drift to reconcile.
  useEffect(() => {
    if (!state.isRunning || state.isPaused) return;
    return onResume(() => {
      void keepAwake();
      tick();
    });
  }, [state.isRunning, state.isPaused, tick]);

  // Keep the idle display in step with a changed table (e.g. the user edits the
  // config while stopped).
  useEffect(() => {
    if (state.isRunning || state.isCompleted) return;
    setState((prev) => {
      const next = steps.length > 0 ? steps[0].durationSeconds : 0;
      return prev.secondsRemaining === next ? prev : { ...prev, secondsRemaining: next };
    });
  }, [steps, state.isRunning, state.isCompleted]);

  useEffect(() => {
    return () => {
      clearTimer();
      void allowSleep();
    };
  }, [clearTimer]);

  const currentStep = state.isPreparation ? null : steps[state.currentStepIndex] || null;
  const totalRounds = steps.length > 0 ? steps[steps.length - 1].round : 0;
  const progress = state.isPreparation
    ? 1 - state.secondsRemaining / PREPARATION_SECONDS
    : currentStep
      ? 1 - state.secondsRemaining / currentStep.durationSeconds
      : 0;

  return {
    ...state,
    currentStep,
    totalRounds,
    progress,
    start,
    pause,
    resume,
    stop,
    skipStep,
    getStepElapsedMs,
    getStepActualSeconds,
    wasStepEndedEarly,
  };
};

/** Interval tables: rows of (recovery breathing, hold). They share one setup screen. */
export type TableKind = "co2" | "o2" | "mix" | "one_breath" | "walk";

export const TABLE_KINDS: TableKind[] = ["co2", "o2", "mix", "one_breath", "walk"];

/** Everything that runs on the step timer. "quadratic" is guided breathing (box, 1:2, 4-7-8…). */
export type TrainingMode = TableKind | "quadratic";

export const isTableMode = (mode: string): mode is TableKind => (TABLE_KINDS as string[]).includes(mode);

export interface Co2TableConfig {
  rounds: number;
  holdSeconds: number;
  startBreathSeconds: number;
  decreaseStep: number;
}

export interface O2TableConfig {
  rounds: number;
  startHoldSeconds: number;
  breathSeconds: number;
  increaseStep: number;
}

/** Holds grow and recovery shrinks every round. */
export interface MixTableConfig {
  rounds: number;
  startHoldSeconds: number;
  increaseStep: number;
  startBreathSeconds: number;
  decreaseStep: number;
}

/** Short holds separated by a single breath, after one normal breathe-up. */
export interface OneBreathTableConfig {
  rounds: number;
  holdSeconds: number;
  breathSeconds: number;
  firstBreathSeconds: number;
}

/** Holds done walking slowly, recovery walking or standing. */
export interface WalkTableConfig {
  rounds: number;
  holdSeconds: number;
  breathSeconds: number;
}

export interface QuadraticConfig {
  inhaleSeconds: number;
  hold1Seconds: number;
  exhaleSeconds: number;
  hold2Seconds: number;
  rounds: number;
  /** Lengthen the exhale by 1 s every 3 rounds (max +4 s) to slow the breath gradually. */
  slowdown?: boolean;
}

export type TableConfig = Co2TableConfig | O2TableConfig | MixTableConfig | OneBreathTableConfig | WalkTableConfig;

export type TrainingPhase = "inhale" | "hold" | "exhale" | "breathe";

export interface TrainingStep {
  phase: TrainingPhase;
  durationSeconds: number;
  round: number;
  /** Spoken/displayed instead of the phase name (an i18n key), e.g. "last deep breath". */
  labelKey?: string;
  /** Override the spoken countdown marks for this step; [] keeps it silent. */
  countdown?: number[];
}

export interface TimerState {
  currentStepIndex: number;
  secondsRemaining: number;
  isPaused: boolean;
  isRunning: boolean;
  isCompleted: boolean;
  isPreparation: boolean;
}

/** One row of a table: the recovery breathing, then the hold. */
export interface TableRow {
  breathe: number;
  hold: number;
}

/** Shrinking recovery never drops below this, however steep the decrease. */
export const MIN_BREATH_SECONDS = 15;

export const DEFAULT_CO2_CONFIG: Co2TableConfig = {
  rounds: 8,
  holdSeconds: 120,
  startBreathSeconds: 120,
  decreaseStep: 15,
};

export const DEFAULT_O2_CONFIG: O2TableConfig = {
  rounds: 8,
  startHoldSeconds: 60,
  breathSeconds: 120,
  increaseStep: 15,
};

export const DEFAULT_TABLE_CONFIG: Record<TableKind, TableConfig> = {
  co2: DEFAULT_CO2_CONFIG,
  o2: DEFAULT_O2_CONFIG,
  mix: { rounds: 8, startHoldSeconds: 60, increaseStep: 10, startBreathSeconds: 120, decreaseStep: 10 },
  one_breath: { rounds: 8, holdSeconds: 45, breathSeconds: 6, firstBreathSeconds: 120 },
  walk: { rounds: 8, holdSeconds: 45, breathSeconds: 60 },
};

type AnyTable = Partial<Co2TableConfig & O2TableConfig & MixTableConfig & OneBreathTableConfig & WalkTableConfig> & {
  rounds: number;
};

export const computeTableRows = (kind: TableKind, config: TableConfig): TableRow[] => {
  const c = config as AnyTable;
  const rows: TableRow[] = [];
  for (let i = 0; i < c.rounds; i++) {
    switch (kind) {
      case "co2":
        rows.push({ breathe: Math.max(MIN_BREATH_SECONDS, c.startBreathSeconds! - i * c.decreaseStep!), hold: c.holdSeconds! });
        break;
      case "o2":
        rows.push({ breathe: c.breathSeconds!, hold: c.startHoldSeconds! + i * c.increaseStep! });
        break;
      case "mix":
        rows.push({
          breathe: Math.max(MIN_BREATH_SECONDS, c.startBreathSeconds! - i * c.decreaseStep!),
          hold: c.startHoldSeconds! + i * c.increaseStep!,
        });
        break;
      case "one_breath":
        rows.push({ breathe: i === 0 ? c.firstBreathSeconds! : c.breathSeconds!, hold: c.holdSeconds! });
        break;
      case "walk":
        rows.push({ breathe: c.breathSeconds!, hold: c.holdSeconds! });
        break;
    }
  }
  return rows;
};

/**
 * A table whose decrease would hit the recovery floor before the last round:
 * the remaining rounds would silently repeat the minimum.
 */
export const isTableConfigClamped = (kind: TableKind, config: TableConfig): boolean => {
  if (kind !== "co2" && kind !== "mix") return false;
  const c = config as AnyTable;
  if (!c.decreaseStep || c.decreaseStep <= 0) return false;
  const maxValidRounds = Math.floor((c.startBreathSeconds! - MIN_BREATH_SECONDS) / c.decreaseStep) + 1;
  return c.rounds > maxValidRounds;
};

/** Spoken/displayed hold label per table kind, where "Hold" isn't the whole story. */
const HOLD_LABEL: Partial<Record<TableKind, string>> = { walk: "walkHold" };
const BREATHE_LABEL: Partial<Record<TableKind, string>> = { one_breath: "oneBreath" };

export const rowsToSteps = (rows: TableRow[], kind?: TableKind): TrainingStep[] =>
  rows.flatMap((row, i) => {
    const breatheLabel = kind && i > 0 ? BREATHE_LABEL[kind] : undefined;
    const holdLabel = kind ? HOLD_LABEL[kind] : undefined;
    return [
      {
        phase: "breathe" as const,
        durationSeconds: row.breathe,
        round: i + 1,
        ...(breatheLabel ? { labelKey: breatheLabel, countdown: [3, 2, 1] } : {}),
      },
      { phase: "hold" as const, durationSeconds: row.hold, round: i + 1, ...(holdLabel ? { labelKey: holdLabel } : {}) },
    ];
  });

/**
 * Guided breathing. Zero-length holds are skipped, and the steps are silent
 * apart from the phase words: a 3-2-1 every four seconds is noise, and the
 * animated guide does the pacing.
 */
export const generateQuadraticSteps = (config: QuadraticConfig): TrainingStep[] => {
  const steps: TrainingStep[] = [];
  for (let i = 0; i < config.rounds; i++) {
    const extra = config.slowdown ? Math.min(4, Math.floor(i / 3)) : 0;
    const round = i + 1;
    const push = (phase: TrainingPhase, seconds: number) => {
      if (seconds > 0) steps.push({ phase, durationSeconds: seconds, round, countdown: [] });
    };
    push("inhale", config.inhaleSeconds);
    push("hold", config.hold1Seconds);
    push("exhale", config.exhaleSeconds + extra);
    push("hold", config.hold2Seconds);
  }
  return steps;
};

/** Named breathing patterns. */
export type BreathingPatternId = "box" | "relax" | "478" | "coherence";

export const BREATHING_PATTERNS: Record<BreathingPatternId, QuadraticConfig> = {
  box: { inhaleSeconds: 4, hold1Seconds: 4, exhaleSeconds: 4, hold2Seconds: 4, rounds: 10 },
  // 1:2 — the relaxed freediving breathe-up: exhale twice as long as the inhale.
  relax: { inhaleSeconds: 4, hold1Seconds: 0, exhaleSeconds: 8, hold2Seconds: 0, rounds: 10 },
  "478": { inhaleSeconds: 4, hold1Seconds: 7, exhaleSeconds: 8, hold2Seconds: 0, rounds: 4 },
  // ~6 breaths a minute ("resonance" breathing).
  coherence: { inhaleSeconds: 5, hold1Seconds: 0, exhaleSeconds: 5, hold2Seconds: 0, rounds: 30 },
};

export const matchBreathingPattern = (c: QuadraticConfig): BreathingPatternId | null => {
  for (const [id, p] of Object.entries(BREATHING_PATTERNS) as [BreathingPatternId, QuadraticConfig][]) {
    if (
      p.inhaleSeconds === c.inhaleSeconds &&
      p.hold1Seconds === c.hold1Seconds &&
      p.exhaleSeconds === c.exhaleSeconds &&
      p.hold2Seconds === c.hold2Seconds
    )
      return id;
  }
  return null;
};

/* ── Personal-best based tables ─────────────────────────────────────────── */

export type Difficulty = "easy" | "normal" | "hard";

export const DIFFICULTIES: Difficulty[] = ["easy", "normal", "hard"];

/**
 * Shares of the dry PB used for the holds. The usual guidance (Cape RADD,
 * Freediving Static Tables, DeeperBlue): CO2 holds around 50% of PB; the last
 * O2 hold no higher than 80% of PB. Hard sits exactly on those limits. Walking
 * and one-breath holds burn more oxygen per second, so they sit much lower.
 */
const CO2_HOLD_SHARE: Record<Difficulty, number> = { easy: 0.4, normal: 0.5, hard: 0.6 };
const O2_FIRST_SHARE: Record<Difficulty, number> = { easy: 0.35, normal: 0.4, hard: 0.45 };
const O2_LAST_SHARE: Record<Difficulty, number> = { easy: 0.65, normal: 0.75, hard: 0.8 };
const MIX_FIRST_SHARE: Record<Difficulty, number> = { easy: 0.3, normal: 0.35, hard: 0.4 };
const MIX_LAST_SHARE: Record<Difficulty, number> = { easy: 0.5, normal: 0.55, hard: 0.6 };
const SHORT_HOLD_SHARE: Record<Difficulty, number> = { easy: 0.2, normal: 0.25, hard: 0.3 };

/** Above these shares of PB a table is harder than common guidance; we warn. */
export const MAX_SAFE_SHARE: Record<TableKind, number> = {
  co2: 0.6,
  o2: 0.8,
  mix: 0.65,
  one_breath: 0.35,
  walk: 0.35,
};

const TABLE_ROUNDS = 8;
const round5 = (s: number) => Math.max(5, Math.round(s / 5) * 5);

/**
 * A growing hold from ~first to at most cap over the table. The step is a
 * multiple of 5 (the slider's grid); the table is anchored on the last hold,
 * flooring the first, so the last hold never exceeds the cap.
 */
const growingHolds = (pb: number, firstShare: number, lastShare: number) => {
  const target = pb * firstShare;
  const cap = pb * lastShare;
  const step = round5((cap - target) / (TABLE_ROUNDS - 1));
  const first = Math.max(15, Math.floor((cap - step * (TABLE_ROUNDS - 1)) / 5) * 5);
  return { first, step };
};

export const tableFromPb = (kind: TableKind, pbSeconds: number, difficulty: Difficulty): TableConfig => {
  switch (kind) {
    case "co2":
      // 2:00 → 0:15 recovery over 8 rounds.
      return {
        rounds: TABLE_ROUNDS,
        holdSeconds: round5(pbSeconds * CO2_HOLD_SHARE[difficulty]),
        startBreathSeconds: 120,
        decreaseStep: 15,
      };
    case "o2": {
      const { first, step } = growingHolds(pbSeconds, O2_FIRST_SHARE[difficulty], O2_LAST_SHARE[difficulty]);
      return { rounds: TABLE_ROUNDS, startHoldSeconds: first, breathSeconds: 120, increaseStep: step };
    }
    case "mix": {
      const { first, step } = growingHolds(pbSeconds, MIX_FIRST_SHARE[difficulty], MIX_LAST_SHARE[difficulty]);
      // 2:00 → 0:50 recovery.
      return { rounds: TABLE_ROUNDS, startHoldSeconds: first, increaseStep: step, startBreathSeconds: 120, decreaseStep: 10 };
    }
    case "one_breath":
      return {
        rounds: TABLE_ROUNDS,
        holdSeconds: round5(pbSeconds * SHORT_HOLD_SHARE[difficulty]),
        breathSeconds: 6,
        firstBreathSeconds: 120,
      };
    case "walk":
      return { rounds: TABLE_ROUNDS, holdSeconds: round5(pbSeconds * SHORT_HOLD_SHARE[difficulty]), breathSeconds: 60 };
  }
};

/** The longest hold in the table as a share of PB, or null without a PB. */
export const maxHoldShare = (rows: TableRow[], pbSeconds: number | null): number | null => {
  if (!pbSeconds || rows.length === 0) return null;
  return Math.max(...rows.map((r) => r.hold)) / pbSeconds;
};

export const isAboveSafeShare = (kind: TableKind, rows: TableRow[], pbSeconds: number | null): boolean => {
  const share = maxHoldShare(rows, pbSeconds);
  if (share === null) return false;
  return share > MAX_SAFE_SHARE[kind] + 0.001;
};

/* ── Session history ─────────────────────────────────────────────────────── */

/**
 * Everything that can be logged: the step-timer modes, plus the open-ended
 * ones — pb_test (guided max), static (free hold), wonka (holds timed from
 * the first contraction).
 */
export type SessionMode = TrainingMode | "pb_test" | "static" | "wonka";

/** Modes whose holds count towards "one table a day". */
export const isTableSession = (mode: string) => isTableMode(mode) || mode === "wonka";

/** One breath-hold as it actually happened. Times are seconds from the start of the hold. */
export interface HoldResult {
  round: number;
  /** null for open-ended holds (PB test). */
  plannedSeconds: number | null;
  actualSeconds: number;
  contractions: number[];
  endedEarly: boolean;
}

/** What a finished (or stopped) run hands over to be saved. */
export interface SessionResult {
  mode: SessionMode;
  startedAt: string;
  endedAt: string;
  completed: boolean;
  planned: TrainingStep[];
  rounds: HoldResult[];
  maxHoldSeconds: number | null;
  /**
   * PB test: the first contraction of the hold. Tables: the average first
   * contraction across holds that had one, which is comparable between runs of
   * the same table (the earliest would just be the last, shortest-recovery round).
   */
  firstContractionSeconds: number | null;
  personalBestSeconds: number | null;
  difficulty: Difficulty | null;
  /** Set when the run was a table shared in a group. */
  shareId?: string | null;
}

/** A saved row of training_sessions. */
export interface TrainingSessionRecord {
  id: string;
  user_id: string;
  mode: SessionMode;
  started_at: string;
  ended_at: string | null;
  completed: boolean;
  planned: TrainingStep[];
  rounds: HoldResult[];
  max_hold_seconds: number | null;
  first_contraction_seconds: number | null;
  personal_best_seconds: number | null;
  difficulty: Difficulty | null;
  rating: number | null;
  notes: string | null;
  share_id: string | null;
  created_at: string;
}

/** A table shared in a group (training_shares + group and author names). */
export interface TrainingShare {
  id: string;
  author_id: string;
  group_id: string;
  title: string;
  note: string | null;
  mode: TrainingMode;
  config: TableConfig | QuadraticConfig | Record<string, never>;
  custom_rows: TableRow[] | null;
  steps: TrainingStep[];
  created_at: string;
  group_name: string | null;
  author_name: string | null;
}

/** Perceived effort, stored in training_sessions.rating. */
export const EFFORT_LEVELS = [1, 2, 3, 4, 5] as const;

export const summariseHolds = (rounds: HoldResult[]) => {
  const holds = rounds.filter((r) => r.actualSeconds > 0);
  const firsts = holds.map((r) => r.contractions[0]).filter((v): v is number => v !== undefined);
  return {
    maxHoldSeconds: holds.length ? Math.max(...holds.map((r) => r.actualSeconds)) : null,
    avgFirstContraction: firsts.length ? Math.round(firsts.reduce((a, b) => a + b, 0) / firsts.length) : null,
    totalContractions: holds.reduce((a, r) => a + r.contractions.length, 0),
    holdsCompleted: holds.filter((r) => !r.endedEarly).length,
  };
};

export interface TrainingPreset {
  id: string;
  user_id: string;
  name: string;
  mode: TrainingMode;
  config: TableConfig | QuadraticConfig;
  custom_rows: TableRow[] | null;
  created_at: string;
}

export const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m > 0) return `${m}:${s.toString().padStart(2, "0")}`;
  return `0:${s.toString().padStart(2, "0")}`;
};

/** Parse "1:30" or "90" into seconds; null when unreadable. */
export const parseTime = (value: string): number | null => {
  const parts = value.split(":").map((s) => parseInt(s.trim(), 10));
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) return parts[0] * 60 + parts[1];
  const num = parseInt(value, 10);
  return isNaN(num) ? null : num;
};

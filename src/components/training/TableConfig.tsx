import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { t, TranslationKey } from "@/lib/i18n";
import {
  TableConfig as TableConfigValue,
  TableKind,
  TableRow,
  TrainingStep,
  Difficulty,
  DIFFICULTIES,
  tableFromPb,
  isAboveSafeShare,
  MAX_SAFE_SHARE,
  DEFAULT_TABLE_CONFIG,
  computeTableRows,
  isTableConfigClamped,
  rowsToSteps,
  formatTime,
  parseTime,
} from "@/types/training";
import { Play, ArrowLeft, AlertTriangle, Gauge } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { usePresetEditor, PresetStrip, SavePresetButton, PresetDialogs } from "./PresetControls";
import { MODE_META } from "@/lib/trainingModes";
import { ShareTrainingButton } from "./ShareTrainingDialog";

interface TableConfigProps {
  kind: TableKind;
  /** Dry PB in seconds; enables the difficulty presets and the %-of-PB guard. */
  personalBest: number | null;
  /** Something already done today that argues against another table. */
  todayWarning: "table" | "max" | null;
  onStart: (steps: TrainingStep[], difficulty: Difficulty | null) => void;
  onBack: () => void;
  onMeasurePb: () => void;
}

const DIFFICULTY_KEYS: Record<Difficulty, TranslationKey> = {
  easy: "difficultyEasy",
  normal: "difficultyNormal",
  hard: "difficultyHard",
};

interface SliderSpec {
  field: string;
  label: TranslationKey;
  min: number;
  max: number;
  step: number;
  /** Render as m:ss rather than a bare number. */
  time?: boolean;
  /** Bare seconds suffix, for step sizes. */
  seconds?: boolean;
}

const ROUNDS: SliderSpec = { field: "rounds", label: "rounds", min: 4, max: 12, step: 1 };

const SLIDERS: Record<TableKind, SliderSpec[]> = {
  co2: [
    ROUNDS,
    { field: "holdSeconds", label: "holdTime", min: 30, max: 300, step: 15, time: true },
    { field: "startBreathSeconds", label: "breathTime", min: 30, max: 300, step: 15, time: true },
    { field: "decreaseStep", label: "decreaseStep", min: 5, max: 30, step: 5, seconds: true },
  ],
  o2: [
    ROUNDS,
    { field: "startHoldSeconds", label: "startHoldTime", min: 15, max: 180, step: 15, time: true },
    { field: "breathSeconds", label: "breathTime", min: 30, max: 300, step: 15, time: true },
    { field: "increaseStep", label: "increaseStep", min: 5, max: 30, step: 5, seconds: true },
  ],
  mix: [
    ROUNDS,
    { field: "startHoldSeconds", label: "startHoldTime", min: 15, max: 180, step: 5, time: true },
    { field: "increaseStep", label: "increaseStep", min: 5, max: 30, step: 5, seconds: true },
    { field: "startBreathSeconds", label: "breathTime", min: 30, max: 300, step: 15, time: true },
    { field: "decreaseStep", label: "decreaseStep", min: 5, max: 30, step: 5, seconds: true },
  ],
  one_breath: [
    ROUNDS,
    { field: "holdSeconds", label: "holdTime", min: 15, max: 120, step: 5, time: true },
    { field: "breathSeconds", label: "oneBreathSeconds", min: 3, max: 15, step: 1, seconds: true },
    { field: "firstBreathSeconds", label: "firstBreathTime", min: 30, max: 300, step: 15, time: true },
  ],
  walk: [
    ROUNDS,
    { field: "holdSeconds", label: "holdTime", min: 15, max: 120, step: 5, time: true },
    { field: "breathSeconds", label: "breathTime", min: 15, max: 180, step: 15, time: true },
  ],
};

/** Extra how-to for the less obvious tables. */
const KIND_HINT: Partial<Record<TableKind, TranslationKey>> = {
  mix: "mixTableHint",
  one_breath: "oneBreathTableHint",
  walk: "walkTableHint",
};

/** Setup screen for both interval tables: CO2 (shrinking recovery) and O2 (growing hold). */
export const TableConfig = ({ kind, personalBest, todayWarning, onStart, onBack, onMeasurePb }: TableConfigProps) => {
  const [config, setConfig] = useState<TableConfigValue>(() =>
    personalBest ? tableFromPb(kind, personalBest, "normal") : DEFAULT_TABLE_CONFIG[kind],
  );
  /** Which PB preset is on screen; null once the user tweaks anything. */
  const [difficulty, setDifficulty] = useState<Difficulty | null>(personalBest ? "normal" : null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const touchedRef = useRef(false);
  const [customRows, setCustomRows] = useState<TableRow[] | null>(null);
  const [editingCell, setEditingCell] = useState<{ row: number; field: keyof TableRow } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const presets = usePresetEditor({
    mode: kind,
    snapshot: () => ({ config, customRows }),
    apply: (preset) => {
      touchedRef.current = true;
      setConfig(preset.config as TableConfigValue);
      setCustomRows(preset.custom_rows ?? null);
      setEditingCell(null);
      setDifficulty(null);
    },
  });

  // The PB can arrive after mount (profile query); adopt it if nothing was touched yet.
  useEffect(() => {
    if (!personalBest || touchedRef.current) return;
    setConfig(tableFromPb(kind, personalBest, "normal"));
    setDifficulty("normal");
  }, [personalBest, kind]);

  const pickDifficulty = (d: Difficulty) => {
    if (!personalBest) return;
    touchedRef.current = true;
    setConfig(tableFromPb(kind, personalBest, d));
    setCustomRows(null);
    setEditingCell(null);
    setDifficulty(d);
    presets.markModified();
  };

  const rows = customRows ?? computeTableRows(kind, config);
  const totalSeconds = rows.reduce((acc, r) => acc + r.breathe + r.hold, 0);
  // Hand-edited rows are taken as the user meant them.
  const isClamped = !customRows && isTableConfigClamped(kind, config);

  const aboveSafe = isAboveSafeShare(kind, rows, personalBest);

  const start = () => onStart(rowsToSteps(rows, kind), difficulty);

  const updateConfig = (patch: Record<string, number>) => {
    touchedRef.current = true;
    setDifficulty(null);
    setConfig((c) => ({ ...c, ...patch }));
    setCustomRows(null);
    setEditingCell(null);
    presets.markModified();
  };

  const handleCellClick = (rowIdx: number, field: keyof TableRow) => {
    if (!customRows) setCustomRows(computeTableRows(kind, config));
    setEditingCell({ row: rowIdx, field });
    setTimeout(() => inputRef.current?.select(), 50);
  };

  const commitCell = (rowIdx: number, field: keyof TableRow, value: string) => {
    setEditingCell(null);
    const parsed = parseTime(value);
    if (parsed === null) return;
    const seconds = Math.max(1, parsed);
    touchedRef.current = true;
    setDifficulty(null);
    presets.markModified();
    setCustomRows((prev) => {
      const updated = [...(prev ?? computeTableRows(kind, config))];
      updated[rowIdx] = { ...updated[rowIdx], [field]: seconds };
      return updated;
    });
  };

  const summary = (preset: { config: unknown }) => {
    const c = preset.config as TableConfigValue;
    const firstHold = computeTableRows(kind, c)[0]?.hold ?? 0;
    return `${c.rounds}r · ${formatTime(firstHold)}`;
  };

  const meta = MODE_META[kind];
  const hint = KIND_HINT[kind];

  const values = config as unknown as Record<string, number>;

  return (
    <div className="flex flex-col gap-5">
      <button onClick={onBack} className="flex items-center gap-2 text-[hsl(var(--muted))] text-sm">
        <ArrowLeft className="w-4 h-4" /> {t("back")}
      </button>

      <div>
        <h2 className="text-xl font-bold text-foreground">{t(meta.label)}</h2>
        {hint && <p className="text-sm text-muted-foreground mt-1">{t(hint)}</p>}
      </div>

      <PresetStrip editor={presets} summary={summary} hue={meta.hue} />

      {personalBest ? (
        <div>
          <div className="text-xs text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5" />
            {t("fromYourPb", { time: formatTime(personalBest) })}
          </div>
          <div className="flex gap-2">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                onClick={() => pickDifficulty(d)}
                className={`flex-1 rounded-full border py-2 text-sm transition-colors ${
                  difficulty === d ? "border-primary bg-primary/15 text-primary font-semibold" : "border-border text-foreground/80"
                }`}
              >
                {t(DIFFICULTY_KEYS[d])}
              </button>
            ))}
          </div>
          {difficulty === null && <p className="text-xs text-muted-foreground mt-1.5">{t("customTableHint")}</p>}
        </div>
      ) : (
        <button
          onClick={onMeasurePb}
          className="rounded-xl border border-dashed border-primary/40 bg-primary/5 p-3 text-left flex gap-2.5 items-start"
        >
          <Gauge className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <span className="text-xs text-foreground/80 leading-relaxed">
            {t("noPbTableHint")} <span className="text-primary font-medium">{t("measurePb")} →</span>
          </span>
        </button>
      )}

      <div className="space-y-5">
        {SLIDERS[kind].map((s) => (
          <div key={s.field}>
            <label className="text-sm text-muted-foreground mb-2 block">
              {t(s.label)}: {s.time ? formatTime(values[s.field]) : s.seconds ? `${values[s.field]}s` : values[s.field]}
            </label>
            <Slider
              value={[values[s.field]]}
              onValueChange={([v]) => updateConfig({ [s.field]: v })}
              min={s.min}
              max={s.max}
              step={s.step}
            />
          </div>
        ))}
      </div>

      {/* Preview table; every cell is tappable to fine-tune a single round. */}
      <div className="card-session !rounded-xl !p-0 overflow-hidden">
        <div className="grid grid-cols-[40px_1fr_1fr] text-xs text-[hsl(var(--card-muted))] uppercase tracking-wider">
          <div className="p-2 text-center">#</div>
          <div className="p-2 text-center">{t("breathe")}</div>
          <div className="p-2 text-center">{t("hold")}</div>
        </div>
        {rows.map((row, idx) => (
          <div
            key={idx}
            className="grid grid-cols-[40px_1fr_1fr] text-sm text-[hsl(var(--card-soft))] border-t border-[hsl(var(--card-border))]"
          >
            <div className="p-2 text-center text-[hsl(var(--card-muted))]">{idx + 1}</div>
            {(["breathe", "hold"] as const).map((field) => (
              <div key={field} className="p-2 text-center font-mono">
                {editingCell?.row === idx && editingCell?.field === field ? (
                  <input
                    ref={inputRef}
                    autoFocus
                    inputMode="numeric"
                    defaultValue={formatTime(row[field])}
                    onBlur={(e) => commitCell(idx, field, e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && commitCell(idx, field, (e.target as HTMLInputElement).value)}
                    // text-base: iOS zooms the whole page into any input under 16px and leaves it zoomed.
                    className="w-16 text-center font-mono text-base bg-transparent border-b border-primary outline-none text-foreground"
                  />
                ) : (
                  <button
                    onClick={() => handleCellClick(idx, field)}
                    className="hover:text-primary transition-colors cursor-pointer"
                  >
                    {formatTime(row[field])}
                    {field === "hold" && personalBest ? (
                      <span className="ml-1.5 text-[10px] text-[hsl(var(--card-muted))]">
                        {Math.round((row.hold / personalBest) * 100)}%
                      </span>
                    ) : null}
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}
        <div className="p-2 text-center text-xs text-[hsl(var(--card-muted))] border-t border-[hsl(var(--card-border))]">
          {t("totalTime")}: {formatTime(totalSeconds)}
        </div>
      </div>

      {isClamped && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-semibold text-destructive mb-0.5">{t("co2InvalidConfigTitle")}</div>
            <div className="text-[hsl(var(--card-soft))]">{t("co2InvalidConfigBody")}</div>
          </div>
        </div>
      )}

      {aboveSafe && (
        <div className="rounded-xl border border-[hsl(38,92%,50%)]/40 bg-[hsl(38,92%,50%)]/10 p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-[hsl(38,92%,45%)] shrink-0 mt-0.5" />
          <div className="text-xs text-foreground/80">
            {t(kind === "o2" ? "o2AboveSafeShare" : "aboveSafeShare", { pct: Math.round(MAX_SAFE_SHARE[kind] * 100) })}
          </div>
        </div>
      )}

      <div className="flex gap-3">
        <Button
          variant="primaryGradient"
          size="lg"
          className="flex-1 rounded-full"
          onClick={() => (todayWarning ? setConfirmOpen(true) : start())}
          disabled={isClamped}
        >
          <Play className="w-4 h-4" />
          {t("startTraining")}
        </Button>
        <SavePresetButton editor={presets} />
        <ShareTrainingButton
          share={{ mode: kind, config, customRows, steps: rowsToSteps(rows, kind) }}
          defaultTitle={`${t(meta.label)} · ${rows.length}× ${formatTime(rows[0]?.hold ?? 0)}`}
        />
      </div>

      <PresetDialogs editor={presets} />

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("warnTodayTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(todayWarning === "max" ? "warnMaxTodayBeforeTable" : "warnTableToday")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={start}>{t("startAnyway")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

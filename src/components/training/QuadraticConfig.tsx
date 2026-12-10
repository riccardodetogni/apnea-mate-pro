import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { t, TranslationKey } from "@/lib/i18n";
import {
  QuadraticConfig as QConfig,
  BreathingPatternId,
  BREATHING_PATTERNS,
  matchBreathingPattern,
  generateQuadraticSteps,
  formatTime,
} from "@/types/training";
import { Play, ArrowLeft } from "lucide-react";
import { usePresetEditor, PresetStrip, SavePresetButton, PresetDialogs } from "./PresetControls";
import { MODE_META } from "@/lib/trainingModes";
import { ShareTrainingButton } from "./ShareTrainingDialog";

interface QuadraticConfigProps {
  onStart: (config: QConfig) => void;
  onBack: () => void;
}

const PATTERNS: { id: BreathingPatternId; label: TranslationKey; hint: TranslationKey }[] = [
  { id: "relax", label: "patternRelax", hint: "patternRelaxHint" },
  { id: "box", label: "patternBox", hint: "patternBoxHint" },
  { id: "478", label: "pattern478", hint: "pattern478Hint" },
  { id: "coherence", label: "patternCoherence", hint: "patternCoherenceHint" },
];

const PHASE_SLIDERS: { field: keyof QConfig; label: TranslationKey; suffix?: string; min: number; color: string }[] = [
  { field: "inhaleSeconds", label: "inhale", min: 1, color: "text-primary" },
  { field: "hold1Seconds", label: "hold", suffix: " 1", min: 0, color: "text-[hsl(38,92%,50%)]" },
  { field: "exhaleSeconds", label: "exhale", min: 1, color: "text-[hsl(142,71%,45%)]" },
  { field: "hold2Seconds", label: "hold", suffix: " 2", min: 0, color: "text-[hsl(38,92%,50%)]" },
];

/** Guided breathing: named patterns (1:2 relax, box, 4-7-8, coherence) or a custom rhythm. */
export const QuadraticConfig = ({ onStart, onBack }: QuadraticConfigProps) => {
  const [config, setConfig] = useState<QConfig>({ ...BREATHING_PATTERNS.relax });

  const presets = usePresetEditor({
    mode: "quadratic",
    snapshot: () => ({ config }),
    apply: (preset) => setConfig(preset.config as QConfig),
  });

  const pattern = matchBreathingPattern(config);
  const totalTime = generateQuadraticSteps(config).reduce((a, s) => a + s.durationSeconds, 0);
  const perMinute = 60 / (config.inhaleSeconds + config.hold1Seconds + config.exhaleSeconds + config.hold2Seconds);

  const update = (patch: Partial<QConfig>) => {
    setConfig((c) => ({ ...c, ...patch }));
    presets.markModified();
  };

  const presetSummary = (preset: { config: unknown }) => {
    const c = preset.config as QConfig;
    return `${c.inhaleSeconds}-${c.hold1Seconds}-${c.exhaleSeconds}-${c.hold2Seconds} · ${c.rounds}r`;
  };

  const values = config as unknown as Record<string, number>;

  return (
    <div className="flex flex-col gap-5">
      <button onClick={onBack} className="flex items-center gap-2 text-[hsl(var(--muted))] text-sm">
        <ArrowLeft className="w-4 h-4" /> {t("back")}
      </button>

      <h2 className="text-xl font-bold text-foreground">{t("quadraticBreathing")}</h2>

      <PresetStrip editor={presets} summary={presetSummary} hue={MODE_META.quadratic.hue} />

      <div>
        <div className="grid grid-cols-2 gap-2">
          {PATTERNS.map((p) => (
            <button
              key={p.id}
              onClick={() => update({ ...BREATHING_PATTERNS[p.id], slowdown: config.slowdown })}
              className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                pattern === p.id ? "border-primary bg-primary/15" : "border-border bg-secondary/50"
              }`}
            >
              <div className={`text-sm font-semibold ${pattern === p.id ? "text-primary" : "text-foreground"}`}>
                {t(p.label)}
              </div>
              <div className="text-[11px] text-muted-foreground leading-snug">{t(p.hint)}</div>
            </button>
          ))}
        </div>
        {pattern === null && <p className="text-xs text-muted-foreground mt-1.5">{t("patternCustom")}</p>}
      </div>

      <div className="space-y-5">
        {PHASE_SLIDERS.map((s) => (
          <div key={s.field}>
            <label className="text-sm text-muted-foreground mb-2 block">
              {t(s.label)}
              {s.suffix}: {values[s.field]}s
            </label>
            <Slider
              value={[values[s.field]]}
              onValueChange={([v]) => update({ [s.field]: v })}
              min={s.min}
              max={30}
              step={1}
            />
          </div>
        ))}
        <div>
          <label className="text-sm text-muted-foreground mb-2 block">
            {t("rounds")}: {config.rounds}
          </label>
          <Slider value={[config.rounds]} onValueChange={([v]) => update({ rounds: v })} min={1} max={60} step={1} />
        </div>
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm text-foreground">{t("slowdownLabel")}</span>
            <span className="block text-xs text-muted-foreground">{t("slowdownHint")}</span>
          </span>
          <Switch checked={!!config.slowdown} onCheckedChange={(v) => update({ slowdown: v })} />
        </label>
      </div>

      <div className="card-session !rounded-xl !p-4">
        <div className="text-xs text-[hsl(var(--card-muted))] uppercase tracking-wider mb-3">{t("cyclePreview")}</div>
        <div className="flex items-center justify-between gap-2">
          {PHASE_SLIDERS.map((s) => (
            <div key={s.field} className={`text-center flex-1 ${values[s.field] === 0 ? "opacity-30" : ""}`}>
              <div className={`text-lg font-bold font-mono ${s.color}`}>{values[s.field]}s</div>
              <div className="text-[10px] text-[hsl(var(--card-muted))] uppercase">{t(s.label)}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 text-center text-xs text-[hsl(var(--card-muted))]">
          {t("totalTime")}: {formatTime(totalTime)} · {t("breathsPerMinute", { n: perMinute.toFixed(1).replace(/\.0$/, "") })}
        </div>
      </div>

      <div className="flex gap-3">
        <Button variant="primaryGradient" size="lg" className="flex-1 rounded-full" onClick={() => onStart(config)}>
          <Play className="w-4 h-4" />
          {t("startTraining")}
        </Button>
        <SavePresetButton editor={presets} />
        <ShareTrainingButton
          share={{ mode: "quadratic", config, customRows: null, steps: generateQuadraticSteps(config) }}
          defaultTitle={
            pattern
              ? `${t(PATTERNS.find((p) => p.id === pattern)!.label)} · ${config.rounds}×`
              : `${t("quadraticBreathing")} ${config.inhaleSeconds}-${config.hold1Seconds}-${config.exhaleSeconds}-${config.hold2Seconds}`
          }
        />
      </div>

      <PresetDialogs editor={presets} />
    </div>
  );
};

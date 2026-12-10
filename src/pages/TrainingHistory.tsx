import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { AppLayout } from "@/components/layout/AppLayout";
import { t, getLocale, TranslationKey } from "@/lib/i18n";
import { useTrainingProfile, useTrainingSessions } from "@/hooks/useTrainingData";
import { pbTestSeries, weekStart, weekStreak } from "@/lib/trainingStats";
import { TrainingSessionRecord, formatTime, summariseHolds, isTableSession } from "@/types/training";
import { MODE_META } from "@/lib/trainingModes";
import { ArrowLeft, ChevronDown, Trash2 } from "lucide-react";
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
import { toast } from "sonner";

const DIFFICULTY_LABEL: Record<string, TranslationKey> = {
  easy: "difficultyEasy",
  normal: "difficultyNormal",
  hard: "difficultyHard",
};

const durationSeconds = (s: TrainingSessionRecord) =>
  s.ended_at ? Math.max(0, Math.round((new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()) / 1000)) : 0;

/** One-line outcome of a session, by mode. */
const sessionLine = (s: TrainingSessionRecord): string => {
  const stats = summariseHolds(s.rounds);
  if (s.mode === "pb_test" || s.mode === "static") {
    const parts = [formatTime(s.max_hold_seconds ?? 0)];
    if (s.first_contraction_seconds !== null) parts.push(t("firstContractionAt", { time: formatTime(s.first_contraction_seconds) }));
    return parts.join(" · ");
  }
  if (isTableSession(s.mode)) {
    const total = s.planned.filter((p) => p.phase === "hold").length;
    const parts = [t("holdsCount", { done: stats.holdsCompleted, total })];
    if (stats.maxHoldSeconds !== null) parts.push(t("maxHoldShort", { time: formatTime(stats.maxHoldSeconds) }));
    if (s.first_contraction_seconds !== null) parts.push(t("firstContractionAt", { time: formatTime(s.first_contraction_seconds) }));
    return parts.join(" · ");
  }
  return formatTime(durationSeconds(s));
};

const PbChart = ({ sessions }: { sessions: TrainingSessionRecord[] }) => {
  const series = pbTestSeries(sessions);
  if (series.length < 2) {
    return <p className="text-xs text-[hsl(var(--card-muted))]">{t("pbChartEmpty")}</p>;
  }
  const data = series.map((p) => ({
    label: new Date(p.at).toLocaleDateString(getLocale(), { day: "numeric", month: "short" }),
    seconds: p.seconds,
  }));
  // Round m:ss ticks (30 s or whole minutes), never below zero.
  const values = series.map((p) => p.seconds);
  const span = Math.max(...values) - Math.min(...values);
  const tickStep = span > 150 ? 60 : 30;
  const lo = Math.max(0, Math.floor((Math.min(...values) - 10) / tickStep) * tickStep);
  const hi = Math.ceil((Math.max(...values) + 10) / tickStep) * tickStep;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += tickStep) ticks.push(v);
  return (
    <div className="h-40 -ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="hsl(var(--card-border))" strokeDasharray="0" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "hsl(var(--card-muted))" }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tickFormatter={(v: number) => formatTime(v)}
            tick={{ fontSize: 10, fill: "hsl(var(--card-muted))" }}
            tickLine={false}
            axisLine={false}
            width={40}
            domain={[lo, hi]}
            ticks={ticks}
          />
          <Tooltip
            formatter={(v: number) => [formatTime(v), t("dryPb")]}
            contentStyle={{ borderRadius: 12, fontSize: 12 }}
            cursor={{ stroke: "hsl(var(--card-muted))", strokeWidth: 1 }}
          />
          <Line
            type="linear"
            dataKey="seconds"
            stroke="hsl(38, 92%, 55%)"
            strokeWidth={2}
            dot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))", fill: "hsl(38, 92%, 55%)" }}
            activeDot={{ r: 6 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

const SessionRow = ({ session, onDelete }: { session: TrainingSessionRecord; onDelete: () => void }) => {
  const [open, setOpen] = useState(false);
  const meta = MODE_META[session.mode] ?? MODE_META.quadratic;
  const when = new Date(session.started_at).toLocaleString(getLocale(), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="card-session !rounded-2xl !p-0 overflow-hidden">
      <button onClick={() => setOpen((v) => !v)} className="w-full p-4 flex items-start gap-3 text-left">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: `hsl(${meta.hue} / 0.2)` }}
        >
          <meta.Icon className="w-5 h-5" style={{ color: `hsl(${meta.hue})` }} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-card-foreground text-sm">{t(meta.label)}</span>
            {session.difficulty && (
              <span className="text-[10px] uppercase tracking-wider text-[hsl(var(--card-muted))]">
                {t(DIFFICULTY_LABEL[session.difficulty])}
              </span>
            )}
            {!session.completed && (
              <span className="text-[10px] rounded-full px-2 py-0.5 bg-white/10 text-[hsl(var(--card-soft))]">
                {t("sessionStopped")}
              </span>
            )}
          </div>
          <div className="text-xs text-[hsl(var(--card-muted))] capitalize">{when}</div>
          <div className="text-xs text-[hsl(var(--card-soft))] mt-1 tabular-nums">{sessionLine(session)}</div>
        </div>
        <ChevronDown className={`w-4 h-4 text-[hsl(var(--card-muted))] transition-transform mt-1 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="px-4 pb-4 border-t border-[hsl(var(--card-border))] pt-3 space-y-3">
          {session.rounds.length > 0 && session.mode !== "pb_test" && session.mode !== "static" && (
            <div className="space-y-1">
              {session.rounds.map((r, i) => (
                <div key={i} className="grid grid-cols-[28px_1fr_auto] text-xs text-[hsl(var(--card-soft))] font-mono gap-2">
                  <span className="text-[hsl(var(--card-muted))]">{r.round}</span>
                  <span className={r.endedEarly ? "text-[hsl(38,92%,60%)]" : ""}>
                    {formatTime(r.actualSeconds)}
                    {r.plannedSeconds !== null && r.endedEarly ? ` / ${formatTime(r.plannedSeconds)}` : ""}
                  </span>
                  <span className="text-[hsl(var(--card-muted))]">
                    {r.contractions.length > 0
                      ? t("contractionsShort", { first: formatTime(r.contractions[0]), count: r.contractions.length })
                      : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
          {(session.mode === "pb_test" || session.mode === "static") && session.rounds[0]?.contractions.length > 0 && (
            <div className="text-xs text-[hsl(var(--card-soft))]">
              {t("contractionsList", { list: session.rounds[0].contractions.map(formatTime).join(", ") })}
            </div>
          )}
          {session.rating && (
            <div className="text-xs text-[hsl(var(--card-soft))]">
              {t("effortTitle")} {session.rating}/5 · {t(`effort${session.rating}` as TranslationKey)}
            </div>
          )}
          {session.notes && <p className="text-xs text-[hsl(var(--card-soft))] whitespace-pre-wrap">{session.notes}</p>}
          <button onClick={onDelete} className="text-xs text-destructive flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5" /> {t("deleteSession")}
          </button>
        </div>
      )}
    </div>
  );
};

const TrainingHistory = () => {
  const navigate = useNavigate();
  const { sessions, isLoading, deleteSession } = useTrainingSessions();
  const { personalBest } = useTrainingProfile();
  const [pendingDelete, setPendingDelete] = useState<TrainingSessionRecord | null>(null);

  const weeks = useMemo(() => {
    const groups = new Map<number, TrainingSessionRecord[]>();
    for (const s of sessions) {
      const key = weekStart(new Date(s.started_at)).getTime();
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups.entries()];
  }, [sessions]);

  const last30 = sessions.filter((s) => Date.now() - new Date(s.started_at).getTime() < 30 * 86_400_000).length;
  const streak = weekStreak(sessions);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await deleteSession(pendingDelete.id);
      toast.success(t("trainingSessionDeleted"));
    } catch {
      toast.error(t("genericError"));
    }
    setPendingDelete(null);
  };

  return (
    <AppLayout>
      <header className="flex items-center gap-3 mb-5">
        <button
          onClick={() => navigate("/training")}
          className="w-9 h-9 rounded-full bg-white/80 border border-border flex items-center justify-center"
          aria-label={t("back")}
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="text-2xl font-bold text-foreground">{t("trainingHistory")}</h1>
      </header>

      <div className="grid grid-cols-3 gap-2 mb-3">
        {[
          { label: t("statLast30"), value: String(last30) },
          { label: t("statStreakWeeks"), value: String(streak) },
          { label: t("dryPb"), value: personalBest ? formatTime(personalBest) : "–" },
        ].map((s) => (
          <div key={s.label} className="card-session !rounded-xl !p-3">
            <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--card-muted))] leading-tight">{s.label}</div>
            <div className="text-xl font-bold font-mono text-card-foreground mt-1">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="card-session !rounded-2xl !p-4 mb-6">
        <div className="text-sm font-semibold text-card-foreground mb-2">{t("pbTrendTitle")}</div>
        <PbChart sessions={sessions} />
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : sessions.length === 0 ? (
        <div className="text-center py-10">
          <p className="text-sm text-muted-foreground">{t("historyEmpty")}</p>
        </div>
      ) : (
        <div className="space-y-5">
          {weeks.map(([week, list]) => (
            <section key={week}>
              <h2 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                {t("weekOf", {
                  date: new Date(week).toLocaleDateString(getLocale(), { day: "numeric", month: "short" }),
                })}
              </h2>
              <div className="space-y-2">
                {list.map((s) => (
                  <SessionRow key={s.id} session={s} onDelete={() => setPendingDelete(s)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteSession")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteSessionConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
};

export default TrainingHistory;

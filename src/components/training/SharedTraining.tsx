import { useState } from "react";
import { t, getLocale } from "@/lib/i18n";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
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
} from "@/components/ui/alert-dialog";
import { useMyGroups } from "@/hooks/useMyGroups";
import { useTrainingShare, useShareCompletions, useDeleteShare } from "@/hooks/useTrainingShares";
import { MODE_META } from "@/lib/trainingModes";
import {
  TrainingShare,
  TrainingSessionRecord,
  QuadraticConfig,
  formatTime,
  isTableMode,
  isAboveSafeShare,
  MAX_SAFE_SHARE,
} from "@/types/training";
import { TrainingStepTable } from "./TrainingStepTable";
import { ArrowLeft, Play, CheckCircle2, Trash2, AlertTriangle, Users } from "lucide-react";

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "short" });

/** Did the user complete this share (and when, most recent first)? */
const myCompletion = (shareId: string, sessions: TrainingSessionRecord[]) =>
  sessions.find((s) => s.share_id === shareId && s.completed) ?? null;

interface SharedListProps {
  shares: TrainingShare[];
  sessions: TrainingSessionRecord[];
  onOpen: (id: string) => void;
}

/** "Shared in your groups" on the training home. */
export const SharedTrainingList = ({ shares, sessions, onOpen }: SharedListProps) => {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  if (shares.length === 0) return null;
  const visible = expanded ? shares : shares.slice(0, 3);

  return (
    <section className="mt-6">
      <h2 className="text-sm text-muted-foreground mb-3 flex items-center gap-1.5">
        <Users className="w-4 h-4" /> {t("sharedInYourGroups")}
      </h2>
      <div className="flex flex-col gap-2">
        {visible.map((s) => {
          const meta = MODE_META[s.mode] ?? MODE_META.co2;
          const done = myCompletion(s.id, sessions);
          return (
            <button
              key={s.id}
              onClick={() => onOpen(s.id)}
              className="card-session !rounded-2xl !p-4 text-left flex items-center gap-3"
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: `hsl(${meta.hue} / 0.2)` }}
              >
                <meta.Icon className="w-5 h-5" style={{ color: `hsl(${meta.hue})` }} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm text-card-foreground truncate">{s.title}</div>
                <div className="text-xs text-[hsl(var(--card-muted))] truncate">
                  {s.author_id === user?.id ? t("you") : s.author_name ?? t("nSomeone")} · {s.group_name} · {shortDate(s.created_at)}
                </div>
              </div>
              {done && <CheckCircle2 className="w-5 h-5 text-[hsl(142,71%,45%)] shrink-0" aria-label={t("sharedDoneByYou")} />}
            </button>
          );
        })}
      </div>
      {shares.length > 3 && (
        <button onClick={() => setExpanded((v) => !v)} className="text-xs text-primary font-medium mt-2">
          {expanded ? t("showLess") : t("showAllCount", { count: shares.length })}
        </button>
      )}
    </section>
  );
};

interface SharedViewProps {
  shareId: string;
  sessions: TrainingSessionRecord[];
  personalBest: number | null;
  onStart: (share: TrainingShare) => void;
  onBack: () => void;
}

/** One shared table: what it is, who shared it, start it; the author also sees who did it. */
export const SharedTrainingView = ({ shareId, sessions, personalBest, onStart, onBack }: SharedViewProps) => {
  const { user } = useAuth();
  const { data: share, isLoading } = useTrainingShare(shareId);
  const { groups } = useMyGroups();
  const isAuthor = !!share && share.author_id === user?.id;
  const { data: completions = [], isLoading: loadingCompletions } = useShareCompletions(shareId, isAuthor);
  const del = useDeleteShare();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const back = (
    <button onClick={onBack} className="flex items-center gap-2 text-[hsl(var(--muted))] text-sm">
      <ArrowLeft className="w-4 h-4" /> {t("back")}
    </button>
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      </div>
    );
  }
  if (!share) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p className="text-sm text-muted-foreground">{t("sharedNotAvailable")}</p>
      </div>
    );
  }

  const meta = MODE_META[share.mode] ?? MODE_META.co2;
  const role = groups.find((g) => g.id === share.group_id)?.role;
  const canDelete = isAuthor || role === "owner" || role === "admin";
  const done = myCompletion(share.id, sessions);
  const table = isTableMode(share.mode);
  const rows = table
    ? share.steps.reduce<{ breathe: number; hold: number }[]>((acc, s, i, all) => {
        if (s.phase === "breathe" && all[i + 1]?.phase === "hold") acc.push({ breathe: s.durationSeconds, hold: all[i + 1].durationSeconds });
        return acc;
      }, [])
    : [];
  const tooHard = table && isTableMode(share.mode) && isAboveSafeShare(share.mode, rows, personalBest);
  const total = share.steps.reduce((a, s) => a + s.durationSeconds, 0);
  const q = share.config as QuadraticConfig;

  const remove = async () => {
    try {
      await del.mutateAsync(share.id);
      toast.success(t("sharedDeleted"));
      onBack();
    } catch {
      toast.error(t("genericError"));
    }
  };

  return (
    <div className="flex flex-col gap-5 pb-6">
      {back}

      <div className="flex items-start gap-3">
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: `hsl(${meta.hue} / 0.2)` }}
        >
          <meta.Icon className="w-6 h-6" style={{ color: `hsl(${meta.hue})` }} />
        </div>
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-foreground leading-tight">{share.title}</h2>
          <p className="text-xs text-muted-foreground mt-1">
            {t(meta.label)} · {isAuthor ? t("sharedByYou") : t("sharedBy", { name: share.author_name ?? t("nSomeone") })} ·{" "}
            {share.group_name} · {shortDate(share.created_at)}
          </p>
        </div>
      </div>

      {share.note && (
        <div className="rounded-xl bg-secondary/60 border border-border p-3 text-sm text-foreground/80 whitespace-pre-wrap">
          {share.note}
        </div>
      )}

      {table ? (
        <TrainingStepTable steps={share.steps} currentStepIndex={-1} isRunning={false} />
      ) : (
        <div className="card-session !rounded-xl !p-4 text-center">
          <div className="text-lg font-bold font-mono text-card-foreground">
            {q.inhaleSeconds}-{q.hold1Seconds}-{q.exhaleSeconds}-{q.hold2Seconds}
          </div>
          <div className="text-xs text-[hsl(var(--card-muted))] mt-1">
            {t("inhale")} · {t("hold")} · {t("exhale")} · {t("hold")} — {q.rounds} {t("rounds").toLowerCase()}
          </div>
        </div>
      )}
      <div className="text-xs text-muted-foreground text-center -mt-2">
        {t("totalTime")}: {formatTime(total)}
      </div>

      {tooHard && (
        <div className="rounded-xl border border-[hsl(38,92%,50%)]/40 bg-[hsl(38,92%,50%)]/10 p-3 flex gap-2">
          <AlertTriangle className="w-4 h-4 text-[hsl(38,92%,45%)] shrink-0 mt-0.5" />
          <p className="text-xs text-foreground/80">
            {t("sharedTooHard", { pct: Math.round(MAX_SAFE_SHARE[share.mode as keyof typeof MAX_SAFE_SHARE] * 100) })}
          </p>
        </div>
      )}

      {done && (
        <div className="text-sm text-[hsl(142,71%,40%)] flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" /> {t("sharedDoneOn", { date: shortDate(done.started_at) })}
        </div>
      )}

      <Button variant="primaryGradient" size="lg" className="rounded-full" onClick={() => onStart(share)}>
        <Play className="w-4 h-4" />
        {t("startTraining")}
      </Button>

      {isAuthor && (
        <div className="card-session !rounded-2xl !p-4">
          <div className="text-sm font-semibold text-card-foreground mb-2">{t("sharedCompletedBy")}</div>
          {loadingCompletions ? (
            <p className="text-xs text-[hsl(var(--card-muted))]">{t("loading")}</p>
          ) : completions.length === 0 ? (
            <p className="text-xs text-[hsl(var(--card-muted))]">{t("sharedNobodyYet")}</p>
          ) : (
            <ul className="space-y-1.5">
              {completions.map((c) => (
                <li key={c.user_id} className="flex items-center justify-between text-sm text-[hsl(var(--card-soft))]">
                  <span className="truncate">{c.user_id === user?.id ? t("you") : c.name ?? t("nSomeone")}</span>
                  <span className="text-xs text-[hsl(var(--card-muted))] shrink-0 ml-2">
                    {c.completed_count > 1 ? `${c.completed_count}× · ` : ""}
                    {shortDate(c.last_completed_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-[hsl(var(--card-muted))] mt-3">{t("sharedPrivacyNote")}</p>
        </div>
      )}

      {canDelete && (
        <button onClick={() => setConfirmDelete(true)} className="text-xs text-destructive flex items-center gap-1.5 self-start">
          <Trash2 className="w-3.5 h-3.5" /> {t("sharedDelete")}
        </button>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("sharedDelete")}</AlertDialogTitle>
            <AlertDialogDescription>{t("sharedDeleteConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={remove} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

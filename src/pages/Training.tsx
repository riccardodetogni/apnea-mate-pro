import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { t } from "@/lib/i18n";
import { useAuth } from "@/contexts/AuthContext";
import { getLocalTrainingConsent, setLocalTrainingConsent } from "@/lib/trainingPrefs";
import { todayWarning, sessionsThisWeek, weekStreak } from "@/lib/trainingStats";
import { useTrainingProfile, useTrainingSessions } from "@/hooks/useTrainingData";
import { usePersonalBests } from "@/hooks/usePersonalBests";
import { ArrowLeft, History, ChevronRight, AlertTriangle, Layers } from "lucide-react";
import { MODE_META, ModeMeta } from "@/lib/trainingModes";
import {
  TrainingMode,
  TableKind,
  Difficulty,
  QuadraticConfig as QConfig,
  TrainingStep,
  SessionResult,
  generateQuadraticSteps,
  isTableMode,
} from "@/types/training";
import { TableConfig } from "@/components/training/TableConfig";
import { QuadraticConfig } from "@/components/training/QuadraticConfig";
import { TrainingTimer } from "@/components/training/TrainingTimer";
import { TrainingConsentDialog } from "@/components/training/TrainingConsentDialog";
import { TrainingSummary } from "@/components/training/TrainingSummary";
import { PersonalBestCard } from "@/components/training/PersonalBestCard";
import { PbTest } from "@/components/training/PbTest";
import { WonkaTable } from "@/components/training/WonkaTable";
import { SharedTrainingList, SharedTrainingView } from "@/components/training/SharedTraining";
import { useTrainingShares } from "@/hooks/useTrainingShares";

type Screen =
  | "home"
  | "more-tables"
  | "table"
  | "quadratic-config"
  | "timer"
  | "pb-test"
  | "static"
  | "wonka"
  | "shared"
  | "summary";

const ModeCard = ({ meta, onClick, title, desc }: { meta: ModeMeta; onClick: () => void; title?: string; desc?: string }) => (
  <button onClick={onClick} className="card-session !rounded-2xl !p-5 text-left">
    <div className="flex items-start gap-4">
      <div
        className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: `hsl(${meta.hue} / 0.2)` }}
      >
        <meta.Icon className="w-6 h-6" style={{ color: `hsl(${meta.hue})` }} />
      </div>
      <div>
        <h3 className="font-semibold text-card-foreground text-base">{title ?? t(meta.label)}</h3>
        <p className="text-sm text-[hsl(var(--card-muted))] mt-0.5">{desc ?? t(meta.desc)}</p>
      </div>
    </div>
  </button>
);

const MORE_TABLES: (TableKind | "wonka")[] = ["mix", "one_breath", "walk", "wonka"];

const Training = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [screen, setScreen] = useState<Screen>("home");
  const [tableKind, setTableKind] = useState<TableKind>("co2");
  /** Where "back" from a table setup goes. */
  const [tableOrigin, setTableOrigin] = useState<"home" | "more-tables">("home");
  const [run, setRun] = useState<{
    mode: TrainingMode;
    steps: TrainingStep[];
    difficulty: Difficulty | null;
    shareId: string | null;
  } | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: shares = [] } = useTrainingShares();

  // Deep link from a "training shared" notification: /training?share=<id>
  useEffect(() => {
    const id = searchParams.get("share");
    if (!id) return;
    setSharedId(id);
    setScreen("shared");
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [result, setResult] = useState<SessionResult | null>(null);

  const training = useTrainingProfile();
  const { sessions } = useTrainingSessions();
  const { personalBests } = usePersonalBests(user?.id);

  // Consent: this user's device copy first (instant, offline), the account's
  // copy second, so accepting once covers every device the user signs in on.
  const userId = user?.id ?? null;
  // Read synchronously (no effect) so the dialog never flashes for a user who accepted.
  const [consentVersion, setConsentVersion] = useState(0);
  const localConsent = useMemo(
    () => (userId ? getLocalTrainingConsent(userId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, consentVersion],
  );
  const setLocalConsent = () => setConsentVersion((v) => v + 1);
  const dbConsent = training.profile?.disclaimer_accepted_at ?? null;
  useEffect(() => {
    if (!userId || training.isLoading) return;
    if (dbConsent && !localConsent) {
      setLocalTrainingConsent(userId, dbConsent);
      setLocalConsent();
    } else if (localConsent && !dbConsent) {
      // This same user accepted on this device before the account copy existed.
      training.acceptDisclaimer(localConsent).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbConsent, localConsent, training.isLoading, userId]);
  const needsConsent = !!userId && !localConsent && !dbConsent && !training.isLoading;

  const acceptConsent = () => {
    if (!userId) return;
    const now = new Date().toISOString();
    setLocalTrainingConsent(userId, now);
    setLocalConsent();
    training.acceptDisclaimer(now).catch(() => undefined);
  };

  const warning = todayWarning(sessions);
  const pb = training.personalBest;

  const startTimer = (
    mode: TrainingMode,
    steps: TrainingStep[],
    difficulty: Difficulty | null = null,
    shareId: string | null = null,
  ) => {
    setRun({ mode, steps, difficulty, shareId });
    setScreen("timer");
  };

  const handleDone = (r: SessionResult | null) => {
    setRun(null);
    if (r) {
      setResult(r);
      setScreen("summary");
    } else {
      setScreen("home");
    }
    window.scrollTo(0, 0);
  };

  const openTable = (kind: TableKind, origin: "home" | "more-tables") => {
    setTableKind(kind);
    setTableOrigin(origin);
    setScreen("table");
    window.scrollTo(0, 0);
  };

  const fullScreen = ["timer", "pb-test", "static", "wonka", "summary"].includes(screen);
  const thisWeek = sessionsThisWeek(sessions);
  const streak = weekStreak(sessions);

  return (
    <AppLayout hideNav={fullScreen}>
      <TrainingConsentDialog open={needsConsent} onAccept={acceptConsent} onDecline={() => navigate("/tools")} />

      {screen === "home" && (
        <>
          <header className="flex items-center gap-3 mb-5">
            <button
              onClick={() => navigate("/tools")}
              className="w-9 h-9 rounded-full bg-white/80 border border-border flex items-center justify-center"
              aria-label={t("back")}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h1 className="text-2xl font-bold text-foreground flex-1 min-w-0">{t("myTraining")}</h1>
            <button
              onClick={() => navigate("/training/history")}
              className="w-9 h-9 rounded-full bg-white/80 border border-border flex items-center justify-center"
              aria-label={t("trainingHistory")}
            >
              <History className="w-4 h-4" />
            </button>
          </header>

          <div className="flex flex-col gap-3">
            <PersonalBestCard
              personalBest={pb}
              personalBestAt={training.personalBestAt}
              profileStatic={personalBests?.max_static_sta ?? null}
              onMeasure={() => setScreen("pb-test")}
              onSave={async (s) => {
                await training.setPersonalBest(s);
              }}
            />

            <button
              onClick={() => navigate("/training/history")}
              className="rounded-2xl border border-border bg-secondary/50 px-4 py-3 flex items-center gap-3 text-left"
            >
              <div className="flex-1 min-w-0 text-sm text-foreground">
                <span className="font-semibold">{t("weekSessions", { count: thisWeek })}</span>
                {streak > 1 && <span className="text-muted-foreground"> · {t("weekStreak", { count: streak })}</span>}
              </div>
              <span className="text-xs text-primary font-medium">{t("trainingHistory")}</span>
              <ChevronRight className="w-4 h-4 text-primary" />
            </button>

            {warning && (
              <div className="rounded-xl border border-[hsl(38,92%,50%)]/40 bg-[hsl(38,92%,50%)]/10 p-3 flex gap-2">
                <AlertTriangle className="w-4 h-4 text-[hsl(38,92%,45%)] shrink-0 mt-0.5" />
                <p className="text-xs text-foreground/80">
                  {t(warning === "max" ? "warnMaxTodayBeforeTable" : "warnTableToday")}
                </p>
              </div>
            )}
          </div>

          <SharedTrainingList
            shares={shares}
            sessions={sessions}
            onOpen={(id) => {
              setSharedId(id);
              setScreen("shared");
              window.scrollTo(0, 0);
            }}
          />

          <p className="text-sm text-muted-foreground mt-6 mb-3">{t("selectMode")}</p>

          <div className="flex flex-col gap-3">
            <ModeCard meta={MODE_META.co2} onClick={() => openTable("co2", "home")} />
            <ModeCard meta={MODE_META.o2} onClick={() => openTable("o2", "home")} />
            <ModeCard
              meta={{ ...MODE_META.mix, Icon: Layers }}
              title={t("moreTables")}
              desc={t("moreTablesDesc")}
              onClick={() => setScreen("more-tables")}
            />
            <ModeCard meta={MODE_META.quadratic} onClick={() => setScreen("quadratic-config")} />
            <ModeCard meta={MODE_META.static} onClick={() => setScreen("static")} />
          </div>
        </>
      )}

      {screen === "more-tables" && (
        <div className="flex flex-col gap-3">
          <button onClick={() => setScreen("home")} className="flex items-center gap-2 text-[hsl(var(--muted))] text-sm mb-2">
            <ArrowLeft className="w-4 h-4" /> {t("back")}
          </button>
          <h2 className="text-xl font-bold text-foreground mb-1">{t("moreTables")}</h2>
          {MORE_TABLES.map((kind) => (
            <ModeCard
              key={kind}
              meta={MODE_META[kind]}
              onClick={() => (kind === "wonka" ? setScreen("wonka") : openTable(kind, "more-tables"))}
            />
          ))}
        </div>
      )}

      {screen === "table" && (
        <TableConfig
          key={tableKind}
          kind={tableKind}
          personalBest={pb}
          todayWarning={warning}
          onStart={(steps, difficulty) => startTimer(tableKind, steps, difficulty)}
          onBack={() => setScreen(tableOrigin)}
          onMeasurePb={() => setScreen("pb-test")}
        />
      )}

      {screen === "quadratic-config" && (
        <QuadraticConfig
          onStart={(config: QConfig) => startTimer("quadratic", generateQuadraticSteps(config))}
          onBack={() => setScreen("home")}
        />
      )}

      {screen === "timer" && run && (
        <TrainingTimer
          steps={run.steps}
          mode={run.mode}
          personalBestSeconds={isTableMode(run.mode) ? pb : null}
          difficulty={run.difficulty}
          shareId={run.shareId}
          onDone={handleDone}
        />
      )}

      {screen === "pb-test" && <PbTest personalBest={pb} tableToday={warning === "table"} onDone={handleDone} />}

      {screen === "static" && (
        <PbTest variant="static" personalBest={pb} tableToday={false} onDone={handleDone} />
      )}

      {screen === "shared" && sharedId && (
        <SharedTrainingView
          shareId={sharedId}
          sessions={sessions}
          personalBest={pb}
          onStart={(share) => startTimer(share.mode, share.steps, null, share.id)}
          onBack={() => setScreen("home")}
        />
      )}

      {screen === "wonka" && <WonkaTable tableToday={warning !== null} onBack={() => setScreen("more-tables")} onDone={handleDone} />}

      {screen === "summary" && result && (
        <TrainingSummary
          result={result}
          personalBest={pb}
          setPersonalBest={async (s) => {
            await training.setPersonalBest(s);
          }}
          onClose={() => {
            setResult(null);
            setScreen("home");
          }}
        />
      )}
    </AppLayout>
  );
};

export default Training;

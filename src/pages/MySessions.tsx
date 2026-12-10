import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useMyParticipations, MyCreatedSession } from "@/hooks/useMyParticipations";
import { useMyEventsAndCourses } from "@/hooks/useMyEventsAndCourses";
import { useSessions } from "@/hooks/useSessions";
import { t, mapSessionType, getLocale } from "@/lib/i18n";
import { fullName } from "@/lib/format";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SessionCalendar, CalendarSession } from "@/components/sessions/SessionCalendar";
import {
  ChevronLeft,
  Calendar,
  CalendarDays,
  List,
  Clock,
  MapPin,
  Check,
  Loader2,
  Plus,
  Crown,
  Bell,
} from "lucide-react";

const formatDate = (dateTime: string): string => {
  const date = new Date(dateTime);
  const options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  };
  return date.toLocaleDateString(getLocale(), options);
};

const MySessions = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const { 
    pendingParticipations, 
    confirmedParticipations, 
    createdWithPendingRequests,
    createdWithoutPendingRequests,
    loading, 
    cancelParticipation 
  } = useMyParticipations();
  const { data: myActivities = [] } = useMyEventsAndCourses();
  const {
    rawSessions: availableRawSessions,
    hasMore: hasMoreAvailable,
    loadAll: loadAllAvailable,
  } = useSessions({ excludeJoined: true });

  // The calendar needs every upcoming session, not just the first page
  useEffect(() => {
    if (hasMoreAvailable) loadAllAvailable();
  }, [hasMoreAvailable, loadAllAvailable]);

  // Build calendar sessions from all sources
  const calendarSessions: CalendarSession[] = [
    ...confirmedParticipations.map(p => ({
      id: p.session.id, title: p.session.title, date_time: p.session.date_time,
      status: "confirmed" as const, spotName: p.session.spot?.name,
      sessionType: p.session.session_type, durationMinutes: p.session.duration_minutes,
    })),
    ...pendingParticipations.map(p => ({
      id: p.session.id, title: p.session.title, date_time: p.session.date_time,
      status: "pending" as const, spotName: p.session.spot?.name,
      sessionType: p.session.session_type, durationMinutes: p.session.duration_minutes,
    })),
    ...[...createdWithPendingRequests, ...createdWithoutPendingRequests].map(s => ({
      id: s.id, title: s.title, date_time: s.date_time,
      status: "created" as const, spotName: s.spot?.name,
      sessionType: s.session_type, durationMinutes: s.duration_minutes,
    })),
    ...(availableRawSessions || []).map(s => ({
      id: s.id, title: s.title, date_time: s.date_time,
      status: "available" as const, spotName: s.spot?.name,
      sessionType: s.session_type, durationMinutes: s.duration_minutes,
    })),
  ];


  const SessionCard = ({ participation, isPending }: { participation: any; isPending: boolean }) => {
    const session = participation.session;
    if (!session) return null;

    return (
      <button
        onClick={() => navigate(`/sessions/${session.id}`, { state: { from: '/my-sessions' } })}
        className="card-session w-full p-4 text-left hover:border-primary/30 transition-colors cursor-pointer"
      >
        <div className="flex items-start justify-between mb-2">
          <div className="flex-1">
            <h3 className="font-semibold text-card-foreground">{session.title}</h3>
            {session.spot && (
              <p className="text-sm text-[hsl(var(--card-muted))] flex items-center gap-1 mt-0.5">
                <MapPin className="w-3 h-3" />
                {session.spot.name}
              </p>
            )}
          </div>
          <Badge variant={isPending ? "outline" : "default"} className={isPending ? "bg-warning/10 text-warning border-warning/30" : "bg-success/10 text-success border-success/30"}>
            {isPending ? t("waitingBadge") : t("confirmedBadge")}
          </Badge>
        </div>

        <div className="flex items-center gap-4 text-sm text-[hsl(var(--card-muted))]">
          <span className="flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            {formatDate(session.date_time)}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {session.duration_minutes}min
          </span>
        </div>

        <div className="flex items-center justify-between mt-3 pt-3 border-t border-[hsl(var(--card-border))]">
          <span className="text-xs text-[hsl(var(--card-muted))]">
            {mapSessionType(session.session_type)} · {participation.confirmed_count}/{session.max_participants} {t("participantsLabel")}
          </span>
          <span className="text-xs text-[hsl(var(--card-muted))]">
            {t("organizerLabel")}: {fullName(session.creator, "—")}
          </span>
        </div>
      </button>
    );
  };

  const CreatedSessionCard = ({ session }: { session: MyCreatedSession }) => {
    return (
      <button
        onClick={() => navigate(`/sessions/${session.id}`, { state: { from: '/my-sessions' } })}
        className="card-session w-full p-4 text-left hover:border-primary/30 transition-colors cursor-pointer"
      >
        <div className="flex items-start justify-between mb-2">
          <div className="flex-1">
            <h3 className="font-semibold text-card-foreground">{session.title}</h3>
            {session.spot && (
              <p className="text-sm text-[hsl(var(--card-muted))] flex items-center gap-1 mt-0.5">
                <MapPin className="w-3 h-3" />
                {session.spot.name}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {session.pending_count > 0 && (
              <Badge variant="outline" className="bg-warning/10 text-warning border-warning/30">
                <Bell className="w-3 h-3 mr-1" />
                {session.pending_count}
              </Badge>
            )}
            <Badge variant="outline" className="bg-[hsl(var(--badge-blue-bg))] text-[hsl(var(--card-foreground))] border-primary/30">
              <Crown className="w-3 h-3 mr-1" />
              {t("createdByYouBadge")}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-4 text-sm text-[hsl(var(--card-muted))]">
          <span className="flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            {formatDate(session.date_time)}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {session.duration_minutes}min
          </span>
        </div>

        <div className="flex items-center justify-between mt-3 pt-3 border-t border-[hsl(var(--card-border))]">
          <span className="text-xs text-[hsl(var(--card-muted))]">
            {mapSessionType(session.session_type)} · {session.confirmed_count}/{session.max_participants} {t("confirmedBadge")}
          </span>
          {session.pending_count > 0 && (
            <span className="text-xs text-warning font-medium">
              {session.pending_count} {t("requestsWaiting")}
            </span>
          )}
        </div>
      </button>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <header className="sticky top-0 bg-background/80 backdrop-blur-sm border-b px-4 pb-3 flex items-center gap-3 z-10 safe-area-top">
          <button aria-label={t("back")} onClick={() => navigate("/community")} className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center">
            <ChevronLeft className="w-5 h-5 text-foreground" />
          </button>
          <h1 className="font-semibold text-lg">{t("mySessions")}</h1>
        </header>
        <div className="px-4 py-6 max-w-[430px] mx-auto space-y-3">
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  const hasAny = pendingParticipations.length > 0 || 
                 confirmedParticipations.length > 0 ||
                 myActivities.length > 0 ||
                 createdWithPendingRequests.length > 0 ||
                 createdWithoutPendingRequests.length > 0;

  return (
    <div className="min-h-screen bg-background pb-6">
      {/* Header */}
      <header className="sticky top-0 bg-background/80 backdrop-blur-sm border-b px-4 pb-3 flex items-center gap-3 z-10 safe-area-top">
          <button aria-label={t("back")} onClick={() => navigate("/community")} className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center">
            <ChevronLeft className="w-5 h-5 text-foreground" />
        </button>
        <h1 className="font-semibold text-lg flex-1">{t("mySessions")}</h1>
        <div className="flex gap-1">
          <button
            aria-label={t("listView")}
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${viewMode === "list" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
          >
            <List className="w-4.5 h-4.5" />
          </button>
          <button
            aria-label={t("calendarView")}
            aria-pressed={viewMode === "calendar"}
            onClick={() => setViewMode("calendar")}
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${viewMode === "calendar" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
          >
            <CalendarDays className="w-4.5 h-4.5" />
          </button>
        </div>
      </header>

      <div className="px-4 py-6 max-w-[430px] mx-auto">
        {!hasAny ? (
          <div className="text-center py-12">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
              <Calendar className="w-8 h-8 text-primary" />
            </div>
            <h3 className="font-semibold text-foreground mb-2">{t("noSessions")}</h3>
            <p className="text-sm text-muted mb-6">
              {t("noSessionsDesc")}
            </p>
            <Button variant="primaryGradient" onClick={() => navigate("/community")}>
              {t("exploreSessions")}
            </Button>
          </div>
        ) : viewMode === "calendar" ? (
          <SessionCalendar sessions={calendarSessions} navigateFrom="/my-sessions" />
        ) : (
          <div className="space-y-6">
            {/* Created sessions with pending requests (priority) */}
            {createdWithPendingRequests.length > 0 && (
              <div>
                <h2 className="text-sm font-medium text-muted mb-3 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-warning" />
                  {t("pendingRequestsSection")} ({createdWithPendingRequests.reduce((acc, s) => acc + s.pending_count, 0)})
                </h2>
                <div className="space-y-3">
                  {createdWithPendingRequests.map(s => (
                    <CreatedSessionCard key={s.id} session={s} />
                  ))}
                </div>
              </div>
            )}

            {/* Pending participations */}
            {pendingParticipations.length > 0 && (
              <div>
                <h2 className="text-sm font-medium text-muted mb-3 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t("waitingApprovalSection")} ({pendingParticipations.length})
                </h2>
                <div className="space-y-3">
                  {pendingParticipations.map(p => (
                    <SessionCard key={p.id} participation={p} isPending={true} />
                  ))}
                </div>
              </div>
            )}

            {/* Confirmed participations */}
            {confirmedParticipations.length > 0 && (
              <div>
                <h2 className="text-sm font-medium text-muted mb-3 flex items-center gap-2">
                  <Check className="w-4 h-4 text-success" />
                  {t("confirmedSection")} ({confirmedParticipations.length})
                </h2>
                <div className="space-y-3">
                  {confirmedParticipations.map(p => (
                    <SessionCard key={p.id} participation={p} isPending={false} />
                  ))}
                </div>
              </div>
            )}

            {/* Events and courses */}
            {myActivities.length > 0 && (
              <div>
                <h2 className="text-sm font-medium text-muted mb-3 flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-primary" />
                  {t("myEventsCoursesSection")} ({myActivities.length})
                </h2>
                <div className="space-y-3">
                  {myActivities.map((a) => (
                    <button
                      key={`${a.kind}:${a.id}`}
                      onClick={() => navigate(`/${a.kind === "event" ? "events" : "courses"}/${a.id}`, { state: { from: "/my-sessions" } })}
                      className="card-session w-full p-4 text-left hover:border-primary/30 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] uppercase tracking-wide text-[hsl(var(--card-muted))]">
                            {a.kind === "event" ? t("eventLabel") : t("courseLabel")}
                          </p>
                          <h3 className="font-semibold text-card-foreground truncate">{a.title}</h3>
                          <p className="text-sm text-[hsl(var(--card-muted))] mt-0.5">
                            {new Date(`${a.start_date}T12:00:00`).toLocaleDateString(getLocale(), { day: "numeric", month: "short" })}
                            {a.end_date !== a.start_date &&
                              ` – ${new Date(`${a.end_date}T12:00:00`).toLocaleDateString(getLocale(), { day: "numeric", month: "short", year: "numeric" })}`}
                            {a.location ? ` · ${a.location}` : ""}
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold px-2 py-1 rounded-full bg-primary/10 text-primary shrink-0">
                          {a.role === "organizer" ? t("organizerLabel") : a.role === "pending" ? t("waitingBadge") : t("confirmedBadge")}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Created sessions without pending requests */}
            {createdWithoutPendingRequests.length > 0 && (
              <div>
                <h2 className="text-sm font-medium text-muted mb-3 flex items-center gap-2">
                  <Crown className="w-4 h-4 text-primary" />
                  {t("createdByYouSection")} ({createdWithoutPendingRequests.length})
                </h2>
                <div className="space-y-3">
                  {createdWithoutPendingRequests.map(s => (
                    <CreatedSessionCard key={s.id} session={s} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MySessions;
import { useState } from "react";
import { ReportContentButton } from "@/components/safety/ReportContentButton";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { useSpotDetails } from "@/hooks/useSpotDetails";
import { useSpotFavorites } from "@/hooks/useSpotFavorites";
import { useAuth } from "@/contexts/AuthContext";
import { useCommunityContext } from "@/hooks/useCommunityContext";
import { supabase } from "@/integrations/supabase/client";
import { createNotification } from "@/lib/notifications";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SpotMiniMap } from "@/components/spots/SpotMiniMap";
import { SafetyWarningModal } from "@/components/community/SafetyWarningModal";
import { t } from "@/lib/i18n";
import { refreshData } from "@/lib/refreshData";
import { ArrowLeft, Heart, Navigation, MapPin, Waves, Calendar, Users, Clock, Check, Loader2, Pencil, Plus } from "lucide-react";
import { useProfile } from "@/hooks/useProfile";
import { BrandIcon } from "@/components/brand/BrandIcon";
import { toast } from "sonner";
import { format, isToday, isTomorrow } from "date-fns";
import { dateFnsLocale } from "@/lib/dateLocale";
import { environmentLabel } from "@/lib/spotEnvironment";

const environmentIcons: Record<string, string> = {
  sea: "🌊",
  lake: "🏞️",
  pool: "🏊",
  deep_pool: "🏊‍♂️",
};

const SpotDetails = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const backPath = (location.state as { from?: string })?.from || "/spots";
  const { user } = useAuth();
  const { canJoinSession, isCertified } = useCommunityContext();
  const { isAdmin } = useProfile();
  const { spot, sessions, loading, error, refetch } = useSpotDetails(id);
  const { isFavorite, toggleFavorite } = useSpotFavorites();

  const [joiningSessionId, setJoiningSessionId] = useState<string | null>(null);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [pendingJoinSession, setPendingJoinSession] = useState<{ id: string; level: string; title: string; creator_id: string } | null>(null);

  const handleFavoriteToggle = () => {
    if (!user) {
      toast.error(t("mapFavoritesLogin"));
      return;
    }
    if (spot) {
      const wasFavorite = isFavorite(spot.id);
      toggleFavorite(spot.id);
      toast.success(wasFavorite ? t("mapFavoriteRemoved") : t("mapFavoriteAdded"));
    }
  };

  const getDirectionsUrl = () => {
    if (spot?.latitude && spot?.longitude) {
      return `https://www.google.com/maps/dir/?api=1&destination=${spot.latitude},${spot.longitude}`;
    }
    return null;
  };

  const handleJoinClick = (session: { id: string; level: string; title: string; creator_id: string }) => {
    if (!user) {
      toast.error(t("mustLoginToJoin"));
      return;
    }
    setPendingJoinSession(session);
    setSafetyModalOpen(true);
  };

  const confirmJoin = async () => {
    if (!pendingJoinSession || !user) return;

    setJoiningSessionId(pendingJoinSession.id);
    setSafetyModalOpen(false);

    const { error: joinError } = await supabase.rpc("rejoin_session", {
      _session_id: pendingJoinSession.id,
    });

    if (joinError) {
      if (joinError.message?.includes("duplicate")) {
        toast.error(t("alreadyJoinedDesc"));
      } else if (joinError.message?.includes("session_full")) {
        toast.error(t("sessionFullDesc"));
      } else {
        toast.error(t("cannotJoinSession"));
      }
    } else {
      const isCreator = pendingJoinSession.creator_id === user.id;

      if (isCreator) {
        await supabase
          .from("session_participants")
          .update({ status: "confirmed" })
          .eq("session_id", pendingJoinSession.id)
          .eq("user_id", user.id);

        toast.success(t("youJoined"), { description: t("youJoinedDesc") });
      } else {
        toast.success(t("requestSent"), { description: t("requestSentDesc") });
        // Show the pending state now; the notifications below take a few round trips.
        refetch();

        const { data: userProfile } = await supabase
          .from("profiles")
          .select("name")
          .eq("user_id", user.id)
          .single();

        await createNotification({
          userId: pendingJoinSession.creator_id,
          type: "session_join_request",
          title: t("nJoinRequestTitle"),
          message: t("nJoinRequestMsg", { name: userProfile?.name || t("nSomeone"), title: pendingJoinSession.title }),
          metadata: {
            session_id: pendingJoinSession.id,
            session_title: pendingJoinSession.title,
            user_id: user.id,
            user_name: userProfile?.name || undefined,
          },
        });

        try {
          await supabase.functions.invoke("send-session-notification", {
            body: {
              type: "join_request",
              sessionId: pendingJoinSession.id,
              participantUserId: user.id,
            },
          });
        } catch (e) {
          console.error("Failed to send notification:", e);
        }
      }

      void refreshData("sessions");
      refetch();
    }

    setJoiningSessionId(null);
    setPendingJoinSession(null);
  };

  const formatSessionDate = (dateStr: string) => {
    const date = new Date(dateStr);
    if (isToday(date)) return `${t("today")}, ${format(date, "HH:mm")}`;
    if (isTomorrow(date)) return `${t("tomorrow")}, ${format(date, "HH:mm")}`;
    return format(date, "EEE d MMM, HH:mm", { locale: dateFnsLocale() });
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Skeleton className="w-10 h-10 rounded-full" />
            <Skeleton className="h-6 w-48" />
          </div>
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      </AppLayout>
    );
  }

  if (error || !spot) {
    return (
      <AppLayout>
        <div className="text-center py-12">
          <p className="text-muted">{t("error")}</p>
          <Button variant="outline" onClick={() => navigate("/spots")} className="mt-4">
            {t("back")}
          </Button>
        </div>
      </AppLayout>
    );
  }

  const spotIsFavorite = isFavorite(spot.id);

  return (
    <AppLayout>
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <button aria-label={t("back")}
          onClick={() => navigate(backPath)}
          className="w-10 h-10 rounded-full bg-muted/30 flex items-center justify-center hover:bg-muted/50 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-foreground" />
        </button>
        <h1 className="text-lg font-semibold text-foreground flex-1 truncate">
          {t("spotDetails")}
        </h1>
        <ReportContentButton
          targetType="spot"
          targetId={spot.id}
          ownerId={spot.created_by}
          className="bg-muted/30 border-0 hover:bg-muted/50"
        />
        {(spot.created_by === user?.id || isAdmin) && (
          <button
            onClick={() => navigate(`/spots/${spot.id}/edit`)}
            className="w-10 h-10 rounded-full bg-muted/30 flex items-center justify-center hover:bg-muted/50 transition-colors"
            aria-label={t("editSpot")}
          >
            <Pencil className="w-4 h-4 text-foreground" />
          </button>
        )}
      </div>

      {/* Cover image */}
      {spot.cover_image_url && (
        <div className="rounded-2xl overflow-hidden mb-4 aspect-[16/9] bg-card">
          <img src={spot.cover_image_url} alt={spot.name} className="w-full h-full object-cover" />
        </div>
      )}

      {/* Hero section */}
      <div className="card-session !rounded-2xl !p-0 mb-4">
        <div className="relative z-[1] p-5 flex items-start gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[hsl(var(--badge-blue-bg))] flex items-center justify-center text-3xl overflow-hidden shrink-0">
            {spot.cover_image_url ? (
              <img src={spot.cover_image_url} alt="" className="w-full h-full object-cover" />
            ) : (
              environmentIcons[spot.environment_type] ?? <BrandIcon name="spot" variant="color" size={32} />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-bold text-card-foreground mb-1">{spot.name}</h2>
            <div className="flex items-center gap-1.5 text-[hsl(var(--card-muted))] text-sm mb-2">
              <MapPin className="w-3.5 h-3.5" />
              <span className="truncate">{spot.location}</span>
            </div>
            <div className="flex gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[hsl(var(--badge-blue-bg))] text-card-foreground text-xs font-medium">
                <Waves className="w-3 h-3" />
                {environmentLabel(spot.environment_type)}
              </span>
            </div>
          </div>
        </div>
      </div>


      {/* Description */}
      {spot.description && (
        <div className="card-session !rounded-xl !p-0 mb-4">
          <p className="relative z-[1] p-4 text-sm text-[hsl(var(--card-muted))] leading-relaxed">{spot.description}</p>
        </div>
      )}

      {/* Mini map */}
      {spot.latitude && spot.longitude && (
        <a 
          href={getDirectionsUrl() || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-2xl overflow-hidden border mb-4"
        >
          <SpotMiniMap 
            latitude={spot.latitude} 
            longitude={spot.longitude} 
            className="h-40 w-full cursor-pointer" 
          />
        </a>
      )}

      {/* Action buttons */}
      <div className="flex gap-3 mb-6">
        <Button
          variant={spotIsFavorite ? "default" : "outline"}
          className="flex-1 gap-2"
          onClick={handleFavoriteToggle}
        >
          <Heart className={`w-4 h-4 ${spotIsFavorite ? "fill-current" : ""}`} />
          {spotIsFavorite ? t("spotInFavorites") : t("addToFavorites")}
        </Button>
        {spot.latitude && spot.longitude && getDirectionsUrl() && (
          <Button variant="outline" className="flex-1 gap-2" asChild>
            <a href={getDirectionsUrl()!} target="_blank" rel="noopener noreferrer">
              <Navigation className="w-4 h-4" />
              {t("getDirections")}
            </a>
          </Button>
        )}
      </div>

      {/* Sessions at this spot */}
      <div className="space-y-3 pb-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">{t("sessionsAtSpot")}</h3>
          {/* Testbook SPOT-03: there was no way to plan a session from the spot itself. */}
          {isCertified && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 shrink-0"
              onClick={() => navigate(`/create/session?spot=${spot.id}`)}
            >
              <Plus className="w-4 h-4" />
              {t("createSessionHere")}
            </Button>
          )}
        </div>
        
        {sessions.length === 0 ? (
          <div className="card-session !rounded-xl !p-0">
            <div className="relative z-[1] p-6 text-center">
              <Calendar className="w-8 h-8 text-[hsl(var(--card-muted))] mx-auto mb-2" />
              <p className="text-sm text-[hsl(var(--card-muted))]">{t("noSessionsAtSpot")}</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => {
              const isFull = session.current_participants >= session.max_participants;
              const isCreator = user?.id === session.creator_id;
              const canShow = !isCreator && session.myStatus === "none" && !isFull;

              return (
                <div
                  key={session.id}
                  className="card-session !rounded-xl !p-0 cursor-pointer hover:border-primary/30 transition-colors"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    navigate(`/sessions/${session.id}`, { state: { from: `/spots/${id}` } });
                  }}
                >
                  <div className="relative z-[1] p-4 flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-[hsl(var(--card-muted))] mb-1">{formatSessionDate(session.date_time)}</p>
                      <h4 className="font-medium text-card-foreground mb-1.5 truncate">{session.title}</h4>
                      <div className="flex items-center gap-3 text-xs text-[hsl(var(--card-muted))]">
                        <span className="badge-level">{t(session.level as any)}</span>
                        {isFull ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-destructive/15 text-destructive">
                            {t("fullShort")}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            {session.current_participants}/{session.max_participants}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {/* Join / Status button */}
                      {session.myStatus === "confirmed" ? (
                        <Button
                          variant="pill"
                          size="pill"
                          className="text-xs bg-success/10 text-success border-success/30"
                          onClick={() => navigate(`/sessions/${session.id}`, { state: { from: `/spots/${id}` } })}
                        >
                          <Check className="w-3.5 h-3.5" />
                          Iscritto
                        </Button>
                      ) : session.myStatus === "pending" ? (
                        <Button
                          variant="pillOutline"
                          size="pill"
                          className="text-xs bg-warning/10 text-warning border-warning/30"
                          onClick={() => navigate(`/sessions/${session.id}`, { state: { from: `/spots/${id}` } })}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          {t("waitingBadge")}
                        </Button>
                      ) : canShow ? (
                        <Button
                          variant="pill"
                          size="pill"
                          className="text-xs"
                          disabled={joiningSessionId === session.id}
                          onClick={() => handleJoinClick({
                            id: session.id,
                            level: session.level,
                            title: session.title,
                            creator_id: session.creator_id,
                          })}
                        >
                          {joiningSessionId === session.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            t("join")
                          )}
                        </Button>
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-xs font-medium overflow-hidden">
                          {session.creator.avatar_url ? (
                            <img
                              src={session.creator.avatar_url}
                              alt={session.creator.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            session.creator.name.charAt(0).toUpperCase()
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Safety Warning Modal */}
      <SafetyWarningModal
        open={safetyModalOpen}
        onClose={() => {
          setSafetyModalOpen(false);
          setPendingJoinSession(null);
        }}
        onConfirm={confirmJoin}
        sessionTitle={pendingJoinSession?.title || ""}
        sessionLevel={pendingJoinSession?.level || "beginner"}
        userCertified={isCertified}
        loading={joiningSessionId !== null}
      />
    </AppLayout>
  );
};

export default SpotDetails;

import { useState } from "react";
import { ReportContentButton } from "@/components/safety/ReportContentButton";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { share } from "@/lib/platform";
import { useSessionDetails } from "@/hooks/useSessionDetails";
import { useAuth } from "@/contexts/AuthContext";
import { useCommunityContext } from "@/hooks/useCommunityContext";
import { supabase } from "@/integrations/supabase/client";
import { t, getLocale } from "@/lib/i18n";
import { refreshData } from "@/lib/refreshData";
import { fullName } from "@/lib/format";

import { createNotification } from "@/lib/notifications";
import { getOrCreateSessionConversation } from "@/hooks/useConversations";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SafetyWarningModal } from "@/components/community/SafetyWarningModal";
import { ContactOrganiserSheet } from "@/components/chat/ContactOrganiserSheet";
import { useToast } from "@/hooks/use-toast";
import {
  ChevronLeft,
  MapPin,
  Calendar,
  Clock,
  Users,
  Award,
  Check,
  X,
  Loader2,
  AlertTriangle,
  Pencil,
  Share2,
  MessageCircle,
  DollarSign,
  MoreVertical,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteConfirmDialog } from "@/components/common/DeleteConfirmDialog";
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

const formatDateTime = (dateTime: string): string => {
  const date = new Date(dateTime);
  const options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  };
  return date.toLocaleDateString(getLocale(), options);
};

import { mapLevel, mapSessionType } from "@/lib/i18n";
import { useRegisterForSession } from "@/hooks/useRegisterLink";
import { RegisterLinkCard } from "@/components/register/RegisterLinkCard";
import { joinOwnSession } from "@/lib/sessionParticipation";
import { deleteErrorMessage } from "@/lib/deleteErrors";

const SessionDetails = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const backPath = (location.state as { from?: string })?.from || "/community";
  const { user } = useAuth();
  const { toast } = useToast();
  const { isCertified, canJoinSession } = useCommunityContext();

  const { session, loading, approveParticipant, rejectParticipant, cancelSession, refetch } = useSessionDetails(id);
  const { data: registerLink } = useRegisterForSession(id);

  const [joining, setJoining] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [contactSheetOpen, setContactSheetOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleShare = async () => {
    // Share the canonical https URL, not window.location.href — under Capacitor
    // the latter is capacitor://localhost/... which the recipient cannot open.
    const result = await share({
      path: `/sessions/${id}`,
      title: session?.title,
      text: `Partecipa alla sessione "${session?.title}"`,
    });
    if (result === "copied") toast({ title: t("linkCopied") });
  };

  const handleDeleteSession = async () => {
    if (!session || !id) return;
    setDeleting(true);
    const { error } = await supabase.rpc("delete_session_cascade", {
      _session_id: id,
    });
    setDeleting(false);
    if (error) {
      toast({ title: t("error"), description: deleteErrorMessage(error), variant: "destructive" });
      return;
    }
    setDeleteDialogOpen(false);
    // Participants are notified by delete_session_cascade itself (the guard on
    // notifications refuses client inserts about something that no longer exists).
    toast({ title: t("sessionDeleted") });
    void refreshData("sessions");
    navigate("/community");
  };

  const handleJoinRequest = () => {
    if (!session) return;
    const reserved = session.confirmedCount + session.pendingCount;
    if (reserved >= session.max_participants) {
      toast({
        title: t("sessionFull"),
        description: t("sessionFullDesc"),
        variant: "destructive",
      });
      return;
    }
    const { requiresWarning } = canJoinSession(session.level);
    // Always show safety modal
    setSafetyModalOpen(true);
  };

  const confirmJoin = async () => {
    if (!session || !user) return;
    const reserved = session.confirmedCount + session.pendingCount;
    if (reserved >= session.max_participants) {
      setSafetyModalOpen(false);
      toast({
        title: t("sessionFull"),
        description: t("sessionFullDesc"),
        variant: "destructive",
      });
      return;
    }

    setJoining(true);
    setSafetyModalOpen(false);

    const { error } = await supabase.rpc("rejoin_session", {
      _session_id: session.id,
    });

    setJoining(false);

    if (error) {
      if (error.message?.includes("session_full")) {
        toast({
          title: t("sessionFull"),
          description: t("sessionFullDesc"),
          variant: "destructive",
        });
      } else {
        toast({
          title: t("error"),
          description: error.message || t("cannotSendRequest"),
          variant: "destructive",
        });
      }
    } else {
      const isCreator = user.id === session.creator_id;

      if (isCreator) {
        // Auto-confirm creator joining own session (rejoin_session above made the pending row).
        const { error: confirmError } = await joinOwnSession(session.id, user.id);
        if (confirmError) {
          toast({ title: t("organizerJoinFailed"), variant: "destructive" });
          return;
        }

        toast({
          title: t("youJoined"),
          description: t("youJoinedDesc"),
        });
      } else {
        toast({
          title: t("requestSent"),
          description: t("requestSentDesc"),
        });

        const { data: userProfile } = await supabase
          .from("profiles")
          .select("name")
          .eq("user_id", user.id)
          .single();

        await createNotification({
          userId: session.creator_id,
          type: "session_join_request",
          title: t("nJoinRequestTitle"),
          message: t("nJoinRequestMsg", { name: userProfile?.name || t("nSomeone"), title: session.title }),
          metadata: {
            session_id: session.id,
            session_title: session.title,
            user_id: user.id,
            user_name: userProfile?.name || undefined,
          },
        });

        try {
          await supabase.functions.invoke("send-session-notification", {
            body: {
              type: "join_request",
              sessionId: session.id,
              participantUserId: user.id,
            },
          });
        } catch (e) {
          console.error("Failed to send notification:", e);
        }
      }
    }
    // Don't wait on realtime to show the new state: when its subscription
    // fails the page stayed on "Request to join" until reload.
    void refreshData("sessions");
    await refetch();
  };

  const handleApprove = async (participantId: string, participantUserId: string) => {
    setActionLoading(participantId);
    const { error } = await approveParticipant(participantId);
    setActionLoading(null);

    if (error) {
      console.error("Approve participant failed:", error);
      const detail = error.message && error.message !== "rls_blocked" ? error.message : null;
      toast({
        title: t("error"),
        description: detail ? `${t("cannotApprove")}: ${detail}` : t("cannotApprove"),
        variant: "destructive",
      });
    } else {
      toast({ title: t("approvedTitle"), description: t("approvedDesc") });

      // Create in-app notification for participant
      await createNotification({
        userId: participantUserId,
        type: "session_request_approved",
        title: t("nApprovedTitle"),
        message: t("nApprovedMsg", { title: session!.title }),
        metadata: {
          session_id: session!.id,
          session_title: session!.title,
        },
      });

      // Send approval notification email
      try {
        await supabase.functions.invoke("send-session-notification", {
          body: {
            type: "request_approved",
            sessionId: session!.id,
            participantUserId,
          },
        });
      } catch (e) {
        console.error("Failed to send notification:", e);
      }
    }
    // Don't wait on realtime to show the new state: when its subscription
    // fails the page stayed on "Request to join" / "1 pending" until reload.
    void refreshData("sessions");
    await refetch();
  };

  const handleReject = async (participantId: string, participantUserId: string) => {
    setActionLoading(participantId);
    const { error } = await rejectParticipant(participantId);
    setActionLoading(null);

    if (error) {
      toast({ title: t("error"), description: t("cannotReject"), variant: "destructive" });
    } else {
      toast({ title: t("rejectedTitle"), description: t("rejectedDesc") });

      // Create in-app notification for participant
      await createNotification({
        userId: participantUserId,
        type: "session_request_rejected",
        title: t("nRejectedTitle"),
        message: t("nRejectedMsg", { title: session!.title }),
        metadata: {
          session_id: session!.id,
          session_title: session!.title,
        },
      });

      // Send rejection notification email
      try {
        await supabase.functions.invoke("send-session-notification", {
          body: {
            type: "request_rejected",
            sessionId: session!.id,
            participantUserId,
          },
        });
      } catch (e) {
        console.error("Failed to send notification:", e);
      }
    }
    // Don't wait on realtime to show the new state: when its subscription
    // fails the page stayed on "Request to join" / "1 pending" until reload.
    void refreshData("sessions");
    await refetch();
  };

  const handleCancelSession = async () => {
    setCancelDialogOpen(false);
    
    // Get ALL participants (confirmed + pending) before cancelling
    const allParticipants = session?.participants.filter(p => p.status === "confirmed" || p.status === "pending") || [];
    
    const { error } = await cancelSession();

    if (error) {
      toast({ title: t("error"), description: t("cannotCancelSession"), variant: "destructive" });
    } else {
      toast({ title: t("sessionCancelled"), description: t("sessionCancelledDesc") });

      // Notify all confirmed AND pending participants about the cancellation
      for (const participant of allParticipants) {
        await createNotification({
          userId: participant.user_id,
          type: "session_cancelled",
          title: t("nSessionCancelledTitle"),
          message: t("nCancelledMsg", { title: session!.title }),
          metadata: {
            session_id: session!.id,
            session_title: session!.title,
          },
        });
      }

      void refreshData("sessions");
      navigate("/community");
    }
  };

  const handleLeave = async () => {
    if (!session?.myParticipation || !user) return;

    setActionLoading("leave");
    const { data, error } = await supabase
      .from("session_participants")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: user.id })
      .eq("id", session.myParticipation.id)
      .eq("user_id", user.id)
      .in("status", ["pending", "confirmed"])
      .select("id");

    setActionLoading(null);

    if (error || !data || data.length === 0) {
      toast({ title: t("error"), description: error?.message || t("cannotCancelParticipation"), variant: "destructive" });
    } else {
      toast({ title: t("participationCancelled"), description: t("participationCancelledDesc") });
      void refreshData("sessions");
      await refetch();

      // Notify creator that a participant left
      const { data: userProfile } = await supabase
        .from("profiles")
        .select("name")
        .eq("user_id", user.id)
        .single();

      await createNotification({
        userId: session.creator_id,
        type: "session_cancelled",
        title: t("nParticipantLeftTitle"),
        message: t("nParticipantLeftMsg", { name: userProfile?.name || t("nSomeone"), title: session.title }),
        metadata: {
          session_id: session.id,
          session_title: session.title,
          user_id: user.id,
          user_name: userProfile?.name || undefined,
          notice: "participant_left",
        },
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <header className="sticky top-0 bg-background/80 backdrop-blur-sm border-b px-4 pb-3 flex items-center gap-3 z-10 safe-area-top">
          <button aria-label={t("back")} onClick={() => navigate(backPath)} className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center">
            <ChevronLeft className="w-5 h-5 text-foreground" />
          </button>
          <Skeleton className="h-6 w-40" />
        </header>
        <div className="px-4 py-6 max-w-[430px] mx-auto space-y-4">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <AlertTriangle className="w-12 h-12 text-muted mb-4" />
        <h2 className="text-lg font-semibold mb-4 text-center max-w-xs">{t("sessionNotFound")}</h2>
        <Button variant="outline" onClick={() => navigate("/community")}>
          {t("backToCommunity")}
        </Button>
      </div>
    );
  }

  const spotsLeft = session.max_participants - session.confirmedCount - session.pendingCount;
  const isFull = spotsLeft <= 0;
  const pendingParticipants = session.participants.filter(p => p.status === "pending");
  const confirmedParticipants = session.participants.filter(p => p.status === "confirmed");

  // Confirmed participants: the organizer's view and, since testbook SMK-03,
  // also confirmed participants (outsiders still only see the count).
  const confirmedListCard = (
    <div className="card-session !rounded-2xl !p-0">
      <div className="relative z-[1] p-4">
      <h3 className="font-semibold text-card-foreground mb-3 flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-success/20 text-success flex items-center justify-center text-sm">
          {confirmedParticipants.length}
        </span>
        {t("confirmedParticipants")}
      </h3>
      {confirmedParticipants.length > 0 ? (
        <div className="space-y-2">
          {confirmedParticipants.map(p => (
            <div key={p.id} className="flex items-center gap-3 p-2 rounded-xl bg-[hsl(var(--badge-blue-bg))]">
              {p.profile?.avatar_url ? (
                <img
                  src={p.profile.avatar_url}
                  alt={p.profile.name}
                  className="w-8 h-8 rounded-full object-cover cursor-pointer hover:ring-2 hover:ring-primary/30 transition-all"
                  onClick={() => navigate(`/users/${p.user_id}`, { state: { from: `/sessions/${id}` } })}
                />
              ) : (
                <div
                  className="w-8 h-8 rounded-full avatar-gradient flex items-center justify-center text-sm font-medium text-white cursor-pointer hover:ring-2 hover:ring-primary/30 transition-all"
                  onClick={() => navigate(`/users/${p.user_id}`, { state: { from: `/sessions/${id}` } })}
                >
                  {p.profile?.name?.charAt(0).toUpperCase() || "?"}
                </div>
              )}
              <span
                className="flex-1 text-sm text-card-foreground cursor-pointer hover:text-primary transition-colors"
                onClick={() => navigate(`/users/${p.user_id}`, { state: { from: `/sessions/${id}` } })}
              >
                {fullName(p.profile, t("user"))}
              </span>
              <Check className="w-4 h-4 text-success" />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-[hsl(var(--card-muted))]">{t("noConfirmedParticipants")}</p>
      )}
      </div>
    </div>
  );


  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Header */}
      <header className="sticky top-0 bg-background/80 backdrop-blur-sm border-b px-4 pb-3 flex items-center gap-3 z-10 safe-area-top">
        <button aria-label={t("back")} onClick={() => navigate(backPath)} className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center">
          <ChevronLeft className="w-5 h-5 text-foreground" />
        </button>
        <h1 className="font-semibold text-lg truncate flex-1">{session.title}</h1>
        <div className="flex items-center gap-2">
          <button aria-label={t("share")}
            onClick={handleShare}
            className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center hover:bg-muted transition-colors"
          >
            <Share2 className="w-4 h-4 text-foreground" />
          </button>
          <ReportContentButton targetType="session" targetId={session.id} ownerId={session.creator_id} />
          {session.isCreator && session.status === "active" && (
            <button aria-label={t("edit")}
              onClick={() => navigate(`/sessions/${id}/edit`)}
              className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center hover:bg-muted transition-colors"
            >
              <Pencil className="w-4 h-4 text-foreground" />
            </button>
          )}
          {session.isCreator && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center hover:bg-muted transition-colors"
                  aria-label={t("moreActions")}
                >
                  <MoreVertical className="w-4 h-4 text-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {registerLink?.status === "chiuso" ? (
                  // A closed register is kept by law: deleting would only fail.
                  <DropdownMenuItem disabled className="flex-col items-start gap-0.5">
                    <span className="flex items-center">
                      <Trash2 className="w-4 h-4 mr-2" />
                      {t("delete")}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{t("deleteRegisterClosedShort")}</span>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => setDeleteDialogOpen(true)}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    {t("delete")}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      <div className="px-4 py-6 max-w-[430px] mx-auto">
        {/* Session Info Card */}
        <div className="card-session !rounded-2xl !p-0 mb-4">
          <div className="relative z-[1] p-5">
          <div className="flex items-start justify-between mb-3">
            <div>
              <h2 className="text-xl font-bold text-card-foreground">{session.title}</h2>
              {session.spot && (
                <p className="text-sm text-[hsl(var(--card-muted))] flex items-center gap-1 mt-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {session.spot.name} · {session.spot.location}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={session.level === "advanced" ? "destructive" : "secondary"}>
                {mapLevel(session.level)}
              </Badge>
              {(session as any).is_paid && (
                <Badge className="gap-1 bg-amber-500/15 text-amber-400 border-none text-xs">
                  <DollarSign className="w-3 h-3" />
                  {t("paidSession")}
                </Badge>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="flex items-center gap-2 text-sm text-[hsl(var(--card-soft))]">
              <Calendar className="w-4 h-4 text-primary" />
              <span>{formatDateTime(session.date_time)}</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-[hsl(var(--card-soft))]">
              <Clock className="w-4 h-4 text-primary" />
              <span>{session.duration_minutes} min</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-[hsl(var(--card-soft))]">
              <Users className="w-4 h-4 text-primary" />
              <span>{session.confirmedCount}/{session.max_participants} {t("confirmedShort")}</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-[hsl(var(--card-muted))]">
              <span>{mapSessionType(session.session_type)}</span>
            </div>
          </div>

          {session.description && (
            <p className="text-sm text-[hsl(var(--card-muted))] border-t border-[hsl(var(--card-border))] pt-3">{session.description}</p>
          )}
          </div>
        </div>

        {/* Cover image */}
        {((session as any).cover_image_url || session.spot?.cover_image_url) && (
          <div className="mb-4 rounded-2xl overflow-hidden">
            <img
              src={(session as any).cover_image_url || session.spot?.cover_image_url}
              alt={session.title}
              className="w-full h-auto object-cover"
              loading="lazy"
            />
          </div>
        )}

        {/* Legge 70 register (visible only to register managers/responsibles) */}
        {registerLink && <RegisterLinkCard link={registerLink} />}

        {/* Chat button for confirmed participants only */}
        {(session.isCreator || (session.myParticipation?.status === 'confirmed')) && (
          <Button
            variant="outline"
            className="w-full mb-4 gap-2"
            onClick={async () => {
              try {
                const convId = await getOrCreateSessionConversation(session.id, user!.id);
                navigate(`/messages/${convId}`);
              } catch { /* ignore */ }
            }}
          >
            <MessageCircle className="w-4 h-4" />
            {t("chatSession")}
          </Button>
        )}
        <h3 className="text-sm font-medium text-muted-foreground mb-2">{t("organizer" as any)}</h3>
        <div
          className="card-session !rounded-2xl !p-0 mb-4 cursor-pointer hover:border-primary/30 transition-colors"
          onClick={() => navigate(`/users/${session.creator_id}`, { state: { from: `/sessions/${id}` } })}
        >
          <div className="relative z-[1] p-4 flex items-center gap-3">
          {session.creator?.avatar_url ? (
            <img
              src={session.creator.avatar_url}
              alt={session.creator.name}
              className="w-12 h-12 rounded-full object-cover"
            />
          ) : (
            <div className="w-12 h-12 rounded-full avatar-gradient flex items-center justify-center text-lg font-bold text-white">
              {session.creator?.name?.charAt(0).toUpperCase() || "?"}
            </div>
          )}
          <div className="flex-1">
            <p className="font-medium text-card-foreground">{fullName(session.creator, "Organizzatore")}</p>
            <p className="text-sm text-[hsl(var(--card-muted))] flex items-center gap-1">
              {session.creatorRole === "instructor" && (
                <>
                  <Award className="w-3.5 h-3.5 text-primary" />
                  <span>{t("roleInstructor")}</span>
                </>
              )}
              {session.creatorRole === "user" && t("freediver")}
            </p>
          </div>
          </div>
        </div>

        {/* My Status */}
        {session.myParticipation && (
          <div className={`rounded-2xl border p-4 mb-4 ${
            session.myParticipation.status === "confirmed" 
              ? "bg-success/10 border-success/30" 
              : "bg-warning/10 border-warning/30"
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">
                  {session.myParticipation.status === "confirmed" 
                    ? t("enrolledYes")
                    : t("waitingApproval")}
                </p>
                <p className="text-sm text-muted">
                  {session.myParticipation.status === "confirmed" 
                    ? t("participationConfirmed")
                    : t("organizerMustApprove")}
                </p>
              </div>
              <Button 
                variant="outline" 
                size="sm"
                onClick={handleLeave}
                disabled={actionLoading === "leave"}
              >
                {actionLoading === "leave" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  t("cancel")
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Participants (for creator) */}
        {session.isCreator && (
          <div className="space-y-4">
            {/* Pending Requests */}
            {pendingParticipants.length > 0 && (
              <div className="card-session !rounded-2xl !p-0">
                <div className="relative z-[1] p-4">
                <h3 className="font-semibold text-card-foreground mb-3 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-warning/20 text-warning flex items-center justify-center text-sm">
                    {pendingParticipants.length}
                  </span>
                  {t("pendingRequests")}
                </h3>
                <div className="space-y-2">
                  {pendingParticipants.map(p => (
                    <div key={p.id} className="flex items-center gap-3 p-2 rounded-xl bg-[hsl(var(--badge-blue-bg))]">
                      {p.profile?.avatar_url ? (
                        <img
                          src={p.profile.avatar_url}
                          alt={p.profile.name}
                          className="w-8 h-8 rounded-full object-cover cursor-pointer hover:ring-2 hover:ring-primary/30 transition-all"
                          onClick={() => navigate(`/users/${p.user_id}`, { state: { from: `/sessions/${id}` } })}
                        />
                      ) : (
                        <div
                          className="w-8 h-8 rounded-full avatar-gradient flex items-center justify-center text-sm font-medium text-white cursor-pointer hover:ring-2 hover:ring-primary/30 transition-all"
                          onClick={() => navigate(`/users/${p.user_id}`, { state: { from: `/sessions/${id}` } })}
                        >
                          {p.profile?.name?.charAt(0).toUpperCase() || "?"}
                        </div>
                      )}
                      <span
                        className="flex-1 text-sm text-card-foreground cursor-pointer hover:text-primary transition-colors"
                        onClick={() => navigate(`/users/${p.user_id}`, { state: { from: `/sessions/${id}` } })}
                      >
                        {fullName(p.profile, t("user"))}

                      </span>
                      <div className="flex gap-1">
                        <Button aria-label={t("approve")}
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-success hover:bg-success/20"
                          onClick={() => handleApprove(p.id, p.user_id)}
                          disabled={!!actionLoading}
                        >
                          {actionLoading === p.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Check className="w-4 h-4" />
                          )}
                        </Button>
                        <Button aria-label={t("reject")}
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive hover:bg-destructive/20"
                          onClick={() => handleReject(p.id, p.user_id)}
                          disabled={!!actionLoading}
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                </div>
              </div>
            )}

            {confirmedListCard}

            {/* Cancel Session */}
            <Button
              variant="outline"
              className="w-full text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={() => setCancelDialogOpen(true)}
            >
              {t("cancelSession")}
            </Button>
          </div>
        )}

        {!session.isCreator && session.myParticipation?.status === "confirmed" && (
          <div className="space-y-4 mb-4">{confirmedListCard}</div>
        )}

        {/* Join Button (for non-participants, non-creators) */}
        {!session.isCreator && !session.isParticipant && (
          <div className="fixed bottom-0 left-0 right-0 z-30 p-4 bg-background/80 backdrop-blur-sm border-t safe-area-bottom">
            <div className="max-w-[430px] mx-auto">
              <Button
                variant="primaryGradient"
                className="w-full"
                onClick={handleJoinRequest}
                disabled={joining || isFull}
              >
                {joining ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isFull ? (
                  t("sessionFullButton")
                ) : (
                  t("requestToJoin")
                )}
              </Button>
              <Button
                variant="outline"
                className="w-full mt-2 gap-2"
                onClick={() => setContactSheetOpen(true)}
              >
                <MessageCircle className="w-4 h-4" />
                {t("askForInfo")}
              </Button>
              {spotsLeft > 0 && spotsLeft <= 3 && (
                <p className="text-center text-sm text-warning mt-2">
                  {t("spotsLeftText")
                    .replace("{count}", String(spotsLeft))
                    .replace("{spots}", spotsLeft === 1 ? t("placeOne") : t("spots"))
                    .replace("{suffix}", spotsLeft === 1 ? "" : "s")}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Safety Modal */}
      <SafetyWarningModal
        open={safetyModalOpen}
        onClose={() => setSafetyModalOpen(false)}
        onConfirm={confirmJoin}
        sessionTitle={session.title}
        sessionLevel={session.level}
        userCertified={isCertified}
        loading={joining}
      />

      {/* Contact Organiser Sheet */}
      {!session.isCreator && (
        <ContactOrganiserSheet
          open={contactSheetOpen}
          onOpenChange={setContactSheetOpen}
          organiserId={session.creator_id}
          organiserName={fullName(session.creator, "Organizzatore")}
          organiserAvatarUrl={session.creator?.avatar_url}
          entityType="session"
          entityTitle={session.title}
        />
      )}

      {/* Cancel Session Dialog */}
      <AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annullare la sessione?</AlertDialogTitle>
            <AlertDialogDescription>
              Questa azione è irreversibile. Tutti i partecipanti verranno notificati.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleCancelSession} className="bg-destructive text-destructive-foreground">
              {t("confirmCancellation")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <DeleteConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={t("deleteSessionTitle")}
        description={t("deleteSessionDesc")}
        loading={deleting}
        onConfirm={handleDeleteSession}
      />
    </div>
  );
};

export default SessionDetails;

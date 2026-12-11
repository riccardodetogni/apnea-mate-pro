import { useState, useMemo } from "react";
import { ReportContentButton } from "@/components/safety/ReportContentButton";
import { useParams, useNavigate } from "react-router-dom";
import { share } from "@/lib/platform";
import { AppLayout } from "@/components/layout/AppLayout";
import { useGroupDetails } from "@/hooks/useGroupDetails";
import { GroupHeroCard } from "@/components/groups/GroupHeroCard";
import { GroupMembersSection } from "@/components/groups/GroupMembersSection";
import { GroupMembersSheet } from "@/components/groups/GroupMembersSheet";
import { GroupSessionsList } from "@/components/groups/GroupSessionsList";
import { EventCard } from "@/components/community/EventCard";
import { CourseCard } from "@/components/community/CourseCard";
import { Button } from "@/components/ui/button";
import { t, mapActivityType } from "@/lib/i18n";
import { ArrowLeft, Share2, Settings, UserPlus, UserMinus, Loader2, Clock, MessageCircle, List, CalendarDays, MoreVertical, Trash2, BadgeCheck } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteConfirmDialog } from "@/components/common/DeleteConfirmDialog";
import { SessionCalendar, CalendarSession } from "@/components/sessions/SessionCalendar";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { createNotification } from "@/lib/notifications";
import { canRequestGroupVerification, requestGroupVerification } from "@/lib/groupVerification";
import { getOrCreateGroupConversation } from "@/hooks/useConversations";
import { useEvents } from "@/hooks/useEvents";
import { useCourses } from "@/hooks/useCourses";
import { deleteErrorMessage } from "@/lib/deleteErrors";
import { refreshData } from "@/lib/refreshData";
import { LocationPreview } from "@/components/spots/LocationPreview";

const GroupDetails = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  const { group, members, sessions, loading, error, joinGroup, leaveGroup, approveMember, rejectMember, refetch } = useGroupDetails(id);
  const { events, loading: eventsLoading } = useEvents(id);
  const { courses, loading: coursesLoading } = useCourses(id);
  const [showMembersSheet, setShowMembersSheet] = useState(false);
  const [sessionsView, setSessionsView] = useState<"list" | "calendar">("list");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [requestingVerification, setRequestingVerification] = useState(false);
  const [membershipBusy, setMembershipBusy] = useState(false);

  const handleRequestVerification = async () => {
    if (!group) return;
    setRequestingVerification(true);
    const { error } = await requestGroupVerification(group.id, group.name);
    setRequestingVerification(false);
    if (error) {
      toast({ title: t("error"), description: error, variant: "destructive" });
      return;
    }
    toast({ title: t("verificationRequested"), description: t("verificationRequestSent") });
    refetch();
  };

  const calendarSessions: CalendarSession[] = useMemo(() =>
    sessions.map(s => ({
      id: s.id, title: s.title, date_time: s.date_time,
      status: "available" as const, spotName: s.spot_name,
      sessionType: s.session_type,
    })),
    [sessions]
  );

  // The list view stays compact (5 upcoming); the calendar shows everything.
  const listSessions = useMemo(() => sessions.slice(0, 5), [sessions]);

  // Filter approved members for display
  const approvedMembers = members.filter(m => m.status === 'approved');

  const handleShare = async () => {
    const result = await share({
      path: `/groups/${id}`,
      title: group?.name,
      text: group?.description || `Unisciti al gruppo ${group?.name}`,
    });
    if (result === "copied") toast({ title: t("linkCopied") });
  };

  const handleJoin = async () => {
    if (membershipBusy) return;
    setMembershipBusy(true);
    const { error, isPending } = await joinGroup();
    setMembershipBusy(false);
    if (error) {
      toast({ title: t("error"), description: error.message, variant: "destructive" });
    } else if (isPending) {
      toast({ title: t("groupJoinRequestSent"), description: t("groupJoinRequestSentDesc") });
    } else {
      toast({ title: t("groupJoined") });
    }
  };

  const handleLeave = async () => {
    if (membershipBusy) return;
    setMembershipBusy(true);
    const { error } = await leaveGroup();
    setMembershipBusy(false);
    if (error) {
      toast({ title: t("error"), description: error.message, variant: "destructive" });
    } else {
      toast({ title: t("groupLeft") });
    }
  };

  const handleDeleteGroup = async () => {
    if (!group || !id) return;
    setDeleting(true);
    const { error } = await supabase.rpc("delete_group_cascade", { _group_id: id });
    setDeleting(false);
    if (error) {
      toast({ title: t("error"), description: deleteErrorMessage(error), variant: "destructive" });
      return;
    }
    setDeleteDialogOpen(false);
    // Participants are notified by delete_group_cascade itself (the guard on
    // notifications refuses client inserts about something that no longer exists).
    toast({ title: t("nGroupDeletedTitle") });
    void refreshData("groups", "sessions", "events", "courses");
    navigate("/groups");
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  if (error || !group) {
    return (
      <AppLayout>
        <div className="text-center py-12">
          <p className="text-muted">{t("error")}</p>
          <Button variant="outline" onClick={() => navigate("/groups")} className="mt-4">
            {t("back")}
          </Button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <button aria-label={t("back")}
          onClick={() => navigate("/groups")}
          className="w-10 h-10 rounded-full bg-muted/30 flex items-center justify-center hover:bg-muted/50 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-foreground" />
        </button>
        <div className="flex-1" />
        {group.is_owner && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/groups/${id}/manage`)}
            className="gap-2"
          >
            <Settings className="w-4 h-4" />
            Gestisci
          </Button>
        )}
        {group.is_owner && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2" aria-label="Altre azioni">
                <MoreVertical className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                {t("delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {/* Hero Card */}
      <GroupHeroCard
        name={group.name}
        location={group.location}
        memberCount={group.member_count}
        activityType={mapActivityType(group.activity_type)}
        avatarUrl={group.avatar_url}
        isVerified={group.verified}
        isInstructorLed={group.creator_is_instructor}
        groupType={group.group_type}
      />

      {/* Action Buttons */}
      <div className="flex gap-3 mt-4">
        {user && !group.is_member && !group.is_pending ? (
          <Button onClick={handleJoin} disabled={membershipBusy} className="flex-1 gap-2">
            {membershipBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            {group.requires_approval ? t("requestEnrollment") : t("join")}
          </Button>
        ) : user && group.is_pending ? (
          <Button onClick={handleLeave} variant="outline" disabled={membershipBusy} className="flex-1 gap-2">
            {membershipBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
            {t("cancelRequest")}
          </Button>
        ) : user && group.is_member && !group.is_owner ? (
          <Button onClick={handleLeave} variant="outline" disabled={membershipBusy} className="flex-1 gap-2">
            {membershipBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserMinus className="w-4 h-4" />}
            {t("leaveGroup")}
          </Button>
        ) : null}
        {user && group.is_member && (
          <Button
            variant="outline"
            onClick={async () => {
              try {
                const convId = await getOrCreateGroupConversation(group.id, user.id);
                navigate(`/messages/${convId}`);
              } catch { /* ignore */ }
            }}
            className="gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            {t("chatGroup")}
          </Button>
        )}
        <Button variant="outline" onClick={handleShare} className="gap-2">
          <Share2 className="w-4 h-4" />
          {t("share")}
        </Button>
        <ReportContentButton targetType="group" targetId={group.id} ownerId={group.created_by} />
      </div>

      {/* Pending requests notice for owners */}
      {group.is_owner && group.pending_count > 0 && (
        <div 
          onClick={() => navigate(`/groups/${id}/manage`)}
          className="mt-4 p-3 rounded-lg bg-warning/10 border border-warning/30 cursor-pointer hover:bg-warning/20 transition-colors"
        >
          <p className="text-sm text-warning font-medium">
            {group.pending_count} {t("pendingApprovalNotice")}
          </p>
        </div>
      )}

      {/* Verified-partner request, owners of schools / diving centers only.
          Previously buried in Manage > Settings below the save button. */}
      {group.is_owner && !group.verified && canRequestGroupVerification(group.group_type) && (
        <div className="mt-4 p-3 rounded-lg bg-primary/5 border border-primary/30">
          <div className="flex items-start gap-3">
            <BadgeCheck className="w-5 h-5 text-primary mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground">
                {group.verification_requested ? t("pendingVerification") : t("partnerBannerTitle")}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {group.verification_requested ? t("verificationRequestSent") : t("partnerBannerDesc")}
              </p>
            </div>
          </div>
          {!group.verification_requested && (
            <Button
              size="sm"
              className="w-full mt-3 gap-1.5"
              onClick={handleRequestVerification}
              disabled={requestingVerification}
            >
              {requestingVerification ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <BadgeCheck className="w-4 h-4" />
              )}
              {t("requestVerification")}
            </Button>
          )}
        </div>
      )}

      {/* Description */}
      {group.description && (
        <div className="mt-6">
          <h3 className="text-base font-semibold text-foreground mb-2">{t("groupDescription")}</h3>
          <p className="text-sm text-muted leading-relaxed">{group.description}</p>
        </div>
      )}

      {/* Where the group is based (pin set from create/manage) */}
      {group.latitude != null && group.longitude != null && (
        <div className="mt-6">
          <h3 className="text-base font-semibold text-foreground mb-2">{t("groupMainZone")}</h3>
          <LocationPreview latitude={Number(group.latitude)} longitude={Number(group.longitude)} />
        </div>
      )}

      {/* Tags */}
      {group.tags.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-4">
          {group.tags.map((tag, index) => (
            <span key={index} className="badge-tag">{tag}</span>
          ))}
        </div>
      )}

      {/* Sessions */}
      <div className="mt-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold text-foreground">{t("upcomingSessions")}</h3>
          <div className="flex gap-1">
            <button
              onClick={() => setSessionsView("list")}
              aria-label={t("listView")}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${sessionsView === "list" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setSessionsView("calendar")}
              aria-label={t("calendarView")}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${sessionsView === "calendar" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              <CalendarDays className="w-4 h-4" />
            </button>
          </div>
        </div>
        {sessionsView === "calendar" ? (
          <SessionCalendar sessions={calendarSessions} navigateFrom={`/groups/${id}`} />
        ) : (
          <GroupSessionsList sessions={listSessions} groupId={id} />
        )}
      </div>

      {/* Group Events */}
      <div className="mt-6">
        <h3 className="text-base font-semibold text-foreground mb-3">{t("groupEvents")}</h3>
        {eventsLoading ? (
          <div className="p-4 rounded-xl bg-muted/20 text-center"><p className="text-sm text-muted">{t("loading")}</p></div>
        ) : events.length > 0 ? (
          <div className="scroll-row">
            {events.map(event => (
              <EventCard key={event.id} event={event} onClick={() => navigate(`/events/${event.id}`)} />
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-muted/20 text-center"><p className="text-sm text-muted">{t("noEvents")}</p></div>
        )}
      </div>

      {/* Group Courses */}
      <div className="mt-6 space-y-3">
        <h3 className="text-base font-semibold text-foreground">{t("groupCourses")}</h3>
        {coursesLoading ? (
          <div className="p-4 rounded-xl bg-muted/20 text-center"><p className="text-sm text-muted">{t("loading")}</p></div>
        ) : courses.length > 0 ? (
          <div className="scroll-row">
            {courses.map(course => (
              <CourseCard key={course.id} course={course} onClick={() => navigate(`/courses/${course.id}`)} />
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-muted/20 text-center"><p className="text-sm text-muted">{t("noCourses")}</p></div>
        )}
      </div>

      {/* Members */}
      <div className="mt-6 pb-6">
        <GroupMembersSection
          members={approvedMembers}
          totalCount={group.member_count}
          onViewAll={() => setShowMembersSheet(true)}
        />
      </div>

      {/* Members Sheet */}
      <GroupMembersSheet
        open={showMembersSheet}
        onOpenChange={setShowMembersSheet}
        members={approvedMembers}
        totalCount={group.member_count}
        ownerId={group.created_by}
        groupId={id}
      />
      <DeleteConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={t("deleteGroupTitle")}
        description={t("deleteGroupDesc")}
        loading={deleting}
        onConfirm={handleDeleteGroup}
      />
    </AppLayout>
  );
};

export default GroupDetails;

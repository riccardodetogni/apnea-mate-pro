import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { useSessionDetails } from "@/hooks/useSessionDetails";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { t, getSessionTypes, getLevels } from "@/lib/i18n";
import { refreshData } from "@/lib/refreshData";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  ChevronLeft,
  Calendar,
  Clock,
  Users,
  Loader2,
  AlertTriangle,
  MapPin,
  Info,
} from "lucide-react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { CoverImageUpload } from "@/components/ui/CoverImageUpload";
import { localISODate } from "@/lib/format";
import { notifyActivityRescheduled } from "@/lib/activityRescheduled";

const EditSession = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isInstructor } = useProfile();
  const { session, loading, error } = useSessionDetails(id);
  const { toast } = useToast();

  const sessionTypes = getSessionTypes();
  const levels = getLevels();

  const [submitting, setSubmitting] = useState(false);
  const [durationInput, setDurationInput] = useState("60");
  const [participantsInput, setParticipantsInput] = useState("6");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    session_type: "sea_trip",
    level: "all_levels",
    date: "",
    time: "",
    duration_minutes: 60,
    max_participants: 6,
    is_paid: false,
  });

  useEffect(() => {
    if (session) {
      const dateTime = new Date(session.date_time);
      const dateStr = localISODate(dateTime);
      const timeStr = dateTime.toTimeString().slice(0, 5);

      setForm({
        title: session.title,
        description: session.description || "",
        session_type: session.session_type,
        level: session.level,
        date: dateStr,
        time: timeStr,
        duration_minutes: session.duration_minutes,
        max_participants: session.max_participants,
        is_paid: (session as any).is_paid ?? false,
      });
      setDurationInput(String(session.duration_minutes));
      setParticipantsInput(String(session.max_participants));
      setCoverUrl((session as any).cover_image_url ?? null);
    }
  }, [session]);

  useEffect(() => {
    if (!loading && session && user && session.creator_id !== user.id) {
      navigate(`/sessions/${id}`);
    }
  }, [loading, session, user, id, navigate]);

  const handleDurationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDurationInput(e.target.value);
  };

  const handleDurationBlur = () => {
    const parsed = parseInt(durationInput, 10);
    if (isNaN(parsed) || parsed < 30) {
      setDurationInput("30");
      setForm((prev) => ({ ...prev, duration_minutes: 30 }));
    } else if (parsed > 480) {
      setDurationInput("480");
      setForm((prev) => ({ ...prev, duration_minutes: 480 }));
    } else {
      setDurationInput(String(parsed));
      setForm((prev) => ({ ...prev, duration_minutes: parsed }));
    }
  };

  const handleParticipantsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setParticipantsInput(e.target.value);
  };

  const handleParticipantsBlur = () => {
    const parsed = parseInt(participantsInput, 10);
    if (isNaN(parsed) || parsed < 2) {
      setParticipantsInput("2");
      setForm((prev) => ({ ...prev, max_participants: 2 }));
    } else if (parsed > 50) {
      setParticipantsInput("50");
      setForm((prev) => ({ ...prev, max_participants: 50 }));
    } else {
      setParticipantsInput(String(parsed));
      setForm((prev) => ({ ...prev, max_participants: parsed }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user || !session) return;

    if (!form.title.trim()) {
      toast({ title: t("error"), description: t("insertTitle"), variant: "destructive" });
      return;
    }

    if (!form.date || !form.time) {
      toast({ title: t("error"), description: t("insertDateAndTime"), variant: "destructive" });
      return;
    }

    const dateTime = new Date(`${form.date}T${form.time}`);
    if (dateTime <= new Date()) {
      toast({ title: t("error"), description: t("dateMustBeFuture"), variant: "destructive" });
      return;
    }

    if (form.max_participants < session.confirmedCount) {
      toast({
        title: t("error"),
        description: t("alreadyConfirmedParticipants").replace("{count}", String(session.confirmedCount)),
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);

    try {
      const { error: updateError } = await supabase
        .from("sessions")
        .update({
          title: form.title.trim(),
          description: form.description.trim() || null,
          session_type: form.session_type,
          level: form.level,
          date_time: dateTime.toISOString(),
          duration_minutes: form.duration_minutes,
          max_participants: form.max_participants,
          is_paid: isInstructor ? form.is_paid : false,
          cover_image_url: coverUrl,
        })
        .eq("id", id);

      if (updateError) throw updateError;
      void refreshData("sessions");

      // Participants used to learn about a move only by chance.
      if (session && new Date(session.date_time).getTime() !== dateTime.getTime()) {
        void notifyActivityRescheduled("session", id!, { dateTime: session.date_time });
      }

      toast({
        title: t("sessionUpdated"),
        description: t("changesSaved"),
      });
      navigate(`/sessions/${id}`);
    } catch (err: any) {
      console.error("Error updating session:", err);
      toast({
        title: t("error"),
        description: err.message || t("cannotUpdateSession"),
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <AlertTriangle className="w-12 h-12 text-muted mb-4" />
        <h2 className="text-lg font-semibold mb-2">{t("sessionNotFound")}</h2>
        <Button variant="outline" onClick={() => navigate("/community")}>
          {t("backToCommunity")}
        </Button>
      </div>
    );
  }

  if (!user || session.creator_id !== user.id) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <AlertTriangle className="w-12 h-12 text-warning mb-4" />
        <h2 className="text-lg font-semibold mb-2">{t("notAuthorized")}</h2>
        <p className="text-sm text-muted mb-4">{t("onlyCreatorCanEdit")}</p>
        <Button variant="outline" onClick={() => navigate(`/sessions/${id}`)}>
          {t("backToSession")}
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-6">
      {/* Header */}
      <header className="sticky top-0 bg-background/80 backdrop-blur-sm border-b px-4 pb-3 flex items-center gap-3 z-10 safe-area-top">
        <button aria-label={t("back")}
          onClick={() => navigate(`/sessions/${id}`)}
          className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center"
        >
          <ChevronLeft className="w-5 h-5 text-foreground" />
        </button>
        <h1 className="font-semibold text-lg">{t("editSessionTitle")}</h1>
      </header>

      <div className="px-4 py-6 max-w-[430px] mx-auto">
        {/* Spot info (read-only) */}
        {session.spot && (
          <div className="bg-card rounded-xl border border-white/8 p-4 mb-6">
            <p className="text-xs text-white/55 uppercase tracking-wide mb-1">{t("spotNotEditable")}</p>
            <p className="font-medium text-card-foreground flex items-center gap-2">
              <MapPin className="w-4 h-4 text-primary" />
              {session.spot.name} · {session.spot.location}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Cover image */}
          {user && (
            <CoverImageUpload
              currentUrl={coverUrl}
              uploadPath={user.id}
              entity="session"
              onChange={setCoverUrl}
            />
          )}
          {/* Title */}
          <div className="space-y-2">
            <Label htmlFor="title">{t("titleRequired")}</Label>
            <Input
              id="title"
              placeholder={t("titlePlaceholder")}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              maxLength={100}
            />
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">{t("descriptionLabel")}</Label>
            <Textarea
              id="description"
              placeholder={t("descriptionPlaceholder")}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={3}
            />
          </div>

          {/* Type & Level */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>{t("sessionTypeLabel")}</Label>
              <Select value={form.session_type} onValueChange={(v) => setForm({ ...form, session_type: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sessionTypes.map((st) => (
                    <SelectItem key={st.value} value={st.value}>
                      {st.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("levelLabel")}</Label>
              <Select value={form.level} onValueChange={(v) => setForm({ ...form, level: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {levels.map((l) => (
                    <SelectItem key={l.value} value={l.value}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="date">{t("dateLabel")}</Label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
                <Input
                  id="date"
                  type="date"
                  className="pl-10"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  min={localISODate()}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="time">{t("timeLabel")}</Label>
              <div className="relative">
                <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
                <Input
                  id="time"
                  type="time"
                  className="pl-10"
                  value={form.time}
                  onChange={(e) => setForm({ ...form, time: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* Duration & Max Participants */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="duration">{t("durationLabel")}</Label>
              <Input
                id="duration"
                type="number"
                min={30}
                max={480}
                step={15}
                value={durationInput}
                onChange={handleDurationChange}
                onBlur={handleDurationBlur}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="max">{t("maxParticipantsLabel")}</Label>
              <div className="relative">
                <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
                <Input
                  id="max"
                  type="number"
                  min={2}
                  max={50}
                  className="pl-10"
                  value={participantsInput}
                  onChange={handleParticipantsChange}
                  onBlur={handleParticipantsBlur}
                />
              </div>
            </div>
          </div>

          {session.confirmedCount > 0 && (
            <p className="text-xs text-muted">
              {t("confirmedParticipantsNote").replace("{count}", String(session.confirmedCount))}
            </p>
          )}

          {/* Paid session - only for instructors and admins */}
          {isInstructor && (
            <div className="flex items-center space-x-3 py-2">
              <Checkbox
                id="isPaid"
                checked={form.is_paid}
                onCheckedChange={(checked) => setForm({ ...form, is_paid: checked === true })}
              />
              <label
                htmlFor="isPaid"
                className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
              >
                {t("paidSession")}
              </label>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Info className="w-4 h-4 text-muted-foreground cursor-help" />
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-[300px] text-xs">
                  {t("paidSessionDisclaimer")}
                </TooltipContent>
              </Tooltip>
            </div>
          )}

          {/* Submit */}
          <Button type="submit" variant="primaryGradient" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t("saving")}
              </>
            ) : (
              t("saveChanges")
            )}
          </Button>
        </form>
      </div>
    </div>
  );
};

export default EditSession;

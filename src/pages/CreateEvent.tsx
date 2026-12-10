import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { LocationAutocomplete } from "@/components/ui/LocationAutocomplete";
import { LocationPickerField } from "@/components/spots/LocationPicker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { t, getEventTypes } from "@/lib/i18n";
import { refreshData } from "@/lib/refreshData";
import { ChevronLeft, Loader2, Plus, Trash2 } from "lucide-react";
import { useOwnedGroups } from "@/hooks/useOwnedGroups";
import { useProfile } from "@/hooks/useProfile";
import { notifyGroupActivity } from "@/lib/groupActivityNotifications";
import { CoverImageUpload } from "@/components/ui/CoverImageUpload";
import { localISODate } from "@/lib/format";

interface ScheduleDay {
  day_number: number;
  title: string;
  description: string;
  start_time: string;
  end_time: string;
}

const CreateEvent = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const { ownedGroups, loading: groupsLoading } = useOwnedGroups();
  const { isInstructor } = useProfile();

  const eventTypes = getEventTypes();

  const [form, setForm] = useState({
    title: "",
    description: "",
    event_type: "stage",
    start_date: localISODate(), // iOS date wheel cannot "pick" today unchanged
    end_date: "",
    location: "",
    latitude: null as number | null,
    longitude: null as number | null,
    max_participants: 0,
    is_paid: false,
    is_public: true,
    contact_email: "",
    contact_phone: "",
    contact_url: "",
    group_id: "",
  });

  const [hasSchedule, setHasSchedule] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleDay[]>([]);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);

  const addScheduleDay = () => {
    setSchedule(prev => [...prev, {
      day_number: prev.length + 1,
      title: "",
      description: "",
      start_time: "",
      end_time: "",
    }]);
  };

  const updateScheduleDay = (index: number, field: keyof ScheduleDay, value: string | number) => {
    setSchedule(prev => prev.map((d, i) => i === index ? { ...d, [field]: value } : d));
  };

  const removeScheduleDay = (index: number) => {
    setSchedule(prev => prev.filter((_, i) => i !== index).map((d, i) => ({ ...d, day_number: i + 1 })));
  };

  const handleSubmit = async () => {
    if (!user || !form.title || !form.start_date || !form.end_date) {
      toast({ title: t("fillRequiredFields"), variant: "destructive" });
      return;
    }
    // ISO dates compare as strings. A course saved "10 Dec – 5 Dec" went through.
    if (form.end_date < form.start_date) {
      toast({ title: t("endDateBeforeStart"), variant: "destructive" });
      return;
    }
    if (form.start_date < localISODate()) {
      toast({ title: t("startDateInPast"), variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const { data: event, error } = await supabase
        .from("events")
        .insert({
          title: form.title,
          description: form.description || null,
          event_type: form.event_type,
          start_date: form.start_date,
          end_date: form.end_date,
          location: form.location || null,
          latitude: form.latitude,
          longitude: form.longitude,
          max_participants: form.max_participants,
          is_paid: isInstructor ? form.is_paid : false,
          is_public: form.is_public,
          creator_id: user.id,
          contact_email: form.contact_email || null,
          contact_phone: form.contact_phone || null,
          contact_url: form.contact_url || null,
          group_id: form.group_id || null,
          cover_image_url: coverUrl,
        })
        .select("id")
        .single();

      if (error) throw error;

      if (hasSchedule && schedule.length > 0 && event) {
        const scheduleRows = schedule.filter(s => s.title).map(s => ({
          event_id: event.id,
          day_number: s.day_number,
          title: s.title,
          description: s.description || null,
          start_time: s.start_time || null,
          end_time: s.end_time || null,
        }));
        if (scheduleRows.length > 0) {
          await supabase.from("event_schedule").insert(scheduleRows);
        }
      }

      if (form.group_id) void notifyGroupActivity("event", [event.id]);

      toast({ title: t("eventCreated") });
      void refreshData("events");
      navigate(`/events/${event.id}`);
    } catch (err: any) {
      toast({ title: t("error"), description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppLayout>
      <header className="mb-6 pt-4">
        <div className="flex items-center gap-3 mb-4">
          <button aria-label={t("back")} onClick={() => navigate(-1)} className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center">
            <ChevronLeft className="w-5 h-5 text-foreground" />
          </button>
          <h1 className="text-2xl font-bold text-foreground">{t("createEvent")}</h1>
        </div>
      </header>

      <div className="space-y-5">
        {user && (
          <CoverImageUpload
            currentUrl={coverUrl}
            uploadPath={user.id}
            entity="event"
            onChange={setCoverUrl}
          />
        )}

        {/* Group selector (optional) */}
        {!groupsLoading && ownedGroups.length > 0 && (
          <div className="space-y-2">
            <Label>{t("selectGroup")}</Label>
            <Select
              value={form.group_id || "none"}
              onValueChange={v => setForm(f => ({ ...f, group_id: v === "none" ? "" : v }))}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("selectGroupPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {ownedGroups.map(g => (
                  <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* Event type */}
        <div className="space-y-2">
          <Label>{t("eventType")}</Label>
          <div className="flex gap-2">
            {eventTypes.map(et => (
              <button
                key={et.value}
                onClick={() => setForm(f => ({ ...f, event_type: et.value }))}
                className={`px-4 py-2 rounded-full text-sm border transition-colors ${form.event_type === et.value ? "bg-primary text-primary-foreground border-primary" : "bg-secondary text-foreground border-border"}`}
              >
                {et.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>{t("eventTitle")}</Label>
          <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder={t("eventPlaceholderTitle")} />
        </div>

        <div className="space-y-2">
          <Label>{t("eventDescription")}</Label>
          <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder={t("eventPlaceholderDesc")} rows={4} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>{t("startDate")}</Label>
            <Input type="date" value={form.start_date} min={localISODate()} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} />
          </div>
          <div className="space-y-2">
            <Label>{t("endDate")}</Label>
            <Input type="date" value={form.end_date} min={form.start_date || undefined} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} />
          </div>
        </div>

        <div className="space-y-2">
          <Label>{t("location")}</Label>
          <LocationAutocomplete
            value={form.location}
            onChange={val => setForm(f => ({ ...f, location: val }))}
            onCoordinatesChange={(lat, lng) => setForm(f => ({ ...f, latitude: lat, longitude: lng }))}
          />
        </div>

        <LocationPickerField
          latitude={form.latitude}
          longitude={form.longitude}
          onChange={(lat, lng) => setForm(f => ({ ...f, latitude: lat, longitude: lng }))}
        />

        <div className="space-y-2">
          <Label>{t("maxParticipants")} ({t("unlimitedParticipants")})</Label>
          <Input type="number" min={0} value={form.max_participants} onChange={e => setForm(f => ({ ...f, max_participants: parseInt(e.target.value) || 0 }))} />
        </div>

        {isInstructor && (
          <div className="flex items-center justify-between">
            <Label>{t("paidActivity")}</Label>
            <Switch checked={form.is_paid} onCheckedChange={v => setForm(f => ({ ...f, is_paid: v }))} />
          </div>
        )}

        {/* Contacts */}
        <div className="space-y-3 pt-2 border-t border-border">
          <h3 className="font-semibold text-foreground">{t("contactInfo")}</h3>
          <Input value={form.contact_email} onChange={e => setForm(f => ({ ...f, contact_email: e.target.value }))} placeholder={t("contactEmailPlaceholder")} type="email" />
          <Input value={form.contact_phone} onChange={e => setForm(f => ({ ...f, contact_phone: e.target.value }))} placeholder={t("contactPhonePlaceholder")} type="tel" />
          <Input value={form.contact_url} onChange={e => setForm(f => ({ ...f, contact_url: e.target.value }))} placeholder={t("contactUrlPlaceholder")} type="url" />
        </div>

        {/* Schedule */}
        <div className="space-y-3 pt-2 border-t border-border">
          <div className="flex items-center justify-between">
            <Label>{t("eventSchedule")}</Label>
            <Switch checked={hasSchedule} onCheckedChange={setHasSchedule} />
          </div>
          {hasSchedule && (
            <div className="space-y-3">
              {schedule.map((day, i) => (
                <div key={i} className="p-3 bg-secondary rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{t("dayLabel")} {day.day_number}</span>
                    <button aria-label={t("delete")} onClick={() => removeScheduleDay(i)} className="text-destructive"><Trash2 className="w-4 h-4" /></button>
                  </div>
                  <Input value={day.title} onChange={e => updateScheduleDay(i, "title", e.target.value)} placeholder={t("scheduleDayTitlePlaceholder")} />
                  <Textarea value={day.description} onChange={e => updateScheduleDay(i, "description", e.target.value)} placeholder={t("scheduleDayDetailsPlaceholder")} rows={2} />
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="time" value={day.start_time} onChange={e => updateScheduleDay(i, "start_time", e.target.value)} />
                    <Input type="time" value={day.end_time} onChange={e => updateScheduleDay(i, "end_time", e.target.value)} />
                  </div>
                </div>
              ))}
              <Button variant="outline" onClick={addScheduleDay} className="w-full gap-2">
                <Plus className="w-4 h-4" /> {t("addDay")}
              </Button>
            </div>
          )}
        </div>

        <Button onClick={handleSubmit} disabled={loading} className="w-full">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : t("createEvent")}
        </Button>
      </div>
    </AppLayout>
  );
};

export default CreateEvent;

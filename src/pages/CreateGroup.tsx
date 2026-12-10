import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/lib/i18n";
import { ArrowLeft, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { LocationAutocomplete } from "@/components/ui/LocationAutocomplete";
import { LocationPickerField } from "@/components/spots/LocationPicker";
import { refreshData } from "@/lib/refreshData";

// Focus tags removed per V1 requirements

const CreateGroup = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [groupType, setGroupType] = useState<"community" | "school" | "diving_center">("community");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"open" | "approval">("open");
  const [loading, setLoading] = useState(false);

  const handleGroupTypeChange = (type: "community" | "school" | "diving_center") => {
    setGroupType(type);
  };

  const handleSubmit = async () => {
    if (!user) {
      toast({ title: t("cgMustLogin"), variant: "destructive" });
      return;
    }

    if (!name.trim() || !location.trim()) {
      toast({ title: t("cgFillRequired"), variant: "destructive" });
      return;
    }

    setLoading(true);

    try {
      // Create group
      const { data: group, error: groupError } = await supabase
        .from("groups")
        .insert({
          name: name.trim(),
          location: location.trim(),
          latitude,
          longitude,
          description: description.trim() || null,
          activity_type: "Misto",
          group_type: groupType,
          requires_approval: visibility === "approval",
          is_public: true,
          created_by: user.id,
        })
        .select()
        .single();

      if (groupError) throw groupError;

      // Add creator as admin
      await supabase.from("group_members").insert({
        group_id: group.id,
        user_id: user.id,
        role: "admin",
      });

      toast({ title: t("cgGroupCreated") });
      void refreshData("groups");
      navigate(`/groups/${group.id}`);
    } catch (err) {
      console.error("Error creating group:", err);
      toast({ title: t("cgCreateError"), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppLayout>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button aria-label={t("back")}
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-full bg-muted/30 flex items-center justify-center hover:bg-muted/50 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-foreground" />
        </button>
        <h1 className="text-xl font-bold text-foreground">{t("createGroupTitle")}</h1>
      </div>

      <div className="space-y-6">
        {/* Name */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">{t("cgNameLabel")} *</label>
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={t("groupNamePlaceholder")}
          />
        </div>

        {/* Location */}
        <div className="space-y-2">
          <label htmlFor="group-location" className="text-sm font-medium text-foreground">{t("groupMainZone")} *</label>
          <LocationAutocomplete
            id="group-location"
            allowFreeText
            value={location}
            onChange={setLocation}
            onCoordinatesChange={(lat, lng) => {
              setLatitude(lat);
              setLongitude(lng);
            }}
            placeholder={t("groupLocationPlaceholder")}
          />
          <LocationPickerField
            latitude={latitude}
            longitude={longitude}
            reverseGeocode
            defaultOpen
            title={t("groupLocationPinTitle")}
            hint={t("groupLocationHint")}
            onChange={(lat, lng, label) => {
              setLatitude(lat);
              setLongitude(lng);
              // Fill the zone from the pin only when the user hasn't typed one.
              if (label && !location.trim()) setLocation(label);
            }}
          />
        </div>

        {/* Group Type */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">{t("groupTypeLabel")}</label>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleGroupTypeChange("community")}
              className={`flex-1 min-w-[30%] py-2.5 px-4 rounded-full text-sm font-medium transition-colors ${
                groupType === "community"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/30 text-muted-foreground"
              }`}
            >
              {t("groupTypeCommunity")}
            </button>
            <button
              onClick={() => handleGroupTypeChange("school")}
              className={`flex-1 min-w-[30%] py-2.5 px-4 rounded-full text-sm font-medium transition-colors ${
                groupType === "school"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/30 text-muted-foreground"
              }`}
            >
              {t("groupTypeSchool")}
            </button>
            <button
              onClick={() => handleGroupTypeChange("diving_center")}
              className={`flex-1 min-w-[30%] py-2.5 px-4 rounded-full text-sm font-medium transition-colors ${
                groupType === "diving_center"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/30 text-muted-foreground"
              }`}
            >
              {t("groupTypeDivingCenter")}
            </button>
          </div>
        </div>

        {/* Description */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">{t("groupDescription")}</label>
          <Textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder={t("groupDescPlaceholder")}
            rows={4}
            className="resize-none"
          />
        </div>

        {/* Visibility */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">{t("groupVisibility")}</label>
          <div className="flex gap-2">
            <button
              onClick={() => setVisibility("open")}
              className={`flex-1 py-2.5 px-4 rounded-full text-sm font-medium transition-colors ${
                visibility === "open"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/30 text-muted-foreground"
              }`}
            >
              {t("visibilityOpen")}
            </button>
            <button
              onClick={() => setVisibility("approval")}
              className={`flex-1 py-2.5 px-4 rounded-full text-sm font-medium transition-colors ${
                visibility === "approval"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/30 text-muted-foreground"
              }`}
            >
              {t("visibilityApproval")}
            </button>
          </div>
        </div>

        {/* Submit */}
        <Button
          onClick={handleSubmit}
          disabled={loading || !name.trim() || !location.trim()}
          className="w-full"
          size="lg"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              {t("creating")}
            </>
          ) : (
            t("createGroup")
          )}
        </Button>
      </div>
    </AppLayout>
  );
};

export default CreateGroup;

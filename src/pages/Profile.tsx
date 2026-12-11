import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { usePersonalBests } from "@/hooks/usePersonalBests";
import { useLanguage } from "@/contexts/LanguageContext";
import { t } from "@/lib/i18n";
import { CertificationStatusBadge, CertificationBadge } from "@/components/certification/CertificationStatus";
import { CertificationForm } from "@/components/certification/CertificationForm";
import { PersonalBestsCard } from "@/components/profile/PersonalBestsCard";
import { ProfileEditDialog } from "@/components/profile/ProfileEditDialog";
import { CompleteProfileDialog } from "@/components/profile/CompleteProfileDialog";
import { DeleteAccountDialog } from "@/components/profile/DeleteAccountDialog";
import { MyGroupsSection } from "@/components/profile/MyGroupsSection";

import { AvatarUpload } from "@/components/ui/AvatarUpload";
import { FeedbackSheet } from "@/components/feedback/FeedbackSheet";
import { BlockedUsersSheet } from "@/components/safety/BlockedUsersSheet";
import { fullName, yearsFreediving } from "@/lib/format";
import { 
  Settings, 
  LogOut, 
  MapPin, 
  ChevronLeft,
  Globe,
  Shield,
  Loader2,
  Plus,
  Eye,
  Pencil,
  Mail,
  MessageSquare,
  CalendarPlus,
  Trash2,
  Ban,
  FileText,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const roleLabelKey = {
  regular: "roleRegular",
  certified: "roleCertified",
  instructor: "roleInstructor",
  admin: "roleAdmin",
} as const;

const Profile = () => {
  const { user, signOut } = useAuth();
  const { profile, role, certification, loading, isCertified, isAdmin, updateProfile } = useProfile();
  const { personalBests, upsertPersonalBests, toggleVisibility } = usePersonalBests();
  const { language, setLanguage } = useLanguage();
  const navigate = useNavigate();
  const [certDialogOpen, setCertDialogOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [completeProfileOpen, setCompleteProfileOpen] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);

  // Inline edit state
  const [editField, setEditField] = useState<"name" | "bio" | "location" | "birth_place" | "insurance_provider" | "freediving_since" | "instructor_brevetto_label" | null>(null);
  


  const handleLogout = async () => {
    await signOut();
    navigate("/auth");
  };

  const toggleLanguage = () => {
    setLanguage(language === "it" ? "en" : "it");
  };

  const handleFieldSave = async (value: string, lastName?: string) => {
    if (!editField) return;
    const update: Record<string, any> = {};
    if (editField === "name") {
      update.name = value;
      if (lastName) update.last_name = lastName;
    }
    else if (editField === "bio") update.bio = value || null;
    else if (editField === "location") update.location = value || null;
    else if (editField === "birth_place") update.birth_place = value || null;
    else if (editField === "insurance_provider") update.insurance_provider = value || null;
    else if (editField === "freediving_since") {
      const yr = parseInt(value, 10);
      update.freediving_since = !isNaN(yr) ? yr : null;
    }
    else if (editField === "instructor_brevetto_label") update.instructor_brevetto_label = value || null;
    await updateProfile(update);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  // A signed-in user with no profile row still needs to finish onboarding.
  if (!profile) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-muted-foreground">
          {language === "it"
            ? "Completa il tuo profilo per continuare."
            : "Complete your profile to continue."}
        </p>
        <Button onClick={() => navigate("/onboarding")}>
          {language === "it" ? "Completa il profilo" : "Complete profile"}
        </Button>
      </div>
    );
  }


  const needsProfileCompletion = !profile.last_name || !profile.birth_date;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 bg-background/80 backdrop-blur-sm border-b px-4 pb-3 flex items-center gap-3 z-10 safe-area-top">
        <button aria-label={t("back")}
          onClick={() => navigate("/community")}
          className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center"
        >
          <ChevronLeft className="w-5 h-5 text-foreground" />
        </button>
        <h1 className="font-semibold text-lg">{t("profile")}</h1>
      </header>

      <div className="px-4 py-6 max-w-[430px] mx-auto">
        {/* Profile completion banner for existing users */}
        {needsProfileCompletion && (
          <button
            onClick={() => setCompleteProfileOpen(true)}
            className="w-full mb-4 rounded-xl border border-primary bg-primary p-4 text-left flex items-center gap-3 shadow-md hover:opacity-95 transition-opacity"
          >
            <div className="w-10 h-10 rounded-full bg-primary-foreground/20 flex items-center justify-center shrink-0">
              <Pencil className="w-4 h-4 text-primary-foreground" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-primary-foreground">
                Completa il tuo profilo
              </p>
              <p className="text-xs text-primary-foreground/80">
                Aggiungi cognome e data di nascita.
              </p>
            </div>
          </button>
        )}

        {/* Profile card */}
        <div className="card-session !rounded-2xl !p-6 text-center mb-6">
          {/* Tappable Avatar */}
          <div className="flex justify-center mb-4">
            <AvatarUpload
              currentUrl={profile.avatar_url}
              name={profile.name}
              uploadPath={user.id}
              onUpload={async (url) => {
                await updateProfile({ avatar_url: url });
              }}
              size="lg"
            />
          </div>
          
          {/* Tappable Name */}
          <button
            onClick={() => setEditField("name")}
            className="inline-flex items-center gap-1.5 group mx-auto"
          >
            <h2 className="text-xl font-bold text-card-foreground">{fullName(profile, profile.name)}</h2>
            <Pencil className="w-3.5 h-3.5 text-[hsl(var(--card-muted))] opacity-0 group-hover:opacity-100 transition-opacity" />
          </button>
          
          {/* Location: tappable or add button */}
          {profile.location ? (
            <button
              onClick={() => setEditField("location")}
              className="flex items-center justify-center gap-1 mt-1 group mx-auto"
            >
              <MapPin className="w-3.5 h-3.5 text-[hsl(var(--card-muted))]" />
              <span className="text-sm text-[hsl(var(--card-muted))]">{profile.location}</span>
              <Pencil className="w-3 h-3 text-[hsl(var(--card-muted))] opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          ) : (
            <button
              onClick={() => setEditField("location")}
              className="flex items-center justify-center gap-1 mt-2 text-sm text-primary mx-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              {language === "it" ? "Aggiungi località" : "Add location"}
            </button>
          )}

          {/* Place of birth: printed on registers and libretti (L. 70/2026) */}
          <button
            onClick={() => setEditField("birth_place")}
            className="flex items-center justify-center gap-1 mt-1 group mx-auto"
          >
            {profile.birth_place ? (
              <span className="text-sm text-[hsl(var(--card-muted))]">
                {t("bornIn", { place: profile.birth_place })}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-sm text-primary">
                <Plus className="w-3.5 h-3.5" />
                {t("addBirthPlace")}
              </span>
            )}
          </button>

          {/* Bio: tappable or add button */}
          {profile.bio ? (
            <button
              onClick={() => setEditField("bio")}
              className="block w-full text-left mt-3 group"
            >
              <p className="text-sm text-[hsl(var(--card-muted))] leading-relaxed">{profile.bio}</p>
              <span className="text-xs text-primary opacity-0 group-hover:opacity-100 transition-opacity">
                {language === "it" ? "Modifica" : "Edit"}
              </span>
            </button>
          ) : (
            <button
              onClick={() => setEditField("bio")}
              className="flex items-center justify-center gap-1 mt-3 text-sm text-primary mx-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              {language === "it" ? "Aggiungi bio" : "Add bio"}
            </button>
          )}

          {/* Freediving since */}
          {yearsFreediving(profile.freediving_since) !== null ? (
            <button
              onClick={() => setEditField("freediving_since")}
              className="flex items-center justify-center gap-1 mt-2 group mx-auto"
            >
              <span className="text-sm text-[hsl(var(--card-muted))]">
                🌊 {yearsFreediving(profile.freediving_since)} {t("yearsFreediving")} ({language === "it" ? "dal" : "since"} {profile.freediving_since})
              </span>
              <Pencil className="w-3 h-3 text-[hsl(var(--card-muted))] opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          ) : (
            <button
              onClick={() => setEditField("freediving_since")}
              className="flex items-center justify-center gap-1 mt-2 text-sm text-primary mx-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              {t("addFreedivingYears")}
            </button>
          )}

          <div className="flex items-center justify-center gap-2 mt-3">
            {isCertified && <CertificationBadge certified={true} />}
            <span className="text-xs text-[hsl(var(--card-muted))] bg-[hsl(var(--badge-blue-bg))] px-2 py-1 rounded-full">
              {t(roleLabelKey[role])}
            </span>
          </div>

          {certification && (certification.status === "approved") && (
            <p className="text-sm text-[hsl(var(--card-muted))] mt-2">
              {certification.agency} · {certification.level}
            </p>
          )}
        </div>

        {/* Certification Status */}
        <div className="mb-6">
          <h3 className="text-sm font-medium text-muted-foreground mb-3">{t("certification")}</h3>
          <CertificationStatusBadge status={certification?.status || null} />
          
          {(!certification || certification.status !== "approved") && (
            <Button
              variant="outline"
              className="w-full mt-3"
              onClick={() => setCertDialogOpen(true)}
            >
              <Plus className="w-4 h-4" />
              {t("submitCertification")}
            </Button>
          )}

          {role === "instructor" && (
            <button
              onClick={() => setEditField("instructor_brevetto_label")}
              className="w-full mt-3 card-session !rounded-xl !p-3 text-left flex items-center gap-2 group"
            >
              <Shield className="w-4 h-4 text-primary shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-[hsl(var(--card-muted))]">
                  {language === "it" ? "Brevetto istruttore" : "Instructor certification"}
                </p>
                <p className="text-sm text-card-foreground truncate">
                  {(profile as any).instructor_brevetto_label || (language === "it" ? "Aggiungi brevetto" : "Add certification")}
                </p>
              </div>
              <Pencil className="w-3.5 h-3.5 text-[hsl(var(--card-muted))] opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          )}
        </div>

        {/* Personal Bests */}
        <div className="mb-6">
          <PersonalBestsCard
            pbs={personalBests}
            editable
            onToggleVisibility={(show) => toggleVisibility(show)}
            onSaveField={async (key, value) => {
              await upsertPersonalBests({ [key]: value });
            }}
          />
        </div>

        {/* Schools / clubs / groups I belong to */}
        <MyGroupsSection />

        {/* Settings */}
        <div className="card-session !rounded-2xl !p-0 overflow-hidden">
          <button
            onClick={() => setFeedbackOpen(true)}
            className="w-full p-4 flex items-center gap-3 hover:bg-[hsl(var(--badge-blue-bg))] transition-colors border-b border-[hsl(var(--card-border))]"
          >
            <MessageSquare className="w-5 h-5 text-primary" />
            <span className="text-card-foreground font-medium">{t("sendFeedback")}</span>
          </button>

          <button
            onClick={() => setBlockedOpen(true)}
            className="w-full p-4 flex items-center gap-3 hover:bg-[hsl(var(--badge-blue-bg))] transition-colors border-b border-[hsl(var(--card-border))]"
          >
            <Ban className="w-5 h-5 text-primary" />
            <span className="text-card-foreground font-medium">{t("safetyBlockedUsers")}</span>
          </button>

          <button
            onClick={() => navigate("/terms")}
            className="w-full p-4 flex items-center gap-3 hover:bg-[hsl(var(--badge-blue-bg))] transition-colors border-b border-[hsl(var(--card-border))]"
          >
            <FileText className="w-5 h-5 text-primary" />
            <span className="text-card-foreground font-medium">{t("termsLinkLabel")}</span>
          </button>

          {isAdmin && (
            <button
              onClick={() => navigate("/admin")}
              className="w-full p-4 flex items-center gap-3 hover:bg-[hsl(var(--badge-blue-bg))] transition-colors border-b border-[hsl(var(--card-border))]"
            >
              <Shield className="w-5 h-5 text-primary" />
              <span className="text-card-foreground font-medium">{t("adminDashboard")}</span>
            </button>
          )}

          {/* Insurance Toggle */}
          <div className="w-full p-4 flex items-center gap-3 border-b border-[hsl(var(--card-border))]">
            <Shield className="w-5 h-5 text-[hsl(var(--card-muted))]" />
            <div className="flex-1">
              <span className="text-card-foreground">{t("hasInsurance")}</span>
              {profile.has_insurance && (
                <button
                  onClick={() => setEditField("insurance_provider" as any)}
                  className="block text-xs text-primary mt-0.5 group"
                >
                  {profile.insurance_provider || (language === "it" ? "Aggiungi ente" : "Add provider")}
                </button>
              )}
            </div>
            <Switch
              checked={profile.has_insurance}
              onCheckedChange={async (checked) => {
                await updateProfile({ 
                  has_insurance: checked,
                  insurance_provider: checked ? profile.insurance_provider : null,
                });
              }}
            />
          </div>

          {/* Search Visibility Toggle */}
          <div className="w-full p-4 flex items-center gap-3 border-b border-[hsl(var(--card-border))]">
            <Eye className="w-5 h-5 text-[hsl(var(--card-muted))]" />
            <div className="flex-1">
              <span className="text-card-foreground">{language === "it" ? "Visibile nella ricerca" : "Visible in search"}</span>
              <p className="text-xs text-[hsl(var(--card-muted))] mt-0.5">
                {language === "it" 
                  ? "Altri utenti possono trovarti cercando il tuo nome"
                  : "Other users can find you by searching your name"}
              </p>
            </div>
            <Switch
              checked={profile.search_visibility}
              onCheckedChange={async (checked) => {
                await updateProfile({ search_visibility: checked });
              }}
            />
          </div>

          {/* Marketing consent toggle */}
          <div className="w-full p-4 flex items-center gap-3 border-b border-[hsl(var(--card-border))]">
            <Mail className="w-5 h-5 text-[hsl(var(--card-muted))]" />
            <div className="flex-1 min-w-0">
              <span className="text-card-foreground">{t("profileMarketingLabel")}</span>
              <p className="text-xs text-[hsl(var(--card-muted))] mt-0.5">
                {t("profileMarketingHelp")}
              </p>
              <Link
                to="/privacy"
                className="text-xs text-primary hover:underline mt-1 inline-block"
              >
                {t("profileMarketingReadPolicy")}
              </Link>
            </div>
            <Switch
              checked={!!profile.marketing_consent}
              onCheckedChange={async (checked) => {
                await updateProfile({ marketing_consent: checked });
              }}
            />
          </div>

          {/* Chat email notifications toggle */}
          <div className="w-full p-4 flex items-center gap-3 border-b border-[hsl(var(--card-border))]">
            <MessageSquare className="w-5 h-5 text-[hsl(var(--card-muted))]" />
            <div className="flex-1 min-w-0">
              <span className="text-card-foreground">
                {language === "it" ? "Email per messaggi non letti" : "Unread chat emails"}
              </span>
              <p className="text-xs text-[hsl(var(--card-muted))] mt-0.5">
                {language === "it"
                  ? "Ricevi una email quando hai messaggi non letti dopo alcuni minuti"
                  : "Get an email when you have unread messages after a few minutes"}
              </p>
            </div>
            <Switch
              checked={profile.email_notify_chat !== false}
              onCheckedChange={async (checked) => {
                await updateProfile({ email_notify_chat: checked });
              }}
            />
          </div>

          {/* Group activity email notifications toggle (push follows push_notify_social) */}
          <div className="w-full p-4 flex items-center gap-3 border-b border-[hsl(var(--card-border))]">
            <CalendarPlus className="w-5 h-5 text-[hsl(var(--card-muted))]" />
            <div className="flex-1 min-w-0">
              <span className="text-card-foreground">{t("profileGroupActivityEmailLabel")}</span>
              <p className="text-xs text-[hsl(var(--card-muted))] mt-0.5">
                {t("profileGroupActivityEmailHelp")}
              </p>
            </div>
            <Switch
              checked={profile.email_notify_group_activity !== false}
              onCheckedChange={async (checked) => {
                await updateProfile({ email_notify_group_activity: checked });
              }}
            />
          </div>


          <button
            onClick={toggleLanguage}
            className="w-full p-4 flex items-center gap-3 hover:bg-[hsl(var(--badge-blue-bg))] transition-colors border-b border-[hsl(var(--card-border))]"
          >
            <Globe className="w-5 h-5 text-[hsl(var(--card-muted))]" />
            <div className="flex-1 text-left">
              <span className="text-card-foreground">Lingua / Language</span>
            </div>
            <span className="text-sm text-[hsl(var(--card-muted))] uppercase">{language}</span>
          </button>

          <button
            onClick={handleLogout}
            className="w-full p-4 flex items-center gap-3 hover:bg-destructive/10 transition-colors text-destructive border-b border-[hsl(var(--card-border))]"
          >
            <LogOut className="w-5 h-5" />
            <span>{t("logout")}</span>
          </button>

          {/* Required by Apple 5.1.1(v) and Google Play: an account created in
              the app must be deletable from inside the app, and the option has
              to be easy to find. */}
          <button
            onClick={() => setDeleteAccountOpen(true)}
            className="w-full p-4 flex items-center gap-3 hover:bg-destructive/10 transition-colors text-destructive"
          >
            <Trash2 className="w-5 h-5" />
            <span>{t("deleteAccount")}</span>
          </button>
        </div>
      </div>

      <DeleteAccountDialog open={deleteAccountOpen} onOpenChange={setDeleteAccountOpen} />

      {/* Inline Edit Dialog */}
      <ProfileEditDialog
        open={editField !== null}
        onOpenChange={(open) => { if (!open) setEditField(null); }}
        field={editField || "name"}
        currentValue={
          editField === "name" ? profile.name :
          editField === "bio" ? (profile.bio || "") :
          editField === "location" ? (profile.location || "") :
          editField === "birth_place" ? (profile.birth_place || "") :
          editField === "insurance_provider" ? (profile.insurance_provider || "") :
          editField === "freediving_since" ? (profile.freediving_since?.toString() || "") :
          editField === "instructor_brevetto_label" ? ((profile as any).instructor_brevetto_label || "") : ""
        }
        currentLastName={profile.last_name ?? ""}
        onSave={handleFieldSave}
      />

      <CompleteProfileDialog
        open={completeProfileOpen}
        onOpenChange={setCompleteProfileOpen}
        initialLastName={profile.last_name}
        initialBirthDate={profile.birth_date}
        onSave={async ({ last_name, birth_date }) => {
          await updateProfile({ last_name, birth_date });
        }}
      />

      {/* Certification Dialog */}
      <Dialog open={certDialogOpen} onOpenChange={setCertDialogOpen}>
        <DialogContent className="max-w-[400px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("submitCertification")}</DialogTitle>
          </DialogHeader>
          <CertificationForm
            onSuccess={() => setCertDialogOpen(false)}
            onCancel={() => setCertDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <FeedbackSheet open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      <BlockedUsersSheet open={blockedOpen} onOpenChange={setBlockedOpen} />
    </div>
  );
};

export default Profile;

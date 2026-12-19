import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { getCurrentPosition } from "@/lib/platform";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LocationAutocomplete } from "@/components/ui/LocationAutocomplete";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { t } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { ensureProfile } from "@/lib/ensureProfile";
import { TERMS_VERSION } from "@/lib/termsOfUse";
import { useQueryClient } from "@tanstack/react-query";
import { fullName, isValidFreedivingYear } from "@/lib/format";
import { usePersonalBests } from "@/hooks/usePersonalBests";
import { PersonalBestsForm } from "@/components/profile/PersonalBestsForm";
import { 
  User, 
  MapPin, 
  Award, 
  Shield, 
  ChevronLeft, 
  ChevronRight,
  Check,
  Upload,
  AlertTriangle,
  Loader2,
  Navigation,
  Trophy,
  Lock,
} from "lucide-react";
import { CERTIFICATION_AGENCIES } from "@/lib/certificationAgencies";

type Step = 1 | 2 | 3 | 4 | 5 | 6;

const PRIVACY_POLICY_PATH = "/privacy";
const TERMS_PATH = "/terms";

const certificationAgencies = [...CERTIFICATION_AGENCIES, "Altro"];

const Onboarding = () => {
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [birthPlace, setBirthPlace] = useState("");
  const [isCertified, setIsCertified] = useState<boolean | null>(null);
  const [agency, setAgency] = useState("");
  const [level, setLevel] = useState("");
  const [certId, setCertId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [hasInsurance, setHasInsurance] = useState(false);
  const [insuranceProvider, setInsuranceProvider] = useState("");
  const [freedivingSince, setFreedivingSince] = useState("");
  const [certDisclaimerAccepted, setCertDisclaimerAccepted] = useState(false);
  const [safetyDisclaimerAccepted, setSafetyDisclaimerAccepted] = useState(false);
  const [isInstructor, setIsInstructor] = useState(false);
  // Step 6 — Privacy
  const [privacyPolicyAccepted, setPrivacyPolicyAccepted] = useState(false);
  const [privacyPurpose1, setPrivacyPurpose1] = useState(false);
  const [privacyPurpose2, setPrivacyPurpose2] = useState(false);
  const [privacyCompliance, setPrivacyCompliance] = useState(false);
  const [privacyMarketing, setPrivacyMarketing] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const privacyComplete =
    privacyPolicyAccepted && privacyPurpose1 && privacyPurpose2 && privacyCompliance && termsAccepted;
  
  const { user } = useAuth();
  const { profile, submitCertification, refreshProfile } = useProfile();
  const queryClient = useQueryClient();
  const { personalBests, upsertPersonalBests } = usePersonalBests();
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleUseMyLocation = async () => {
    setLocationLoading(true);
    try {
      const { latitude, longitude } = await getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 10000,
      });
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=it`
      );
      const data = await response.json();

      const city = data.address?.city || data.address?.town || data.address?.village || data.address?.municipality;
      const state = data.address?.state || data.address?.region;
      const locationStr = [city, state].filter(Boolean).join(", ");
      
      if (locationStr) {
        setLocation(locationStr);
        toast({
          title: t("locationDetected"),
          description: locationStr,
        });
      } else {
        toast({
          title: t("locationNotFound"),
          description: t("insertLocationManually"),
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Geolocation error:", error);
      toast({
        title: t("cannotDetectLocation"),
        description: t("grantLocationPermission"),
        variant: "destructive",
      });
    } finally {
      setLocationLoading(false);
    }
  };


  useEffect(() => {
    if (profile) {
      setName(profile.name || "");
      setLocation(profile.location || "");
      setBirthPlace(profile.birth_place || "");
    }
  }, [profile]);

  // Registration already collects first/last name, so onboarding only asks for
  // it when the stored value is unusable (empty, or the email local part that
  // profile creation falls back to for accounts without name metadata).
  const emailLocalPart = (profile?.email || "").split("@")[0].trim();
  const storedName = (profile?.name || "").trim();
  const needsName =
    !!profile &&
    (!storedName ||
      (!!emailLocalPart && storedName.toLowerCase() === emailLocalPart.toLowerCase()));
  const displayName = fullName(profile, "");

  const handleNext = () => {
    if (step === 1) {
      if (needsName && !name.trim()) {
        toast({
          title: t("nameRequired"),
          description: t("nameRequiredDesc"),
          variant: "destructive",
        });
        return;
      }
      if (!location.trim()) {
        toast({
          title: t("locationRequired"),
          description: t("locationRequiredDesc"),
          variant: "destructive",
        });
        return;
      }
      // Registers and libretti print "luogo e data di nascita" (L. 70/2026).
      if (!birthPlace.trim()) {
        toast({
          title: t("birthPlaceRequired"),
          description: t("birthPlaceRequiredDesc"),
          variant: "destructive",
        });
        return;
      }
      // The field stores the year freediving started. Testers read the old
      // "how long?" label as a number of years, so "5" became "2021 years".
      if (freedivingSince.trim() && !isValidFreedivingYear(freedivingSince)) {
        toast({
          title: t("freedivingSinceYear"),
          description: t("freedivingYearInvalid", { max: new Date().getFullYear() }),
          variant: "destructive",
        });
        return;
      }
    }

    if (step === 2 && isCertified === null) {
      toast({
        title: t("selectAnOption"),
        description: t("selectAnOptionDesc"),
        variant: "destructive",
      });
      return;
    }

    if (step === 3 && isCertified === true) {
      if (!agency) {
        toast({
          title: t("agencyRequired"),
          description: t("agencyRequiredDesc"),
          variant: "destructive",
        });
        return;
      }
      if (!level.trim()) {
        toast({
          title: t("levelRequired"),
          description: t("levelRequiredDesc"),
          variant: "destructive",
        });
        return;
      }
      if (!certDisclaimerAccepted) {
        toast({
          title: t("certDisclaimerRequired"),
          variant: "destructive",
        });
        return;
      }
    }

    if (step === 5 && !safetyDisclaimerAccepted) {
      return;
    }

    if (step < 6) {
      if (step === 2 && isCertified === false) {
        setStep(4);
      } else if (step === 2 && isCertified === true) {
        setStep(3);
      } else {
        setStep((step + 1) as Step);
      }
    }
  };

  const handleBack = () => {
    if (step === 6) {
      setStep(5);
    } else if (step === 5 && isCertified === false) {
      setStep(4);
    } else if (step === 4 && isCertified === false) {
      setStep(2);
    } else if (step > 1) {
      setStep((step - 1) as Step);
    }
  };

  const handleComplete = async () => {
    if (!user) return;
    
    setSaving(true);

    try {
      const profileFields = {
        // Never overwrite the name captured at registration; only send it when
        // onboarding actually asked for it.
        ...(needsName ? { name } : {}),
        location: location || null,
        bio: bio.trim() || null,
        has_insurance: hasInsurance,
        insurance_provider: hasInsurance ? (insuranceProvider.trim() || null) : null,
        freediving_since: isValidFreedivingYear(freedivingSince) ? parseInt(freedivingSince, 10) : null,
        marketing_consent: privacyMarketing,
        birth_place: birthPlace.trim() || null,
      };

      const saveProfile = () =>
        supabase
          .from("profiles")
          .update(profileFields)
          .eq("user_id", user.id)
          .select("id");

      let { data: savedRows, error: profileError } = await saveProfile();

      // Updating zero rows is not an error for PostgREST, so a missing profile
      // row would silently swallow onboarding. Create it, then retry once.
      if (!profileError && (!savedRows || savedRows.length === 0)) {
        await ensureProfile();
        ({ data: savedRows, error: profileError } = await saveProfile());
      }

      if (profileError) {
        throw profileError;
      }

      if (!savedRows || savedRows.length === 0) {
        throw new Error("Profile row could not be created");
      }

      // Terms of use (zero tolerance, App Store 1.2): recorded with the version accepted.
      const { error: termsError } = await supabase.from("terms_acceptances").upsert(
        { user_id: user.id, version: TERMS_VERSION, accepted_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
      if (termsError) throw termsError;



      if (isCertified && agency && level) {
        let documentUrl: string | undefined;

        if (file) {
          const fileExt = file.name.split(".").pop();
          const filePath = `${user.id}/${Date.now()}.${fileExt}`;

          const { error: uploadError } = await supabase.storage
            .from("certifications")
            .upload(filePath, file);

          if (uploadError) {
            console.error("Upload error:", uploadError);
          } else {
            const { data: urlData } = supabase.storage
              .from("certifications")
              .getPublicUrl(filePath);
            documentUrl = urlData.publicUrl;
          }
        }

        await submitCertification({
          agency,
          level,
          certification_id: certId || undefined,
          document_url: documentUrl,
          isInstructor,
        });
      }

      await refreshProfile();
      // TermsGate cached "not accepted" while onboarding was open.
      await queryClient.invalidateQueries({ queryKey: ["terms-acceptance"] });
      
      toast({
        title: t("profileCompleted"),
        description: t("welcomeToApneaMate"),
      });
      
      navigate("/community");
    } catch (error) {
      console.error("Error completing onboarding:", error);
      toast({
        title: t("error"),
        description: t("cannotSaveProfile"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && selectedFile.size <= 5 * 1024 * 1024) {
      setFile(selectedFile);
    } else if (selectedFile) {
      toast({
        title: t("fileTooLarge"),
        description: t("fileTooLargeDesc"),
        variant: "destructive",
      });
    }
  };

  const stepIcons = {
    1: User,
    2: Award,
    3: Award,
    4: Trophy,
    5: Shield,
    6: Lock,
  };

  const StepIcon = stepIcons[step];
  const totalSteps = 6;

  return (
    <div
      className="min-h-screen bg-background flex flex-col px-6"
      // Clear the status bar (edge-to-edge Android, iPhone notch) and the
      // gesture bar; a flat py-8 put the progress bar under the clock.
      style={{
        paddingTop: "max(2rem, calc(env(safe-area-inset-top) + 1rem))",
        paddingBottom: "max(2rem, calc(env(safe-area-inset-bottom) + 1rem))",
      }}
    >
      <div className="w-full max-w-[380px] mx-auto flex-1 flex flex-col">
        {/* Progress */}
        <div className="flex items-center gap-2 mb-8">
          {[1, 2, 3, 4, 5, 6].map((s) => (
            <div
              key={s}
              className={`h-1 flex-1 rounded-full transition-colors ${
                s <= step ? "bg-primary" : "bg-border"
              }`}
            />
          ))}
        </div>

        {/* Step icon and title */}
        <div className="text-center mb-8 animate-fade-in">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
            <StepIcon className="w-7 h-7 text-primary" />
          </div>
          <h1 className="text-xl font-bold text-foreground">
            {step === 1 && t("onboardingStep1")}
            {step === 2 && t("onboardingStep2")}
            {step === 3 && t("onboardingStep3")}
            {step === 4 && t("onboardingStepPB")}
            {step === 5 && t("onboardingStep4")}
            {step === 6 && t("onboardingStep6")}
          </h1>
        </div>

        {/* Step content */}
        <div className="flex-1 animate-fade-in">
          {step === 1 && (
            <div className="space-y-4">
              {needsName ? (
                <div className="space-y-2">
                  <Label htmlFor="name">{t("yourName")}</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("namePlaceholder")}
                    className="rounded-xl h-12"
                  />
                </div>
              ) : (
                displayName && (
                  <div className="rounded-xl border border-border bg-card px-4 py-3">
                    <p className="text-xs text-muted">{t("onboardingSignedInAs")}</p>
                    <p className="text-sm font-semibold text-card-foreground">{displayName}</p>
                  </div>
                )
              )}

              <div className="space-y-2">
                <Label htmlFor="bio">Bio</Label>
                <textarea
                  id="bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder={t("bioPlaceholder")}
                  maxLength={300}
                  className="w-full rounded-xl border border-input bg-background px-3 py-3 text-base md:text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none h-24"
                />
                <p className="text-xs text-muted text-right">{bio.length}/300</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="freedivingSince">{t("freedivingSinceYear")}</Label>
                <Input
                  id="freedivingSince"
                  type="number"
                  min={1950}
                  max={new Date().getFullYear()}
                  value={freedivingSince}
                  onChange={(e) => setFreedivingSince(e.target.value)}
                  placeholder={t("freedivingYearPlaceholder")}
                  className="rounded-xl h-12"
                />
                {isValidFreedivingYear(freedivingSince) && (
                  <p className="text-xs text-muted">
                    {Math.max(0, new Date().getFullYear() - parseInt(freedivingSince, 10))} {t("yearsFreediving")}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="location">{t("location")}</Label>
                <div className="flex gap-2">
                  <LocationAutocomplete
                    value={location}
                    onChange={setLocation}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-12 w-12 rounded-xl flex-shrink-0"
                    onClick={handleUseMyLocation}
                    disabled={locationLoading}
                    title={t("useMyLocation")}
                  >
                    {locationLoading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Navigation className="w-5 h-5" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="birthPlace">{t("birthPlace")}</Label>
                <Input
                  id="birthPlace"
                  value={birthPlace}
                  onChange={(e) => setBirthPlace(e.target.value)}
                  placeholder={t("birthPlacePlaceholder")}
                  maxLength={80}
                  autoComplete="off"
                  className="rounded-xl h-12"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <p className="text-center text-muted mb-6">{t("areCertified")}</p>
              
              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => setIsCertified(true)}
                  className={`p-6 rounded-2xl border-2 transition-all ${
                    isCertified === true
                      ? "border-primary bg-primary/10"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <Check className={`w-8 h-8 mx-auto mb-2 ${
                    isCertified === true ? "text-primary" : "text-muted"
                  }`} />
                  <span className={`text-lg font-medium ${
                    isCertified === true ? "text-primary" : "text-foreground"
                  }`}>
                    {t("yes")}
                  </span>
                </button>

                <button
                  onClick={() => { setIsCertified(false); setIsInstructor(false); }}
                  className={`p-6 rounded-2xl border-2 transition-all ${
                    isCertified === false
                      ? "border-primary bg-primary/10"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <User className={`w-8 h-8 mx-auto mb-2 ${
                    isCertified === false ? "text-primary" : "text-muted"
                  }`} />
                  <span className={`text-lg font-medium ${
                    isCertified === false ? "text-primary" : "text-foreground"
                  }`}>
                    {t("no")}
                  </span>
                </button>
              </div>

              {/* Instructor checkbox - visible only when certified */}
              {isCertified === true && (
                <div className="mt-4 flex items-center gap-3 p-4 rounded-2xl border border-border">
                  <input
                    type="checkbox"
                    id="isInstructor"
                    checked={isInstructor}
                    onChange={(e) => setIsInstructor(e.target.checked)}
                    className="h-4 w-4 rounded border-primary text-primary focus:ring-primary"
                  />
                  <Label htmlFor="isInstructor" className="cursor-pointer text-sm font-medium">
                    {t("iAmInstructor")}
                  </Label>
                </div>
              )}

              {/* Insurance section */}
              <div className="mt-6 p-4 rounded-2xl border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="w-5 h-5 text-primary" />
                    <span className="text-sm font-medium text-foreground">{t("hasInsurance")}</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hasInsurance}
                    onClick={() => {
                      setHasInsurance(!hasInsurance);
                      if (hasInsurance) setInsuranceProvider("");
                    }}
                    className={`peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${hasInsurance ? "bg-primary" : "bg-input"}`}
                  >
                    <span className={`pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform ${hasInsurance ? "translate-x-5" : "translate-x-0"}`} />
                  </button>
                </div>
                {hasInsurance && (
                  <Input
                    value={insuranceProvider}
                    onChange={(e) => setInsuranceProvider(e.target.value)}
                    placeholder={t("insuranceExample")}
                    className="rounded-xl h-12"
                    maxLength={100}
                  />
                )}
              </div>
            </div>
          )}

          {step === 3 && isCertified && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>{t("certificationAgency")}</Label>
                <div className="grid grid-cols-2 gap-2">
                  {certificationAgencies.map((a) => (
                    <button
                      key={a}
                      onClick={() => setAgency(a)}
                      className={`py-3 px-4 rounded-xl border text-sm font-medium transition-all ${
                        agency === a
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border hover:border-primary/50"
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="level">{t("certificationLevel")}</Label>
                <Input
                  id="level"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  placeholder={t("certLevelPlaceholder")}
                  className="rounded-xl h-12"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="certId">{t("certificationId")}</Label>
                <Input
                  id="certId"
                  value={certId}
                  onChange={(e) => setCertId(e.target.value)}
                  placeholder={t("certIdPlaceholder")}
                  className="rounded-xl h-12"
                />
              </div>

              <div className="space-y-2">
                <Label>{t("uploadCertificate")}</Label>
                <label className="block w-full h-20 rounded-xl border-2 border-dashed border-border hover:border-primary/50 flex items-center justify-center gap-2 text-muted hover:text-primary transition-colors cursor-pointer">
                  <Upload className="w-5 h-5" />
                  <span className="text-sm">{file ? file.name : t("uploadDocument")}</span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Certification disclaimer */}
              <div className="mt-4 space-y-3">
                <div className="max-h-40 overflow-y-auto p-3 rounded-xl bg-muted/10 border border-border text-xs text-foreground leading-relaxed">
                  {t("certDisclaimer")}
                </div>
                <div className="flex items-start gap-3 p-3 rounded-2xl border border-border">
                  <input
                    type="checkbox"
                    id="certDisclaimer"
                    checked={certDisclaimerAccepted}
                    onChange={(e) => setCertDisclaimerAccepted(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-border accent-primary flex-shrink-0"
                  />
                  <label htmlFor="certDisclaimer" className="text-sm text-foreground leading-relaxed cursor-pointer">
                    {t("certDisclaimerAccept")}
                  </label>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <p className="text-sm text-muted text-center mb-2">
                {t("updateLater")}
              </p>
              <PersonalBestsForm
                personalBests={personalBests}
                onSave={async (values) => {
                  const result = await upsertPersonalBests(values);
                  if (!result.error) {
                    setStep(5);
                  }
                  return result;
                }}
                compact
              />
            </div>
          )}

          {step === 5 && (
            <div className="space-y-6">
              <div className="p-5 rounded-2xl bg-warning-light border border-warning/20">
                <div className="flex gap-3">
                  <AlertTriangle className="w-6 h-6 text-warning flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-warning-foreground mb-1">
                      {t("safetyTitle")}
                    </h3>
                    <p className="text-sm text-warning-foreground/80">
                      {t("safetyMessage")}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-secondary border border-border">
                <p className="text-sm text-foreground">
                  {t("safetyDisclaimer")}
                </p>
              </div>

              <div className="space-y-3">
                <div className="max-h-40 overflow-y-auto p-3 rounded-xl bg-muted/10 border border-border text-xs text-foreground leading-relaxed">
                  {t("platformLiabilityDisclaimer")}
                </div>
                <div className="flex items-start gap-3 p-3 rounded-2xl border border-border">
                  <input
                    type="checkbox"
                    id="safetyDisclaimer"
                    checked={safetyDisclaimerAccepted}
                    onChange={(e) => setSafetyDisclaimerAccepted(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-border accent-primary flex-shrink-0"
                  />
                  <label htmlFor="safetyDisclaimer" className="text-sm text-foreground leading-relaxed cursor-pointer">
                    {t("platformLiabilityAccept")}
                  </label>
                </div>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-warning-light border border-warning/20">
                <div className="flex gap-3">
                  <AlertTriangle className="w-6 h-6 text-warning flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-warning-foreground mb-1">
                      {t("privacyImportantTitle")}
                    </h3>
                    <p className="text-sm text-warning-foreground/80">
                      {t("privacyImportantDesc")}
                    </p>
                  </div>
                </div>
              </div>

              {/* Checkbox A — mandatory, with link */}
              <div className="flex items-start gap-3 p-3 rounded-2xl border border-border">
                <input
                  type="checkbox"
                  id="privA"
                  checked={privacyPolicyAccepted}
                  onChange={(e) => setPrivacyPolicyAccepted(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-border accent-primary flex-shrink-0"
                />
                <label htmlFor="privA" className="text-sm text-foreground leading-relaxed cursor-pointer">
                  {t("privacyCheckboxA_part1")}
                  <Link
                    to={PRIVACY_POLICY_PATH}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {t("privacyPolicyLinkLabel")}
                  </Link>
                  {t("privacyCheckboxA_part2")}
                </label>
              </div>

              {/* Checkbox B — purpose 1, mandatory */}
              <div className="flex items-start gap-3 p-3 rounded-2xl border border-border">
                <input
                  type="checkbox"
                  id="privB"
                  checked={privacyPurpose1}
                  onChange={(e) => setPrivacyPurpose1(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-border accent-primary flex-shrink-0"
                />
                <label htmlFor="privB" className="text-sm text-foreground leading-relaxed cursor-pointer">
                  {t("privacyPurpose1")}
                </label>
              </div>

              {/* Checkbox C — purpose 2, mandatory */}
              <div className="flex items-start gap-3 p-3 rounded-2xl border border-border">
                <input
                  type="checkbox"
                  id="privC"
                  checked={privacyPurpose2}
                  onChange={(e) => setPrivacyPurpose2(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-border accent-primary flex-shrink-0"
                />
                <label htmlFor="privC" className="text-sm text-foreground leading-relaxed cursor-pointer">
                  {t("privacyPurpose2")}
                </label>
              </div>

              {/* Checkbox E — compliance, mandatory */}
              <div className="flex items-start gap-3 p-3 rounded-2xl border border-border">
                <input
                  type="checkbox"
                  id="privE"
                  checked={privacyCompliance}
                  onChange={(e) => setPrivacyCompliance(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-border accent-primary flex-shrink-0"
                />
                <label htmlFor="privE" className="text-sm text-foreground leading-relaxed cursor-pointer">
                  {t("privacyCompliance")}
                </label>
              </div>

              {/* Terms of use — mandatory, with link */}
              <div className="flex items-start gap-3 p-3 rounded-2xl border border-border">
                <input
                  type="checkbox"
                  id="privTerms"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-border accent-primary flex-shrink-0"
                />
                <label htmlFor="privTerms" className="text-sm text-foreground leading-relaxed cursor-pointer">
                  {t("termsCheckbox_part1")}
                  <Link
                    to={TERMS_PATH}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {t("termsLinkLabel")}
                  </Link>
                  {t("termsCheckbox_part2")}
                </label>
              </div>

              {/* Marketing — optional, independent */}
              <div className="relative flex items-start gap-3 p-3 pt-8 rounded-2xl border border-border">
                <input
                  type="checkbox"
                  id="privMarketing"
                  checked={privacyMarketing}
                  onChange={(e) => setPrivacyMarketing(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-border accent-primary flex-shrink-0"
                />
                <label htmlFor="privMarketing" className="text-sm text-foreground leading-relaxed cursor-pointer">
                  {t("privacyMarketingCheckbox")}
                </label>
                <span className="absolute top-2 right-2 text-[10px] uppercase tracking-wide font-semibold px-2 py-0.5 rounded-full bg-background border border-border text-muted-foreground">
                  {t("optional")}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Navigation buttons */}
        <div className="flex gap-3 mt-8">
          {step > 1 && (
            <Button
              variant="outline"
              size="lg"
              onClick={handleBack}
              className="flex-1 h-12 rounded-xl"
              disabled={saving}
            >
              <ChevronLeft className="w-5 h-5" />
              {t("back")}
            </Button>
          )}

          {step < 6 ? (
            <Button
              variant="primaryGradient"
              size="lg"
              onClick={handleNext}
              className="flex-1 h-12 rounded-xl"
              disabled={
                (step === 3 && isCertified === true && !certDisclaimerAccepted) ||
                (step === 5 && !safetyDisclaimerAccepted)
              }
            >
              {step === 4 ? (t("skip")) : t("next")}
              <ChevronRight className="w-5 h-5" />
            </Button>
          ) : (
            <Button
              variant="primaryGradient"
              size="lg"
              onClick={handleComplete}
              className="flex-1 h-12 rounded-xl"
              disabled={saving || !privacyComplete}
            >
              {saving ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Check className="w-5 h-5" />
              )}
              {t("iUnderstand")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
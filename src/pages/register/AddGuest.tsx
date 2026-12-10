import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRegisterMutations } from "@/hooks/useDiveRegisters";
import { toast } from "sonner";
import { z } from "zod";
import { t } from "@/lib/i18n";
import { localISODate } from "@/lib/format";
import { CERTIFICATION_AGENCIES } from "@/lib/certificationAgencies";

const AddGuest = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { addGuest } = useRegisterMutations(id);

  const schema = z.object({
    nome: z.string().trim().min(1, t("agstErrNameRequired")).max(80),
    cognome: z.string().trim().min(1, t("agstErrSurnameRequired")).max(80),
    birthplace: z.string().trim().min(1, t("agstErrBirthplaceRequired")).max(120),
    birthdate: z
      .string()
      .min(1, t("agstErrBirthdateRequired"))
      // A guest cannot be born in the future.
      .refine((v) => v <= localISODate(), t("agstErrBirthdateFuture")),
    agency: z.string().max(60),
    brevettoNumber: z.string().trim().max(30),
  });

  const [nome, setNome] = useState("");
  const [cognome, setCognome] = useState("");
  const [birthplace, setBirthplace] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [agency, setAgency] = useState("");
  const [level, setLevel] = useState("");
  const [brevettoNumber, setBrevettoNumber] = useState("");

  const handleSubmit = async () => {
    // Agency and level are entered apart, as in onboarding, and stored as one label.
    const agencyLabel = [agency, level.trim()].filter(Boolean).join(" ");
    const parsed = schema.safeParse({ nome, cognome, birthplace, birthdate, agency: agencyLabel, brevettoNumber });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }
    if (!id) return;
    try {
      await addGuest.mutateAsync({ registerId: id, ...parsed.data });
      toast.success(t("agstAdded"));
      navigate(`/registro/${id}`);
    } catch (e: any) {
      toast.error(e.message ?? t("error"));
    }
  };

  return (
    <AppLayout>
      <header className="flex items-center gap-3 mb-3">
        <button
          onClick={() => navigate(-1)}
          className="w-9 h-9 rounded-full bg-white/80 border border-border flex items-center justify-center"
          aria-label={t("back")}
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="text-xl font-bold text-foreground">{t("agstTitle")}</h1>
      </header>

      <p className="text-sm text-foreground/80 leading-relaxed mb-4">
        {t("agstIntro")}
      </p>

      <div className="card-session !rounded-2xl !p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor="guest-name" className="text-xs text-card-foreground">{t("agstName")}</Label>
            <Input id="guest-name" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} />
          </div>
          <div>
            <Label htmlFor="guest-surname" className="text-xs text-card-foreground">{t("agstSurname")}</Label>
            <Input id="guest-surname" value={cognome} onChange={(e) => setCognome(e.target.value)} maxLength={80} />
          </div>
        </div>
        <div>
          <Label htmlFor="guest-birthplace" className="text-xs text-card-foreground">{t("agstBirthplace")}</Label>
          <Input id="guest-birthplace" value={birthplace} onChange={(e) => setBirthplace(e.target.value)} maxLength={120} />
        </div>
        <div>
          <Label htmlFor="guest-birthdate" className="text-xs text-card-foreground">{t("agstBirthdate")}</Label>
          <Input
            id="guest-birthdate"
            type="date"
            max={localISODate()}
            value={birthdate}
            onChange={(e) => setBirthdate(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="guest-agency" className="text-xs text-card-foreground">{t("agstAgency")}</Label>
          <Select value={agency} onValueChange={setAgency}>
            <SelectTrigger id="guest-agency">
              <SelectValue placeholder={t("agstAgencyPh")} />
            </SelectTrigger>
            <SelectContent>
              {CERTIFICATION_AGENCIES.map((a) => (
                <SelectItem key={a} value={a}>{a}</SelectItem>
              ))}
              <SelectItem value={t("agstOther")}>{t("agstOther")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="guest-level" className="text-xs text-card-foreground">{t("agstLevel")}</Label>
          <Input
            id="guest-level"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            placeholder={t("agstLevelPh")}
            maxLength={25}
          />
        </div>
        <div>
          <Label htmlFor="guest-number" className="text-xs text-card-foreground">{t("agstBrevettoNumber")}</Label>
          <Input id="guest-number" value={brevettoNumber} onChange={(e) => setBrevettoNumber(e.target.value)} maxLength={30} />
        </div>
      </div>

      <p className="text-xs text-muted-foreground leading-relaxed mt-3 mb-4">
        {t("agstFooter")}
      </p>

      <Button className="w-full h-11" onClick={handleSubmit} disabled={addGuest.isPending}>
        {t("agstSave")}
      </Button>
    </AppLayout>
  );
};

export default AddGuest;

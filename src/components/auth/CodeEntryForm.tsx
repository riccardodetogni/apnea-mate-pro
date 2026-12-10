import type { FormEvent, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { t } from "@/lib/i18n";
import { OTP_MAX_LENGTH, normalizeOtp } from "@/lib/authEmail";

interface CodeEntryFormProps {
  /** Prefix for the input ids, so two forms never share an id. */
  idPrefix: string;
  email: string;
  onEmailChange: (email: string) => void;
  code: string;
  onCodeChange: (code: string) => void;
  onSubmit: (e: FormEvent) => void;
  busy: boolean;
  submitLabel: string;
  submitIcon: ReactNode;
}

/**
 * Email + emailed-code form, shared by sign-up confirmation and password reset.
 * The code field takes up to OTP_MAX_LENGTH digits: the length is a project
 * setting on the Supabase side, not something the app gets to assume.
 */
export function CodeEntryForm({
  idPrefix,
  email,
  onEmailChange,
  code,
  onCodeChange,
  onSubmit,
  busy,
  submitLabel,
  submitIcon,
}: CodeEntryFormProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-email`}>{t("resetCodeEmailLabel")}</Label>
        <Input
          id={`${idPrefix}-email`}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
          placeholder="nome@email.com"
          className="rounded-xl h-12"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-code`}>{t("resetCodeLabel")}</Label>
        <Input
          id={`${idPrefix}-code`}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={OTP_MAX_LENGTH}
          value={code}
          onChange={(e) => onCodeChange(normalizeOtp(e.target.value))}
          placeholder="••••••"
          className="rounded-xl h-12 tracking-[0.3em] text-center text-lg"
          autoFocus={!!email}
        />
      </div>

      <Button
        type="submit"
        variant="primaryGradient"
        size="lg"
        className="w-full h-12 text-base"
        disabled={busy}
      >
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : submitIcon}
        {busy ? t("loading") : submitLabel}
      </Button>
    </form>
  );
}

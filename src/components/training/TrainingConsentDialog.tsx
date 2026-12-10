import { useState } from "react";
import { t } from "@/lib/i18n";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ShieldAlert } from "lucide-react";

interface TrainingConsentDialogProps {
  open: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * One-time acknowledgement before any training tool is used. An AlertDialog,
 * so it cannot be dismissed by tapping outside: the only ways out are
 * accepting the declaration or leaving the training section.
 */
export const TrainingConsentDialog = ({ open, onAccept, onDecline }: TrainingConsentDialogProps) => {
  const [checked, setChecked] = useState(false);

  return (
    <AlertDialog open={open}>
      <AlertDialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <AlertDialogHeader>
          <div className="w-11 h-11 rounded-xl bg-destructive/15 flex items-center justify-center mb-1 mx-auto sm:mx-0">
            <ShieldAlert className="w-5 h-5 text-destructive" />
          </div>
          <AlertDialogTitle>{t("trainingConsentTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("trainingConsentIntro")}</AlertDialogDescription>
        </AlertDialogHeader>

        <label className="flex gap-3 items-start rounded-xl border border-border bg-secondary/60 p-3 cursor-pointer">
          <Checkbox
            checked={checked}
            onCheckedChange={(v) => setChecked(v === true)}
            className="mt-0.5 shrink-0"
            aria-label={t("trainingConsentCheckboxAria")}
          />
          <span className="text-xs text-foreground/80 leading-relaxed">{t("trainingDisclaimerCheckbox")}</span>
        </label>

        <AlertDialogFooter className="gap-2">
          <Button variant="outline" onClick={onDecline}>
            {t("back")}
          </Button>
          <Button variant="primaryGradient" disabled={!checked} onClick={onAccept}>
            {t("trainingConsentAccept")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

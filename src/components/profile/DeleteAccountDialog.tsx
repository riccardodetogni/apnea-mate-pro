import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Trash2, Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { t } from "@/lib/i18n";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * In-app account deletion.
 *
 * Required by Apple 5.1.1(v) and Google Play for any app that lets users create
 * an account — "deactivate" does not satisfy either store. Requires typing a
 * confirmation word because the action is irreversible.
 */
export function DeleteAccountDialog({ open, onOpenChange }: Props) {
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();

  const requiredWord = t("deleteAccountConfirmWord");
  const canDelete = confirmText.trim().toUpperCase() === requiredWord.toUpperCase();

  const handleDelete = async () => {
    if (!canDelete) return;
    setDeleting(true);
    try {
      const { error } = await supabase.functions.invoke("delete-account");
      if (error) throw error;

      toast({ title: t("deleteAccountDone") });
      // The auth user is gone, and its server sessions with it: a global
      // sign-out would only get a 403. Clear the local session and leave.
      await supabase.auth.signOut({ scope: "local" });
      navigate("/auth", { replace: true });
    } catch {
      toast({
        title: t("error"),
        description: t("deleteAccountError"),
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (!deleting) {
          if (!o) setConfirmText("");
          onOpenChange(o);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="w-5 h-5" />
            {t("deleteAccountTitle")}
          </AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line text-left">
            {t("deleteAccountBody")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2">
          <Label htmlFor="delete-confirm">{t("deleteAccountConfirmLabel")}</Label>
          <Input
            id="delete-confirm"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={requiredWord}
            autoComplete="off"
            autoCapitalize="characters"
            disabled={deleting}
            className="rounded-xl h-12"
          />
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              void handleDelete();
            }}
            disabled={!canDelete || deleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {deleting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            {t("deleteAccountCta")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

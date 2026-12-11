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
import { toast } from "@/hooks/use-toast";
import { useBlocks } from "@/hooks/useBlocks";
import { t } from "@/lib/i18n";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  name: string;
  onBlocked?: () => void;
}

export const BlockUserDialog = ({ open, onOpenChange, userId, name, onBlocked }: Props) => {
  const { block } = useBlocks();

  const handleBlock = async () => {
    try {
      await block.mutateAsync(userId);
      toast({ title: t("safetyBlocked", { name }) });
      onOpenChange(false);
      onBlocked?.();
    } catch (e) {
      toast({ title: t("safetyActionFailed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("safetyBlockConfirmTitle", { name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("safetyBlockConfirmDesc")} {t("safetyBlockAlsoReport")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              handleBlock();
            }}
            disabled={block.isPending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {t("safetyBlock")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

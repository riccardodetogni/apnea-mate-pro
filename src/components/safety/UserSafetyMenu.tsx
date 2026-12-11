import { useState } from "react";
import { Ban, Flag, MoreVertical, ShieldCheck } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { useBlocks } from "@/hooks/useBlocks";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ReportSheet } from "./ReportSheet";
import { BlockUserDialog } from "./BlockUserDialog";

interface Props {
  userId: string;
  name: string;
  className?: string;
  onBlocked?: () => void;
}

/** "⋮" menu for another user: report them, block or unblock them. */
export const UserSafetyMenu = ({ userId, name, className, onBlocked }: Props) => {
  const { isBlocked, unblock } = useBlocks();
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const blocked = isBlocked(userId);

  const handleUnblock = async () => {
    try {
      await unblock.mutateAsync(userId);
      toast({ title: t("safetyUnblocked", { name }) });
    } catch (e) {
      toast({ title: t("safetyActionFailed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t("safetyMoreActions")}
            className={cn(
              "w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center shrink-0",
              className,
            )}
          >
            <MoreVertical className="w-5 h-5 text-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[190px]">
          <DropdownMenuItem onClick={() => setReportOpen(true)}>
            <Flag className="w-4 h-4 mr-2" /> {t("safetyReportUser")}
          </DropdownMenuItem>
          {blocked ? (
            <DropdownMenuItem onClick={handleUnblock}>
              <ShieldCheck className="w-4 h-4 mr-2" /> {t("safetyUnblockUser")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onClick={() => setBlockOpen(true)}
              className="text-destructive focus:text-destructive"
            >
              <Ban className="w-4 h-4 mr-2" /> {t("safetyBlockUser")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ReportSheet open={reportOpen} onOpenChange={setReportOpen} targetType="user" targetId={userId} />
      <BlockUserDialog
        open={blockOpen}
        onOpenChange={setBlockOpen}
        userId={userId}
        name={name}
        onBlocked={onBlocked}
      />
    </>
  );
};

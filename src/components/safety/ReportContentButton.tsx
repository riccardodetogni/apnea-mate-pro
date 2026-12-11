import { useState } from "react";
import { Flag } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ReportTargetType } from "@/hooks/useReports";
import { ReportSheet } from "./ReportSheet";

interface Props {
  targetType: Exclude<ReportTargetType, "user" | "message">;
  targetId: string;
  /** The content's owner; the button is hidden on your own content. */
  ownerId?: string | null;
  className?: string;
}

/** Round flag button for detail-page headers: report a session, spot, group, event or course. */
export const ReportContentButton = ({ targetType, targetId, ownerId, className }: Props) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user || (ownerId && ownerId === user.id)) return null;

  return (
    <>
      <button
        type="button"
        aria-label={t("safetyReport")}
        title={t("safetyReport")}
        onClick={() => setOpen(true)}
        className={cn(
          "w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm border border-border flex items-center justify-center shrink-0",
          className,
        )}
      >
        <Flag className="w-4 h-4 text-foreground" />
      </button>
      <ReportSheet open={open} onOpenChange={setOpen} targetType={targetType} targetId={targetId} />
    </>
  );
};

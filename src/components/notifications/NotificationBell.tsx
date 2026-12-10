import { useState } from "react";
import { Bell } from "lucide-react";
import { useNotifications } from "@/hooks/useNotifications";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export const NotificationBell = () => {
  const [open, setOpen] = useState(false);
  const { unreadCount } = useNotifications();

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/60 transition-colors"
        style={{ 
          background: 'rgba(255,255,255,0.86)',
          backdropFilter: 'blur(14px)',
          border: '1px solid rgba(15,23,42,0.10)'
        }}
        title={t("notifications")}
        aria-label={unreadCount > 0 ? t("notificationsUnreadAria", { n: unreadCount }) : t("notifications")}
      >
        <Bell className="w-[18px] h-[18px] text-primary" />
        {unreadCount > 0 && (
          <span
            className={cn(
              "absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-xs font-bold rounded-full flex items-center justify-center",
              unreadCount > 9 ? "w-5 h-5 text-[10px]" : "w-4 h-4"
            )}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      <NotificationsDrawer open={open} onOpenChange={setOpen} />
    </>
  );
};

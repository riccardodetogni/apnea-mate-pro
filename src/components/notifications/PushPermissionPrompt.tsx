import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { t } from "@/lib/i18n";
import {
  checkPushPermission,
  isNative,
  requestPushPermission,
  storageGet,
  storageSet,
} from "@/lib/platform";

const DISMISSED_KEY = "apnea-mate-push-prompt-dismissed";

/**
 * Asks for notification permission in our own words before triggering the OS
 * dialog.
 *
 * This indirection is the whole point: iOS shows the system prompt exactly ONCE
 * per install. If it is fired on launch — before the user has any reason to say
 * yes — a decline is permanent and can only be undone in Settings. So we explain
 * first, and only call the native prompt when the user opts in. "Not now" is
 * remembered and simply re-offered on a later launch.
 */
export default function PushPermissionPrompt() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isNative) return;
    let cancelled = false;
    (async () => {
      // Only meaningful while the OS decision is still open.
      if ((await checkPushPermission()) !== "prompt") return;
      if (await storageGet(DISMISSED_KEY)) return;
      // Let the user land and look around first.
      const timer = setTimeout(() => {
        if (!cancelled) setOpen(true);
      }, 2500);
      return () => clearTimeout(timer);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleEnable = async () => {
    setBusy(true);
    await requestPushPermission();
    setBusy(false);
    setOpen(false);
  };

  const handleLater = async () => {
    await storageSet(DISMISSED_KEY, String(Date.now()));
    setOpen(false);
  };

  if (!isNative) return null;

  return (
    <Drawer open={open} onOpenChange={(o) => (o ? setOpen(true) : handleLater())}>
      <DrawerContent>
        <DrawerHeader>
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Bell className="w-7 h-7 text-primary" />
          </div>
          <DrawerTitle className="text-center">{t("pushPromptTitle")}</DrawerTitle>
          <DrawerDescription className="text-center">{t("pushPromptBody")}</DrawerDescription>
        </DrawerHeader>
        <DrawerFooter>
          <Button variant="primaryGradient" size="lg" onClick={handleEnable} disabled={busy}>
            {t("pushPromptEnable")}
          </Button>
          <Button variant="ghost" size="lg" onClick={handleLater} disabled={busy}>
            {t("pushPromptLater")}
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

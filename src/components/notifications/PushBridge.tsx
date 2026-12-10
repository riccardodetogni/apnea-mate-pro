import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import PushPermissionPrompt from "./PushPermissionPrompt";
import { getLanguage, t } from "@/lib/i18n";
import {
  clearPushBadge,
  getDeviceMeta,
  isNative,
  onForegroundPush,
  onPushToken,
  onPushTapped,
  onResume,
  platform,
  registerPushIfPermitted,
  type PushPayload,
} from "@/lib/platform";

/**
 * Wires push notifications into the app. Renders nothing.
 *
 * MUST be mounted inside <BrowserRouter> (it navigates) and inside
 * <AuthProvider> (it needs the user). No-op on web.
 */
export default function PushBridge() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, loading } = useAuth();

  /**
   * Cold start is the case that is easy to get wrong: tapping a notification on
   * a killed app fires pushNotificationActionPerformed before the router and
   * AuthProvider are ready. Buffer it and replay once we know who the user is.
   */
  const pendingRouteRef = useRef<string | null>(null);

  // --- token registration -------------------------------------------------
  useEffect(() => {
    if (!isNative || !user) return;
    let unsub: (() => void) | undefined;

    (async () => {
      unsub = await onPushToken(async (token) => {
        // The app is open, so whatever the pushes announced is now in front of
        // the user. iOS only lets us clear after registration has completed in
        // this run, hence here and not on mount.
        void clearPushBadge();
        try {
          const meta = await getDeviceMeta();
          await supabase.rpc("register_push_token", {
            p_token: token,
            p_platform: platform,
            p_device_id: meta.deviceId,
            p_locale: getLanguage(),
            p_app_version: null,
          });
        } catch (e) {
          // Never let a push problem break the session.
          console.warn("[push] token registration failed", e);
        }
      });

      // If permission was granted in an earlier run, re-register silently so a
      // rotated FCM token is picked up and last_seen_at stays fresh.
      await registerPushIfPermitted();
    })();

    return () => unsub?.();
  }, [user]);

  // Re-register on resume: FCM rotates tokens, and this refreshes last_seen_at.
  //
  // Also clear the icon badge and the delivered pushes. The badge is set only
  // by the server, as the unread count at send time, and nothing else ever
  // lowered it: after reading everything in the app, testers still saw "4" on
  // the icon and the old pushes in Notification Center until the next push.
  useEffect(() => {
    if (!isNative || !user) return;
    return onResume(() => {
      void clearPushBadge();
      void registerPushIfPermitted();
    });
  }, [user]);

  // --- incoming pushes ----------------------------------------------------
  useEffect(() => {
    if (!isNative) return;
    let unsubFg: (() => void) | undefined;
    let unsubTap: (() => void) | undefined;

    (async () => {
      unsubFg = await onForegroundPush((payload: PushPayload) => {
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
        queryClient.invalidateQueries({ queryKey: ["conversations"] });

        // Only chat may skip the toast on its own screen: an open conversation
        // shows the message live. Other screens don't refresh themselves (a
        // group page receiving a join request, say), and iOS shows no banner in
        // the foreground, so the toast is the only sign anything happened.
        const here = window.location.pathname;
        const onRoute = !!payload.route && here.startsWith(payload.route);
        if (onRoute && payload.type === "chat") return;

        toast(payload.title ?? "Apnea Mate", {
          description: payload.body,
          action: payload.route && !onRoute
            ? { label: t("pushToastOpen"), onClick: () => navigate(payload.route!) }
            : undefined,
        });
      });

      unsubTap = await onPushTapped((payload: PushPayload) => {
        const route = payload.route ?? "/community";
        // Router and auth may not be ready yet on a cold start.
        pendingRouteRef.current = route;
        flushPending();
      });
    })();

    return () => {
      unsubFg?.();
      unsubTap?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, navigate]);

  // Replay a buffered tap once auth has settled. If the user is signed out we
  // hold it — RequireAuth would bounce them to /auth and the deep link is lost.
  const flushPending = () => {
    if (loading) return;
    const route = pendingRouteRef.current;
    if (!route) return;
    if (!user) return;
    pendingRouteRef.current = null;
    navigate(route);
  };

  useEffect(() => {
    flushPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loading]);

  // Only offer the permission prompt to a signed-in user — there is nothing to
  // notify an anonymous visitor about, and iOS only ever asks once.
  if (!isNative || loading || !user) return null;
  return <PushPermissionPrompt />;
}

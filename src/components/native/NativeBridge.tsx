import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  exitApp,
  hideSplash,
  initNativeUi,
  isNative,
  onAppUrlOpen,
  onBackButton,
  syncStatusBarToRoute,
} from "@/lib/platform";
import { useRealtimeLifecycle } from "@/hooks/useRealtimeLifecycle";

/**
 * Native shell glue. Renders nothing.
 *
 * MUST be mounted inside <BrowserRouter> — it uses useNavigate() to route
 * deep links and to handle the Android back button.
 *
 * Everything here is a no-op on web, so apneamate.com and the Lovable preview
 * behave exactly as before.
 */
export default function NativeBridge() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // Realtime + query recovery on resume. Useful on web too (tab refocus).
  useRealtimeLifecycle();

  // Status bar / keyboard config, then drop the splash once React has painted.
  useEffect(() => {
    if (!isNative) return;
    let cancelled = false;
    (async () => {
      await initNativeUi();
      if (!cancelled) await hideSplash();
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Status-bar icon colour follows the page under it (edge-to-edge Android).
  useEffect(() => {
    void syncStatusBarToRoute(pathname);
  }, [pathname]);

  // Android hardware back button. Without this, back exits the app from any
  // screen — the single most jarring default in a Capacitor app.
  useEffect(() => {
    return onBackButton((canGoBack) => {
      if (canGoBack) navigate(-1);
      else void exitApp();
    });
  }, [navigate]);

  // Deep links (apneamate-staging://sessions/123, and https links once
  // Universal Links / App Links are configured).
  useEffect(() => {
    return onAppUrlOpen((route) => {
      navigate(route);
    });
  }, [navigate]);

  return null;
}

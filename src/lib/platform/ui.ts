import { isNative, isAndroid, isIOS } from "./capabilities";

/**
 * One-time native chrome setup: status bar appearance, then hide the splash.
 *
 * The splash is configured with launchAutoHide:false so it stays up until React
 * has actually mounted — otherwise the user sees a flash of unstyled/blank
 * webview while the JS bundle boots.
 */
export async function initNativeUi(): Promise<void> {
  if (!isNative) return;

  // CSS hook for --app-safe-top (index.css): Android-only extra room under the
  // status bar. Web and iOS never get this class.
  if (androidEdgeToEdge()) document.documentElement.classList.add("android-edge-to-edge");

  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    // Edge-to-edge Android picks the style per page (syncStatusBarToRoute).
    if (!androidEdgeToEdge()) await StatusBar.setStyle({ style: Style.Dark });
    if (isAndroid) {
      // iOS uses viewport-fit=cover + safe-area insets instead of an explicit colour.
      await StatusBar.setBackgroundColor({ color: "#0b1a24" });
      // Draw under the status bar only where the page learns how tall it is.
      // Below WebView 140 the insets read 0: Android 15+ pads the WebView
      // anyway, but Android 14 and older would put every page under the clock.
      await StatusBar.setOverlaysWebView({ overlay: androidEdgeToEdge() });
    }
  } catch {
    /* no-op */
  }

  try {
    const { Keyboard, KeyboardResize } = await import("@capacitor/keyboard");
    // setResizeMode/setScroll are iOS-only: on Android they reject with
    // UNIMPLEMENTED, which used to skip the listeners below. Android resizes
    // through the manifest/edge-to-edge insets instead.
    if (isIOS) {
      await Keyboard.setResizeMode({ mode: KeyboardResize.Native });
      await Keyboard.setScroll({ isDisabled: false });
    }
    // With native resize the web view shrinks above the keyboard, so every
    // `position: fixed; bottom: 0` element (bottom nav, FABs, map legend) rode
    // up next to the search field (testbook UI-03). Flag the open keyboard on
    // <html> and let CSS hide them meanwhile.
    const root = document.documentElement;
    await Keyboard.addListener("keyboardWillShow", () => root.classList.add("keyboard-open"));
    await Keyboard.addListener("keyboardWillHide", () => root.classList.remove("keyboard-open"));
  } catch {
    /* Keyboard config is iOS-mostly; ignore where unsupported. */
  }
}

/**
 * Android draws the WebView edge-to-edge (page content under a transparent
 * status bar) only on WebView 140+: Capacitor 8's SystemBars passes the insets
 * through there, given viewport-fit=cover. Older WebViews are padded instead
 * and show the dark windowBackground (#0b1a24) behind the status bar.
 */
function androidEdgeToEdge(): boolean {
  if (!isAndroid) return false;
  const m = navigator.userAgent.match(/Chrome\/(\d+)/);
  return !!m && Number(m[1]) >= 140;
}

/** Pages whose top edge is dark, so the status bar needs light icons. */
const DARK_TOP_ROUTES = new Set(["/"]);

/**
 * Edge-to-edge Android only: the status bar sits over the page itself, so its
 * icons must contrast with that page. Light icons (Style.Dark) over the light
 * app pages made the clock invisible. iOS keeps its existing behaviour.
 */
export async function syncStatusBarToRoute(pathname: string): Promise<void> {
  if (!androidEdgeToEdge()) return;
  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    await StatusBar.setStyle({ style: DARK_TOP_ROUTES.has(pathname) ? Style.Dark : Style.Light });
  } catch {
    /* no-op */
  }
}

/** Hide the launch splash. Call once the first screen has painted. */
export async function hideSplash(): Promise<void> {
  if (!isNative) return;
  try {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide();
  } catch {
    /* no-op */
  }
}

export type HapticKind = "phase" | "tick" | "success";

/**
 * Training-timer haptics: a firm bump on a phase change, a light tap for the
 * last seconds, the system "success" pattern at the end. Native only — iOS
 * Safari has no vibration API and Android Chrome's is too coarse to bother.
 * iOS also drops haptics while the screen is locked; the spoken cues cover that.
 */
export async function haptic(kind: HapticKind): Promise<void> {
  if (!isNative) return;
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import("@capacitor/haptics");
    if (kind === "success") await Haptics.notification({ type: NotificationType.Success });
    else await Haptics.impact({ style: kind === "phase" ? ImpactStyle.Heavy : ImpactStyle.Light });
  } catch {
    /* no-op */
  }
}

/** Light tap feedback. Silently ignored where haptics are unavailable. */
export async function tapFeedback(): Promise<void> {
  if (!isNative) return;
  try {
    const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    /* no-op */
  }
}

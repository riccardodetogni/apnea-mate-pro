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

  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    await StatusBar.setStyle({ style: Style.Dark });
    if (isAndroid) {
      // iOS uses viewport-fit=cover + safe-area insets instead of an explicit colour.
      await StatusBar.setBackgroundColor({ color: "#0b1a24" });
      await StatusBar.setOverlaysWebView({ overlay: true });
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

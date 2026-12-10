import { isNative } from "./capabilities";

// Web fallback handle. navigator.wakeLock exists in Chrome/Edge/Android browsers
// but NOT in iOS WKWebView, which is exactly why native needs a plugin.
let webSentinel: any = null;

/** Prevent the screen from sleeping. Safe to call repeatedly. */
export async function keepAwake(): Promise<void> {
  if (isNative) {
    try {
      const { KeepAwake } = await import("@capacitor-community/keep-awake");
      await KeepAwake.keepAwake();
    } catch {
      // Non-fatal: the timer still works, the screen just may dim.
    }
    return;
  }

  try {
    if ("wakeLock" in navigator && !webSentinel) {
      webSentinel = await (navigator as any).wakeLock.request("screen");
      // The OS drops the lock on tab hide; clear our handle so we can re-request.
      webSentinel?.addEventListener?.("release", () => {
        webSentinel = null;
      });
    }
  } catch {
    // Ignore — not supported, or blocked by the current visibility state.
  }
}

/** Allow the screen to sleep again. Safe to call when no lock is held. */
export async function allowSleep(): Promise<void> {
  if (isNative) {
    try {
      const { KeepAwake } = await import("@capacitor-community/keep-awake");
      await KeepAwake.allowSleep();
    } catch {
      /* no-op */
    }
    return;
  }

  try {
    await webSentinel?.release?.();
  } catch {
    /* no-op */
  } finally {
    webSentinel = null;
  }
}

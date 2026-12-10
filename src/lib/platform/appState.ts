import { isNative } from "./capabilities";

type Unsub = () => void;

/**
 * Fires whenever the app returns to the foreground.
 *
 * Before this existed, nothing in the codebase listened for resume at all — so
 * realtime channels stayed dead after the first backgrounding and the training
 * timer had no chance to re-sync. On web `visibilitychange` is enough; on native
 * we also need Capacitor's appStateChange, because a locked screen does not
 * always produce a visibility change in the webview.
 */
export function onResume(cb: () => void): Unsub {
  const teardown: Unsub[] = [];

  const onVis = () => {
    if (document.visibilityState === "visible") cb();
  };
  document.addEventListener("visibilitychange", onVis);
  teardown.push(() => document.removeEventListener("visibilitychange", onVis));

  if (isNative) {
    let removed = false;
    import("@capacitor/app").then(({ App }) => {
      App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) cb();
      }).then((handle) => {
        if (removed) handle.remove();
        else teardown.push(() => handle.remove());
      });
    });
    teardown.push(() => {
      removed = true;
    });
  }

  return () => teardown.forEach((fn) => fn());
}

/** Fires when the app goes to the background. */
export function onPause(cb: () => void): Unsub {
  const teardown: Unsub[] = [];

  const onVis = () => {
    if (document.visibilityState === "hidden") cb();
  };
  document.addEventListener("visibilitychange", onVis);
  teardown.push(() => document.removeEventListener("visibilitychange", onVis));

  if (isNative) {
    let removed = false;
    import("@capacitor/app").then(({ App }) => {
      App.addListener("appStateChange", ({ isActive }) => {
        if (!isActive) cb();
      }).then((handle) => {
        if (removed) handle.remove();
        else teardown.push(() => handle.remove());
      });
    });
    teardown.push(() => {
      removed = true;
    });
  }

  return () => teardown.forEach((fn) => fn());
}

/**
 * Android hardware back button. No-op on web and iOS.
 *
 * `cb` receives whether Capacitor thinks it can go back in webview history.
 * Return value is ignored — the callback owns the navigation decision.
 */
export function onBackButton(cb: (canGoBack: boolean) => void): Unsub {
  if (!isNative) return () => {};

  let removed = false;
  const teardown: Unsub[] = [
    () => {
      removed = true;
    },
  ];

  import("@capacitor/app").then(({ App }) => {
    App.addListener("backButton", ({ canGoBack }) => cb(canGoBack)).then((handle) => {
      if (removed) handle.remove();
      else teardown.push(() => handle.remove());
    });
  });

  return () => teardown.forEach((fn) => fn());
}

/** Exit the app (Android only — iOS forbids programmatic exit). */
export async function exitApp(): Promise<void> {
  if (!isNative) return;
  const { App } = await import("@capacitor/app");
  await App.exitApp();
}

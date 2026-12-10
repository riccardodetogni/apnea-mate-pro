import { isNative } from "./capabilities";

type Unsub = () => void;

/**
 * Fires when the OS hands the app a URL — a custom-scheme link
 * (apneamate://sessions/123) or, once Universal Links / App Links are set up,
 * an https://apneamate.com/... link tapped outside the app.
 *
 * The callback receives the in-app route ("/sessions/123"), already stripped of
 * scheme and host, so it can be passed straight to react-router's navigate().
 * The hash is preserved because Supabase recovery links carry their tokens there.
 */
export function onAppUrlOpen(cb: (route: string, rawUrl: string) => void): Unsub {
  if (!isNative) return () => {};

  let removed = false;
  const teardown: Unsub[] = [
    () => {
      removed = true;
    },
  ];

  import("@capacitor/app").then(({ App }) => {
    App.addListener("appUrlOpen", ({ url }) => {
      const route = routeFromUrl(url);
      if (route) cb(route, url);
    }).then((handle) => {
      if (removed) handle.remove();
      else teardown.push(() => handle.remove());
    });
  });

  return () => teardown.forEach((fn) => fn());
}

/**
 * Reduce an incoming URL to an in-app route.
 *
 * Handles both shapes:
 *   apneamate://sessions/123            -> /sessions/123
 *   https://apneamate.com/sessions/123  -> /sessions/123
 */
export function routeFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    // For a custom scheme the "host" is really the first path segment
    // (apneamate://sessions/123 parses as host="sessions", pathname="/123").
    const isCustomScheme = !parsed.protocol.startsWith("http");
    const path = isCustomScheme
      ? `/${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`
      : parsed.pathname;
    const route = `${path}${parsed.search}${parsed.hash}`;
    return route.startsWith("/") ? route : `/${route}`;
  } catch {
    return null;
  }
}

/** Open an external URL outside the app's own webview. */
export async function openExternal(url: string): Promise<void> {
  if (isNative) {
    try {
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url });
      return;
    } catch {
      /* fall through to window.open */
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

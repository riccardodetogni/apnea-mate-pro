import { isNative } from "./capabilities";
import { appUrl } from "./urls";

export interface ShareOpts {
  /** In-app route, e.g. "/sessions/abc". Converted to a canonical https URL. */
  path: string;
  title?: string;
  text?: string;
}

/** "shared" = handed to the OS. "copied" = fell back to clipboard (tell the user). */
export type ShareResult = "shared" | "copied" | "unavailable";

/**
 * Share an in-app route as a real, openable https link.
 *
 * Previously the pages called navigator.share({ url: window.location.href }),
 * which under Capacitor shares "capacitor://localhost/sessions/..." — a link
 * nobody can open. Always share appUrl(path) instead.
 */
export async function share(opts: ShareOpts): Promise<ShareResult> {
  const url = appUrl(opts.path);

  if (isNative) {
    try {
      const { Share } = await import("@capacitor/share");
      const can = await Share.canShare();
      if (can.value) {
        await Share.share({
          title: opts.title,
          text: opts.text,
          url,
          dialogTitle: opts.title,
        });
        return "shared";
      }
    } catch {
      // Sheet dismissed or sharing unavailable — fall through to clipboard.
    }
  } else if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title: opts.title, text: opts.text, url });
      return "shared";
    } catch {
      // On web a rejection is usually the user cancelling; don't then paste
      // over their clipboard behind their back.
      return "unavailable";
    }
  }

  const { writeText } = await import("./clipboard");
  return (await writeText(url)) ? "copied" : "unavailable";
}

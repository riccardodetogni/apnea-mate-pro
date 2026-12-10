import { supabase } from "@/integrations/supabase/client";
import { getLocale } from "@/lib/i18n";
import { saveAndShareFile } from "@/lib/platform";

export type LogbookPdfType =
  | "dive_log_single"
  | "logbook_all"
  | "register_pack"
  | "register_check"
  | "libretti_all"
  | "libretti_group";

export interface LogbookPdfRequest {
  type: LogbookPdfType;
  id?: string;
  group_id?: string;
  filename?: string;
}

// Client-side helper: calls the edge function, receives raw PDF bytes, and
// triggers a browser download. Throws on non-OK responses.
export async function downloadLogbookPdf(req: LogbookPdfRequest): Promise<void> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess?.session?.access_token;
  if (!token) throw new Error("not_authenticated");

  // Personal exports use the app locale; legal exports are forced to Italian
  // server-side regardless of what we send.
  const locale = getLocale() === "en-GB" || getLocale() === "en-US" ? "en" : "it";

  // functions.invoke resolves the project URL from the configured client instead
  // of rebuilding it from an env var, so this keeps working if the ref changes.
  const { data, error } = await supabase.functions.invoke("generate-logbook-pdf", {
    body: {
      type: req.type,
      id: req.id,
      group_id: req.group_id,
      locale,
    },
  });

  if (error) {
    // The function returns { error } JSON on failure; surface that if present.
    const ctx = error as { context?: Response };
    let msg = error.message;
    try {
      const j = await ctx.context?.clone().json();
      if (j?.error) msg = j.error;
    } catch { /* not JSON */ }
    throw new Error(msg);
  }

  const blob =
    data instanceof Blob ? data : new Blob([data as BlobPart], { type: "application/pdf" });

  // On native, <a download> is silently ignored by WKWebView — the export just
  // never appears. saveAndShareFile writes to the cache dir and opens the share
  // sheet instead; on web it keeps the original download behaviour.
  await saveAndShareFile(blob, req.filename ?? "logbook.pdf", {
    title: req.filename ?? "Logbook",
    mimeType: "application/pdf",
  });
}

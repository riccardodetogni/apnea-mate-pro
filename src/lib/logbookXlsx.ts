import { supabase } from "@/integrations/supabase/client";
import { saveAndShareFile } from "@/lib/platform";

export type LogbookXlsxType = "register" | "libretti" | "libretto";

export interface LogbookXlsxRequest {
  type: LogbookXlsxType;
  id?: string;
  group_id?: string;
  filename?: string;
}

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Calls the edge function, receives raw XLSX bytes and triggers a download.
 *
 * Deliberately not supabase.functions.invoke: it only hands back a Blob for
 * application/octet-stream and application/pdf, and reads every other content
 * type with response.text(). For the XLSX MIME type that UTF-8-decodes the zip,
 * turning every byte >= 0x80 into U+FFFD, so each export came out corrupt.
 */
export async function downloadLogbookXlsx(req: LogbookXlsxRequest): Promise<void> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess?.session?.access_token;
  if (!token) throw new Error("not_authenticated");

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-logbook-xlsx`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ type: req.type, id: req.id, group_id: req.group_id }),
  });

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
    } catch { /* not JSON */ }
    throw new Error(msg);
  }

  const blob = new Blob([await res.arrayBuffer()], { type: XLSX_MIME });

  // <a download> does not work in WKWebView; share sheet on native, download on web.
  await saveAndShareFile(blob, req.filename ?? "logbook.xlsx", {
    title: req.filename ?? "Logbook",
    mimeType: XLSX_MIME,
  });
}

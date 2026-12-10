import { isNative } from "./capabilities";

/**
 * Save a generated file and hand it to the user.
 *
 * On web this is the classic blob + <a download> click. That approach does NOT
 * work in WKWebView — the download is silently dropped — which is why the
 * logbook PDF/XLSX exports failed on iOS. On native we write the bytes to the
 * cache directory and open the share sheet so the user can save it to Files,
 * mail it, or send it to another app.
 *
 * Returns false if the user cancelled or the write failed.
 */
export async function saveAndShareFile(
  blob: Blob,
  filename: string,
  opts: { title?: string; mimeType?: string } = {},
): Promise<boolean> {
  if (!isNative) {
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    } finally {
      // Revoke on the next tick so the click has a chance to start.
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
  }

  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);

  const base64 = await blobToBase64(blob);

  // Directory.Cache needs no extra entitlement and is purgeable by the OS,
  // which is right for an export the user is about to save elsewhere.
  const written = await Filesystem.writeFile({
    path: filename,
    data: base64,
    directory: Directory.Cache,
  });

  try {
    await Share.share({
      title: opts.title ?? filename,
      url: written.uri,
      dialogTitle: opts.title ?? filename,
    });
    return true;
  } catch {
    return false;
  }
}

/** FileReader gives us "data:<mime>;base64,XXXX" — Filesystem wants just XXXX. */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const result = String(reader.result);
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

import { isNative } from "./capabilities";

/** Copy text to the clipboard. Returns false if it wasn't possible. */
export async function writeText(text: string): Promise<boolean> {
  if (isNative) {
    try {
      const { Clipboard } = await import("@capacitor/clipboard");
      await Clipboard.write({ string: text });
      return true;
    } catch {
      return false;
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

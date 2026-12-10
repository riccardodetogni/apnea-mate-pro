import { isNative } from "./capabilities";

/**
 * Preferred UI language as a 2-letter code.
 *
 * navigator.language inside a Capacitor webview does not reliably follow the
 * user's iOS/Android system language, so the plugin is the correct source there.
 * Callers must tolerate this being async — i18n's synchronous getLanguage()
 * still falls back to navigator.language, and this is used to prime the stored
 * preference on first launch.
 */
export async function getPreferredLanguage(): Promise<string | null> {
  if (isNative) {
    try {
      const { Device } = await import("@capacitor/device");
      const { value } = await Device.getLanguageCode();
      return value ?? null;
    } catch {
      return null;
    }
  }
  if (typeof navigator !== "undefined" && navigator.language) {
    return navigator.language;
  }
  return null;
}

export interface DeviceMeta {
  deviceId: string | null;
  model: string | null;
  osVersion: string | null;
}

/** Identifiers used when registering a push token. */
export async function getDeviceMeta(): Promise<DeviceMeta> {
  if (!isNative) return { deviceId: null, model: null, osVersion: null };
  try {
    const { Device } = await import("@capacitor/device");
    const [id, info] = await Promise.all([Device.getId(), Device.getInfo()]);
    return {
      deviceId: id.identifier ?? null,
      model: info.model ?? null,
      osVersion: info.osVersion ?? null,
    };
  } catch {
    return { deviceId: null, model: null, osVersion: null };
  }
}

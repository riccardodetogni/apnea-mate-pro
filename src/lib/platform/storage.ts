import { isNative } from "./capabilities";

/**
 * Durable key/value storage.
 *
 * On native this is Capacitor Preferences (UserDefaults / SharedPreferences),
 * which survives WebView storage eviction — unlike localStorage, which iOS can
 * purge under storage pressure. Used to mirror the Supabase auth session so a
 * purge doesn't silently log the user out.
 */
export async function get(key: string): Promise<string | null> {
  if (isNative) {
    try {
      const { Preferences } = await import("@capacitor/preferences");
      const { value } = await Preferences.get({ key });
      return value ?? null;
    } catch {
      return null;
    }
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function set(key: string, value: string): Promise<void> {
  if (isNative) {
    try {
      const { Preferences } = await import("@capacitor/preferences");
      await Preferences.set({ key, value });
    } catch {
      /* no-op */
    }
    return;
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    /* no-op */
  }
}

export async function remove(key: string): Promise<void> {
  if (isNative) {
    try {
      const { Preferences } = await import("@capacitor/preferences");
      await Preferences.remove({ key });
    } catch {
      /* no-op */
    }
    return;
  }
  try {
    localStorage.removeItem(key);
  } catch {
    /* no-op */
  }
}

/**
 * Per-device training preferences.
 *
 * localStorage, not the async platform storage: the timer needs these
 * synchronously on its first render, and losing them to a WebView purge just
 * means falling back to the defaults.
 */

/**
 * How chatty the timer is.
 * - full: every spoken countdown (2:00, 1:30, … 3, 2, 1)
 * - minimal: phase changes plus the last 10 seconds, so long holds stay quiet
 * - haptic: no voice or beeps at all, vibration only
 */
export type CueMode = "full" | "minimal" | "haptic";

const CUE_MODE_KEY = "apnea-mate-training-cues";
// Per user: the device copy may only ever stand in for the account that
// accepted. An unscoped key let a second account on the same phone skip the
// disclaimer and even back-filled the first user's acceptance onto it.
const consentKey = (userId: string) => `apnea-mate-training-consent-v2:${userId}`;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode or full storage: keep the in-memory value */
  }
};

export const getCueMode = (): CueMode => {
  const v = read(CUE_MODE_KEY);
  return v === "minimal" || v === "haptic" ? v : "full";
};

export const setCueMode = (mode: CueMode) => write(CUE_MODE_KEY, mode);

/** ISO timestamp of when this user accepted the training disclaimer on this device. */
export const getLocalTrainingConsent = (userId: string): string | null => read(consentKey(userId));

export const setLocalTrainingConsent = (userId: string, iso: string) => write(consentKey(userId), iso);

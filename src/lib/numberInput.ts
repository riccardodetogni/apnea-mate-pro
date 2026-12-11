/**
 * Parse a number typed in a form field and clamp it to [min, max]
 * (empty or invalid input becomes min).
 *
 * Forms read the typed text with this when saving, not a value stored on
 * blur: iOS Safari doesn't blur the focused field when a button is tapped,
 * so the last number typed before "Create" was lost (sessions saved with
 * the default 60 min / 6 participants).
 */
export const clampInt = (raw: string, min: number, max: number): number => {
  const n = parseInt(raw, 10);
  if (isNaN(n) || n < min) return min;
  return n > max ? max : n;
};

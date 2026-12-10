import { useCallback, useEffect, useState } from "react";

/**
 * A countdown in whole seconds, for "send again" buttons. Supabase refuses a
 * second auth email within 60 seconds, so the button waits instead of letting
 * the user hit that error.
 */
export function useCooldown(defaultSeconds = 60) {
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (remaining <= 0) return;
    const id = setTimeout(() => setRemaining((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [remaining]);

  const start = useCallback(
    (seconds: number = defaultSeconds) => setRemaining(seconds),
    [defaultSeconds],
  );

  return { remaining, active: remaining > 0, start };
}

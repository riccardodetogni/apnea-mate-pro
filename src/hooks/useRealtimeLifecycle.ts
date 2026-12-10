import { useEffect } from "react";
import { focusManager, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { onResume } from "@/lib/platform";

/**
 * Recover realtime + cached data when the app returns to the foreground.
 *
 * The app has 9 `.channel()` subscriptions (chat, conversations, notifications,
 * sessions, session details, groups, events, courses, participations) and, before
 * this hook, nothing anywhere listened for resume. When the OS suspends the app
 * the WebSocket dies and its heartbeat timer freezes, so on return the channels
 * sit in a closed/errored state and simply never deliver again — chat and the
 * notification bell go quiet with no visible error.
 *
 * Rather than thread an "epoch" through all 9 hooks, this re-subscribes the
 * channels that are actually stale and lets React Query refetch. That keeps the
 * fix in one place and leaves the individual hooks untouched.
 */
export function useRealtimeLifecycle() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const unsub = onResume(() => {
      // 1. React Query: treat resume as a window-focus event so active queries
      //    refetch and the UI reflects anything missed while suspended.
      try {
        focusManager.setFocused(true);
      } catch {
        /* no-op */
      }

      // 2. Make sure the socket itself is up.
      try {
        const rt: any = (supabase as any).realtime;
        if (rt && typeof rt.isConnected === "function" && !rt.isConnected()) {
          rt.connect?.();
        }
      } catch {
        /* no-op */
      }

      // 3. Re-subscribe channels that dropped. Calling subscribe() on a channel
      //    that is still joined throws ("tried to subscribe multiple times"),
      //    so only touch the ones that are closed or errored.
      try {
        for (const channel of supabase.getChannels()) {
          const state = String((channel as any).state ?? "").toLowerCase();
          if (state === "closed" || state === "errored") {
            try {
              channel.subscribe();
            } catch {
              /* individual channel failed; keep going */
            }
          }
        }
      } catch {
        /* no-op */
      }

      // 4. Belt and braces: refetch the queries most visibly driven by realtime.
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    });

    return unsub;
  }, [queryClient]);
}

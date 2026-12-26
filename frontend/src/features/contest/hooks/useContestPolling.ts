import { useEffect, useEffectEvent } from "react";

type PollOptions = {
  intervalMs?: number;
  background?: boolean;
  refreshOnVisible?: boolean;
  refreshOnReconnect?: boolean;
};

/** Keep the timer stable while invoking the latest selection and window policy. */
export function useContestPolling(
  refresh: () => Promise<void>,
  { intervalMs, background = false, refreshOnVisible = false, refreshOnReconnect = false }: PollOptions,
) {
  const run = useEffectEvent(() => { void refresh(); });
  useEffect(() => {
    if (!intervalMs || intervalMs <= 0) return;
    const visible = () => { if (document.visibilityState === "visible") run(); };
    const tick = () => { if (background) run(); else visible(); };
    const timer = window.setInterval(tick, intervalMs);
    if (refreshOnVisible) document.addEventListener("visibilitychange", visible);
    if (refreshOnReconnect) window.addEventListener("online", tick);
    return () => {
      window.clearInterval(timer);
      if (refreshOnVisible) document.removeEventListener("visibilitychange", visible);
      if (refreshOnReconnect) window.removeEventListener("online", tick);
    };
  }, [intervalMs, background, refreshOnVisible, refreshOnReconnect]);
}

import { useEffect, useState } from "react";
import { useInterval } from "@/shared/hooks/useInterval";

/** Local display time only. The caller owns the server offset and deadlines. */
export function useNowMs(intervalMs: number | null = 1000) {
  const [now, setNow] = useState(Date.now);
  useInterval(() => setNow(Date.now()), intervalMs);
  useEffect(() => {
    if (intervalMs === null) return;
    const sync = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [intervalMs]);
  return now;
}

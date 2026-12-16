import { useState } from "react";
import { useInterval } from "@/shared/hooks/useInterval";

/** The current time, ticking once a second, so rendering itself never reads the clock. */
export function useNowMs() {
  const [now, setNow] = useState(() => Date.now());
  useInterval(() => setNow(Date.now()), 1000);
  return now;
}

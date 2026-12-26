import { useState } from "react";

/** A disabled sensor starts its next session without an old warning. */
export function useInterruption(active: boolean) {
  const [interrupted, setInterrupted] = useState(false);
  if (!active && interrupted) setInterrupted(false);
  return [interrupted, setInterrupted] as const;
}

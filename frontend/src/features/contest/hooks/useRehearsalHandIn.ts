import { useCallback, useRef } from "react";
import { handInRehearsal } from "@/infrastructure/api/repositories/submission.repository";

export function useRehearsalHandIn(contestId?: string) {
  const requestId = useRef<string | null>(null);
  return useCallback(async (answers?: Record<string, unknown>) => {
    if (!contestId) throw new Error("Missing exam");
    // Reuse the key on retries after a lost response.
    requestId.current ??= crypto.randomUUID();
    await handInRehearsal(contestId, requestId.current, answers);
    return true;
  }, [contestId]);
}

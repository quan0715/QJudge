import { useEffect, useState } from "react";
import type { ContestDetail } from "@/core/entities/contest.entity";

/** Lock the editor at the personal cutoff even if the next runtime poll is delayed. */
export function useIndividualDeadline(contest: ContestDetail | null | undefined) {
  const deadline = contest?.individualDurationMinutes && contest.deadlineAt
    ? Date.parse(contest.deadlineAt) - (contest.serverTimeOffsetMs ?? 0)
    : null;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline === null || !Number.isFinite(deadline) || now >= deadline) return;
    const delay = Math.min(2_147_483_647, Math.max(0, deadline - Date.now()));
    const timer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [deadline, now]);
  return deadline !== null && now >= deadline;
}

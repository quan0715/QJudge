import { useCallback, useEffect, useMemo, useState } from "react";
import type { ExamModeState, ExamStatusType } from "@/core/entities/contest.entity";
import { isFullscreen } from "@/infrastructure/browser/fullscreen";
import { syncAnticheatPhaseWithExamStatus } from "@/features/contest/anticheat/orchestrator";

export interface UseExamStateProps {
  contestId: string;
  examStatus?: ExamStatusType;
  isExamMonitored?: boolean;
  lockReason?: string;
  isBypassed: boolean;
  requestFullscreen: () => Promise<unknown>;
}

/** Reflects server-projected exam state only; it never applies local penalties. */
export function useExamState({
  contestId,
  examStatus,
  isExamMonitored,
  lockReason,
  isBypassed,
  requestFullscreen,
}: UseExamStateProps) {
  const examState = useMemo<ExamModeState>(() => ({
    isActive: examStatus === "in_progress" && !!isExamMonitored && !isBypassed,
    isLocked: examStatus === "locked",
    lockReason,
    violationCount: 0,
  }), [examStatus, isExamMonitored, isBypassed, lockReason]);
  const [transition, setTransition] = useState({ contestId, examStatus, show: false });
  if (transition.contestId !== contestId || transition.examStatus !== examStatus) {
    setTransition({
      contestId,
      examStatus,
      show: transition.contestId === contestId && transition.examStatus === "locked" && examStatus === "paused",
    });
  }

  useEffect(() => {
    syncAnticheatPhaseWithExamStatus(contestId, examStatus);
  }, [contestId, examStatus]);

  const handleUnlockContinue = useCallback(async () => {
    setTransition(current => ({ ...current, show: false }));
    if (!isFullscreen()) await requestFullscreen().catch(() => undefined);
  }, [requestFullscreen]);

  return { examState, showUnlockNotification: transition.show, handleUnlockContinue };
}

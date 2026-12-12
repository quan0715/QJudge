import { candidateEnd } from "../domain/individualTiming";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { useInterval } from "@/shared/hooks/useInterval";

interface UseContestTimersParams {
  contest: ContestDetail | null;
  contestId?: string;
  refreshContest?: () => Promise<void> | void;
  /** Disable main contest countdown computation (e.g., non-layout consumers) */
  enableMainCountdown?: boolean;
}

const DEFAULT_TIME = "00:00:00";

const pad = (value: number) => value.toString().padStart(2, "0");

// Long windows read as "29d 06:44:21" instead of "702:44:21".
export const formatCountdown = (diffMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return days > 0 ? `${days}d ${clock}` : clock;
};

export const useContestTimers = ({
  contest,
  contestId,
  refreshContest,
  enableMainCountdown = true,
}: UseContestTimersParams) => {
  const [timeLeft, setTimeLeft] = useState(DEFAULT_TIME);
  const [isCountdownToStart, setIsCountdownToStart] = useState(false);
  const hasRefreshedForTimerExpiration = useRef(false);

  const updateContestCountdown = useCallback(() => {
    if (!enableMainCountdown || !contest?.startTime || !contest?.endTime) {
      setTimeLeft(DEFAULT_TIME);
      setIsCountdownToStart(false);
      return;
    }

    const now = Date.now() + (contest.serverTimeOffsetMs ?? 0);
    const start = new Date(contest.startTime).getTime();
    const end = new Date(candidateEnd(contest)).getTime();
    const contestNotStartedYet = now < start;
    setIsCountdownToStart(contestNotStartedYet);

    const targetTime = contestNotStartedYet ? start : end;
    const diff = targetTime - now;

    if (diff <= 0) {
      setTimeLeft(DEFAULT_TIME);
      if (!hasRefreshedForTimerExpiration.current) {
        hasRefreshedForTimerExpiration.current = true;
        if (refreshContest) {
          void refreshContest();
        }
      }
      return;
    }

    setTimeLeft(formatCountdown(diff));
  }, [contest, enableMainCountdown, refreshContest]);

  useEffect(() => {
    hasRefreshedForTimerExpiration.current = false;
  }, [contestId, contest?.scheduleRevision, contest?.deadlineAt, contest?.endTime]);

  useEffect(() => {
    const timerId = setTimeout(updateContestCountdown, 0);
    return () => clearTimeout(timerId);
  }, [updateContestCountdown]);

  useInterval(() => {
    updateContestCountdown();
  }, contest && enableMainCountdown ? 1000 : null);

  return {
    timeLeft,
    isCountdownToStart,
  };
};

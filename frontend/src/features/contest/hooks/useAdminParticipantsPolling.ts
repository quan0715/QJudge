import { useRef } from "react";
import { useContestPolling } from "./useContestPolling";

import type { ContestDetail } from "@/core/entities/contest.entity";
import { useContestAdmin } from "@/features/contest/contexts";
import { isContestInExamWindow } from "@/features/contest/domain/examWindow";

/** The single owner of roster polling for the contest admin dashboard. */
export const useAdminParticipantsPolling = (
  contest: Pick<ContestDetail, "startTime" | "endTime"> | null | undefined,
  intervalMs = 10000,
  includeArrivalWindow = false,
  includeDepartureWindow = false,
) => {
  const { refreshParticipants } = useContestAdmin();
  const inFlightRef = useRef(false);
  useContestPolling(async () => {
    if (inFlightRef.current) return;
    const examWindow = { startTime: contest?.startTime ?? "", endTime: contest?.endTime ?? "" };
    const now = Date.now();
    const beforeStart = includeArrivalWindow && now < Date.parse(examWindow.startTime);
    if (!includeDepartureWindow && !beforeStart && !isContestInExamWindow(examWindow, now)) return;
    inFlightRef.current = true;
    try {
      await refreshParticipants();
    } finally {
      inFlightRef.current = false;
    }
  }, { intervalMs, refreshOnVisible: true });
};

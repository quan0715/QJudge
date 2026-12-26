import { useContestPolling } from "./useContestPolling";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ContestDetail, ExamRuntimeState, ExamStatusType } from "@/core/entities/contest.entity";
import { getRuntimeState, EXAM_STARTED_EVENT, EXAM_SUBMITTED_EVENT } from "@/infrastructure/api/repositories/exam.repository";

export const mergeExamRuntimeState = (contest: ContestDetail | null, state: ExamRuntimeState | null, confirmedStatus?: ExamStatusType | null): ContestDetail | null => {
  if (!contest) return contest;
  if (!state || state.schedule_revision < (contest.scheduleRevision ?? 0)) return confirmedStatus ? { ...contest, examStatus: confirmedStatus } : contest;
  return { ...contest, startTime: state.start_time ?? contest.startTime,
    individualDurationMinutes: state.individual_duration_minutes === undefined
      ? contest.individualDurationMinutes : state.individual_duration_minutes,
    deadlineAt: state.deadline_at === undefined ? contest.deadlineAt : state.deadline_at,
    endTime: state.end_time ?? contest.endTime, scheduleRevision: state.schedule_revision,
    lockReason: state.lock_reason ?? contest.lockReason,
    examStatus: confirmedStatus ?? state.exam_status, serverTimeOffsetMs: state.serverOffsetMs };
};

/** One owner at the contest route. Abort plus generation protects same-revision
 * status/grant changes; revision separately prevents server snapshot rollback. */
export function useExamRuntimeState(contestId?: string) {
  const owner = useMemo(() => ({ contestId }), [contestId]);
  const [snapshot, setSnapshot] = useState<{
    owner: typeof owner;
    state: ExamRuntimeState | null; confirmedStatus: ExamStatusType | null;
  }>({ owner, state: null, confirmedStatus: null });
  // Clearing a previous attempt's grants must not lower the schedule watermark.
  const activeOwner = useRef<typeof owner | null>(null);
  const acceptedRevision = useRef(-1);
  const generation = useRef(0);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback((): Promise<void> => {
    if (!contestId || activeOwner.current !== owner) return Promise.resolve();
    const current = ++generation.current;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    return getRuntimeState(contestId, controller.signal).then((next) => {
      if (current !== generation.current || controller.signal.aborted) return;
      const serverNow = Date.parse(next.server_now);
      if (!Number.isFinite(serverNow) || !Number.isSafeInteger(next.schedule_revision) ||
        !["not_started", "in_progress", "paused", "locked", "submitted"].includes(next.exam_status)) return;
      const receivedAt = Date.now();
      if (next.schedule_revision < acceptedRevision.current) return;
      acceptedRevision.current = next.schedule_revision;
      setSnapshot({ owner, state: { ...next, serverOffsetMs: serverNow - receivedAt }, confirmedStatus: null });
    }).catch(() => { /* Connectivity never changes answer permissions. */ });
  }, [contestId, owner]);
  useEffect(() => {
    acceptedRevision.current = -1;
    if (!contestId) return;
    activeOwner.current = owner;
    void refresh();
    const confirm = (event: Event, status: ExamStatusType) => {
      if ((event as CustomEvent).detail?.contestId !== contestId) return;
      // Admission/submission already succeeded. Drop pre-transition reads and
      // keep that status while optional polling fails or is superseded. A new
      // admission must not reuse the previous attempt's identity/upload grant.
      generation.current += 1;
      request.current?.abort();
      setSnapshot(previous => ({
        owner,
        state: status === "in_progress" || previous.owner !== owner ? null : previous.state,
        confirmedStatus: status,
      }));
      void refresh();
    };
    const started = (event: Event) => confirm(event, "in_progress");
    const submitted = (event: Event) => confirm(event, "submitted");
    window.addEventListener(EXAM_STARTED_EVENT, started);
    window.addEventListener(EXAM_SUBMITTED_EVENT, submitted);
    return () => {
      activeOwner.current = null;
      generation.current += 1;
      request.current?.abort();
      window.removeEventListener(EXAM_STARTED_EVENT, started);
      window.removeEventListener(EXAM_SUBMITTED_EVENT, submitted);
    };
  }, [contestId, owner, refresh]);
  useContestPolling(refresh, {
    intervalMs: contestId ? 5000 : undefined,
    background: true,
    refreshOnVisible: true,
    refreshOnReconnect: true,
  });
  const { state, confirmedStatus } = snapshot.owner === owner
    ? snapshot
    : { state: null, confirmedStatus: null };
  return { state, confirmedStatus, refresh };
}

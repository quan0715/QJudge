import { useCallback, useRef } from "react";
import type { NavigateFunction } from "react-router-dom";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { enterExamUseCase } from "@/core/usecases/exam/enterExam.usecase";
import { leaveExamUseCase } from "@/core/usecases/exam/leaveExam.usecase";
import {
  endExam,
  examSessionRepository,
  isSubmittedExamSessionResponse,
} from "@/infrastructure/api/repositories/exam.repository";
import {
  exitFullscreen,
  isFullscreen,
  requestFullscreen,
} from "@/infrastructure/browser/fullscreen";
import { useIntegritySignalEmitter } from "@/features/contest/anticheat/integrity/IntegrityRuntimeContext";
import { emitIntegritySignalBestEffort } from "@/features/contest/anticheat/integrity/emitIntegritySignalBestEffort";
import { flushUploadsForSubmit } from "@/features/contest/anticheat/integrity/flushUploadsForSubmit";
import { useIntegrityUploadOwner } from "@/features/contest/contexts/IntegrityUploadProvider";
import { clearExamPrecheckPassed } from "@/features/contest/anticheat/examPrecheckGate";
import {
  clearExamCaptureSessionId,
  getExamCaptureSessionId,
} from "@/shared/state/examCaptureSessionStore";
import {
  clearPrecheckScreenShareHandoff,
  clearRuntimeScreenShareHandoff,
} from "@/features/contest/anticheat/screenShareHandoffStore";
import {
  clearPrecheckWebcamHandoff,
  clearRuntimeWebcamHandoff,
} from "@/features/contest/anticheat/webcamHandoffStore";
import { shouldWarnOnExit } from "@/features/contest/domain/contestRuntimePolicy";
import { getContestTypeModule } from "@/features/contest/modules/registry";
import {
  beginAnticheatTermination,
  markAnticheatTerminal,
  syncAnticheatPhaseWithExamStatus,
} from "@/features/contest/anticheat/orchestrator";
import { stopCaptureForContest } from "@/features/contest/anticheat/captureLifecycle";
import useExamSubmissionProgress from "@/features/contest/hooks/useExamSubmissionProgress";
import {
  getClassroomContestDashboardPath,
  getClassroomContestPrecheckPath,
  getExamWelcomePath,
  getExamReceiptPath,
  getClassroomContestSolvePath,
} from "@/features/contest/domain/contestRoutePolicy";
import { getClassroomBackPath } from "@/features/contest/domain/contestAdminPaths";

type RefreshFn = () => Promise<void>;
type ErrorHandler = (message: string) => void;

interface UseContestExamActionsParams {
  contest: ContestDetail | null;
  contestId?: string;
  classroomId?: string;
  hasEnded: boolean;
  refreshContest: RefreshFn;
  navigate: NavigateFunction;
  messages: {
    startError: string;
    popupBlocked: string;
    endError: string;
    exitError: string;
  };
  onError: ErrorHandler;
}

export const useContestExamActions = ({
  contest,
  contestId,
  classroomId: routeClassroomId,
  hasEnded,
  refreshContest,
  navigate,
  messages,
  onError,
}: UseContestExamActionsParams) => {
  const submissionProgress = useExamSubmissionProgress();
  const integrity = useIntegritySignalEmitter();
  const uploadOwner = useIntegrityUploadOwner();
  const cleanupExamArtifacts = useCallback((
    id: string,
    stopReason: "manual" | "submitted" = "manual",
  ) => {
    stopCaptureForContest(id, stopReason);
    clearExamCaptureSessionId(id);
    clearExamPrecheckPassed(id);
    clearRuntimeScreenShareHandoff(true);
    clearPrecheckScreenShareHandoff(true);
    clearRuntimeWebcamHandoff(true);
    clearPrecheckWebcamHandoff(true);
  }, []);

  const examTab = useRef<{ contestId: string; window: Window } | null>(null);

  const resuming = useRef(false);
  const handleStartExam = useCallback(async () => {
    if (!contest || !contestId) return;

    if (contest.cheatDetectionEnabled) {
      // Force every new start/resume attempt from dashboard to pass precheck again.
      clearExamPrecheckPassed(contest.id);
    }

    const module = getContestTypeModule(contest.contestType);
    const classroomId = routeClassroomId || contest.boundClassroomId;
    if (!classroomId) {
      onError(messages.startError);
      return;
    }
    const answeringEntryPath = module.student.getAnsweringEntryPath(contest.id, { ...contest, boundClassroomId: classroomId });
    const precheckPath = getClassroomContestPrecheckPath(classroomId, contest.id);

    const welcomePath = getExamWelcomePath(classroomId, contestId);

    // In-room coding exams use the current tab. The overview would otherwise
    // follow the new tab into the editor as soon as it polls the attempt.
    if (contest.contestType === "coding" && contest.attendancePatrol && !contest.cheatDetectionEnabled && !contest.individualDurationMinutes) {
      const solveRoot = getClassroomContestSolvePath(classroomId, contestId);
      const solvePath = window.location.pathname.startsWith(solveRoot + "/")
        ? window.location.pathname
        : contest.problems?.length ? answeringEntryPath : solveRoot;
      if (contest.examStatus === "in_progress") {
        navigate(solvePath, { replace: true });
      } else if (contest.examStatus === "paused") {
        if (resuming.current) return;
        resuming.current = true;
        try {
          const result = await enterExamUseCase({ contestId, cheatDetectionEnabled: false, answeringEntryPath: solvePath }, examSessionRepository);
          if (!result.success) return onError(result.error || messages.startError);
          await refreshContest();
          navigate(solvePath, { replace: true });
        } catch {
          onError(messages.startError);
        } finally {
          resuming.current = false;
        }
      } else {
        navigate(welcomePath);
      }
      return;
    }

    // Open during the click so the browser can grant a tab before the start API settles.
    const previous = examTab.current;
    if (previous?.contestId === contestId && !previous.window.closed && contest.examStatus !== "submitted") {
      try {
        const url = previous.window.location;
        const solvePath = getClassroomContestSolvePath(classroomId, contestId);
        const onExamPage = url.pathname === welcomePath || url.pathname === precheckPath || url.pathname === solvePath ||
          url.pathname.startsWith(`${solvePath}/`);
        if (url.href === "about:blank" || onExamPage) {
          previous.window.focus();
          return;
        }
      } catch {
        // The student may have navigated the tab to another origin.
      }
    }
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      onError(messages.popupBlocked);
      return;
    }
    tab.opener = null;
    examTab.current = { contestId, window: tab };
    if (contest.examStatus !== "in_progress" && contest.examStatus !== "paused") {
      tab.location.replace(welcomePath);
      return;
    }
    if (contest.examStatus === "in_progress" && !contest.cheatDetectionEnabled) {
      tab.location.replace(answeringEntryPath);
      return;
    }
    const result = await enterExamUseCase({
      contestId: contest.id,
      cheatDetectionEnabled: contest.cheatDetectionEnabled,
      answeringEntryPath,
      precheckPath,
    }, examSessionRepository);

    if (!result.success || !result.navigateTo) {
      tab.close();
      onError(result.error || messages.startError);
      return;
    }
    if (!tab.closed) tab.location.replace(result.navigateTo);
    await refreshContest();
  }, [contest, contestId, routeClassroomId, navigate, messages.startError, messages.popupBlocked, onError, refreshContest]);

  const handleEndExam = useCallback(async (workspace = false) => {
    if (!contest) return false;
    const uploadSessionId = getExamCaptureSessionId(contest.id);
    const sourceModule = "screen_share" as const;

    const success = await submissionProgress.run({
      handlers: {
        recording: async () => {
          await emitIntegritySignalBestEffort(integrity, {
            eventType: "exam_submit_initiated",
            clientOccurredAtMs: Date.now(),
            payload: {
              source: "contest_dashboard:end_exam",
              module: sourceModule,
              module_role: "primary",
              ...(uploadSessionId ? { upload_session_id: uploadSessionId } : {}),
            },
          });
          beginAnticheatTermination(contest.id);
        },
        uploading: async () => {
          if (uploadOwner) await flushUploadsForSubmit(uploadOwner.flush);
        },
        finalizing: async () => {
          const response = uploadSessionId
            ? await endExam(contest.id, {
                upload_session_id: uploadSessionId,
                source_module: sourceModule,
              })
            : await endExam(contest.id, {
                source_module: sourceModule,
              });
          if (!isSubmittedExamSessionResponse(response)) {
            throw new Error("Exam submission did not complete");
          }
          await refreshContest();
          markAnticheatTerminal(contest.id);
        },
      },
    });

    if (!success) {
      syncAnticheatPhaseWithExamStatus(contest.id, contest.examStatus);
      if (workspace) submissionProgress.close();
      else onError(messages.endError);
      return false;
    }
    cleanupExamArtifacts(contest.id, "submitted");
    const classroomId = routeClassroomId || contest.boundClassroomId;
    if (!workspace && classroomId) navigate(getExamReceiptPath(classroomId, contest.id), { replace: true });
    return true;
  }, [
    cleanupExamArtifacts,
    contest,
    routeClassroomId,
    navigate,
    messages.endError,
    onError,
    refreshContest,
    submissionProgress,
    integrity,
    uploadOwner,
  ]);

  const handleExit = useCallback(async () => {
    if (!contestId || !contest) return;

    try {
      const shouldEndExam = shouldWarnOnExit(contest, hasEnded);
      const uploadSessionId = getExamCaptureSessionId(contest.id);
      const sourceModule = "screen_share" as const;
      let navigateTo = contest.boundClassroomId
        ? getClassroomContestDashboardPath(contest.boundClassroomId, contest.id)
        : getClassroomBackPath(routeClassroomId);

      if (shouldEndExam) {
        const success = await submissionProgress.run({
          handlers: {
            recording: async () => {
              await emitIntegritySignalBestEffort(integrity, {
                eventType: "exam_submit_initiated",
                clientOccurredAtMs: Date.now(),
                payload: {
                  source: "contest_dashboard:exit_exam",
                  module: sourceModule,
                  module_role: "primary",
                  ...(uploadSessionId ? { upload_session_id: uploadSessionId } : {}),
                },
              });
              beginAnticheatTermination(contest.id);
            },
            finalizing: async () => {
              const result = await leaveExamUseCase({
                contestId: contest.id,
                shouldEndExam,
                uploadSessionId: uploadSessionId || undefined,
                sourceModule,
                navigateTo,
              }, { ...examSessionRepository, exitFullscreen });
              if (!result.success) {
                throw new Error(result.error || "Failed to leave exam");
              }
              navigateTo = result.navigateTo;
              markAnticheatTerminal(contest.id);
            },
          },
        });

        if (!success) {
          syncAnticheatPhaseWithExamStatus(contest.id, contest.examStatus);
          onError(messages.exitError);
          return;
        }
      } else {
        const result = await leaveExamUseCase({
          contestId: contest.id,
          shouldEndExam: false,
          uploadSessionId: undefined,
          navigateTo,
        }, { ...examSessionRepository, exitFullscreen });
        if (!result.success) {
          onError(result.error || messages.exitError);
          return;
        }
        navigateTo = result.navigateTo;
      }

      cleanupExamArtifacts(contest.id, shouldEndExam ? "submitted" : "manual");
      const classroomId = routeClassroomId || contest.boundClassroomId;
      if (shouldEndExam && classroomId) navigate(getExamReceiptPath(classroomId, contest.id), { replace: true });
      else navigate(navigateTo);
    } catch {
      syncAnticheatPhaseWithExamStatus(contest.id, contest.examStatus);
      onError(messages.exitError);
    }
  }, [
    cleanupExamArtifacts,
    contest,
    contestId,
    hasEnded,
    routeClassroomId,
    messages.exitError,
    navigate,
    onError,
    submissionProgress,
    integrity,
  ]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!isFullscreen()) {
        await requestFullscreen();
      } else {
        await exitFullscreen();
      }
    } catch (error) {
      console.error("Error toggling fullscreen:", error);
    }
  }, []);

  return {
    handleStartExam,
    handleEndExam,
    handleExit,
    toggleFullscreen,
    submissionProgress,
  };
};

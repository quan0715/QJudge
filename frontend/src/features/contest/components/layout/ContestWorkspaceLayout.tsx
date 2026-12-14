import { Button, Dialog, DialogBar, DialogBody, DialogClose, DialogTitle } from "@/shared/ui/kit";
import { useEffect, useState } from "react";
import { Outlet, useParams } from "react-router-dom";
import { InlineLoading } from "@carbon/react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/shared/ui/EmptyState";
import { ContestProvider } from "@/features/contest/contexts/ContestContext";
import { ContestRuntimeNavigatorProvider } from "@/features/contest/contexts/ContestRuntimeNavigatorContext";
import { ContestJudgeQueueProvider } from "@/features/contest/contexts/ContestJudgeQueueProvider";
import ExamModeWrapper from "@/features/contest/components/ExamModeWrapper";
import ExamSubmissionProgressModal from "@/features/contest/components/exam/ExamSubmissionProgressModal";
import { useContestExamActions } from "@/features/contest/hooks/useContestExamActions";
import { useContestLayoutState } from "@/features/contest/hooks/useContestLayoutState";
import { getClassroomBackPath } from "@/features/contest/domain/contestAdminPaths";
import { hasExamPrecheckPassed } from "@/features/contest/anticheat/examPrecheckGate";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { rememberLastClassroom } from "@/infrastructure/browser/lastClassroom";

const PROTECTED_EXAM_STATUSES = new Set([
  "in_progress",
  "paused",
  "locked",
  "submitted",
]);

const ContestWorkspaceLayout = () => {
  const { classroomId } = useParams<{ classroomId?: string }>();
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const {
    runtime,
    contestId,
    contest,
    contestLoading,
    isSolvePage,
    contestNotFound,
    contestError,
    isRefreshing,
    hasEnded,
    isAdmin,
    scoreboardData,
    refreshContest,
    navigate,
  } = useContestLayoutState();
  const { user } = useAuth();
  const userId = user?.id;

  const [errorModalOpen, setErrorModalOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const boundClassroomId = classroomId || contest?.boundClassroomId || undefined;
  const adminPath =
    boundClassroomId && contestId
      ? `/classrooms/${boundClassroomId}/contest/${contestId}/admin`
      : getClassroomBackPath(boundClassroomId);

  const loadedContestId = contest?.id;
  useEffect(() => {
    if (!loadedContestId || !boundClassroomId || userId === undefined) return;
    rememberLastClassroom(userId, boundClassroomId);
  }, [loadedContestId, boundClassroomId, userId]);

  const showError = (msg: string) => {
    setErrorMessage(msg);
    setErrorModalOpen(true);
  };

  const {
    handleStartExam,
    handleEndExam,
    submissionProgress,
  } = useContestExamActions({
    classroomId,
    contest,
    contestId,
    hasEnded,
    refreshContest,
    navigate,
    messages: {
      popupBlocked: t("precheck.popupBlocked"),
      startError: t("error.startExamFailed"),
      endError: t("error.endExamFailed"),
      exitError: t("error.exitFailed"),
    },
    onError: showError,
  });

  const outlet = (
    <Outlet
      context={{
        refreshContest,
        onStartExam: handleStartExam,
        onEndExam: handleEndExam,
        onGoToAnswering: handleStartExam,
        onOpenAdminPanel: isAdmin ? () => navigate(adminPath) : undefined,
        isAdmin,
      }}
    />
  );

  const shouldProtectContestSurface =
    !!contestId &&
    !!contest &&
    !!contest.hasJoined &&
    !!contest.cheatDetectionEnabled &&
    !!contest.examStatus &&
    PROTECTED_EXAM_STATUSES.has(contest.examStatus) &&
    (isSolvePage || contest.examStatus !== "in_progress" || hasExamPrecheckPassed(contestId));

  const contestSurface = shouldProtectContestSurface ? (
    <ExamModeWrapper
      contestId={contestId || ""}
      cheatDetectionEnabled={!!contest?.cheatDetectionEnabled}
      isExamMonitored={!!contest?.isExamMonitored}
      requiresFullscreen={!!contest?.requiresFullscreen}
      hasEnded={hasEnded}
      lockReason={contest?.lockReason}
      examStatus={contest?.examStatus}
      onRefresh={refreshContest}
    >
      {outlet}
    </ExamModeWrapper>
  ) : (
    outlet
  );

  if (contestLoading) {
    return (
      <div style={{ padding: "2rem" }}>
        <InlineLoading description={tc("message.loading")} />
      </div>
    );
  }

  if (contestNotFound) {
    return null;
  }

  if (!contest && contestError) {
    return (
      <EmptyState
        title={tc("message.error")}
        description={contestError.message}
        action={<Button kind="primary" disabled={isRefreshing} onClick={() => void refreshContest()}>{tc("button.retry", "重試")}</Button>}
      />
    );
  }

  return (
    <ContestProvider
      runtime={runtime}
      initialContest={contest}
      initialScoreboardData={scoreboardData}
      onRefresh={refreshContest}
    >
      <ContestRuntimeNavigatorProvider>
        <ContestJudgeQueueProvider>
          {contestSurface}
        </ContestJudgeQueueProvider>
      </ContestRuntimeNavigatorProvider>

      <ExamSubmissionProgressModal
        state={submissionProgress.state}
        onRequestClose={submissionProgress.close}
      />

      <Dialog open={errorModalOpen} onClose={() => setErrorModalOpen(false)} size="sm">
        <DialogBar>
          <DialogTitle>{tc("message.error")}</DialogTitle>
          <DialogClose label={tc("button.close")} />
        </DialogBar>
        <DialogBody role="alert">{errorMessage}</DialogBody>
      </Dialog>
    </ContestProvider>
  );
};

export default ContestWorkspaceLayout;

import { Dialog, DialogBar, DialogBody, DialogClose, DialogTitle } from "@/shared/ui/kit";
import { useIndividualDeadline } from "../../hooks/useIndividualDeadline";
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { isContestEnded } from '@/core/entities/contest.entity';
import { useDisablePanel } from '@/features/app/contexts/useDisablePanel';
import ExamSubmissionProgressModal from '@/features/contest/components/exam/ExamSubmissionProgressModal';
import { useContest } from '@/features/contest/contexts/ContestContext';
import { useContestExamActions } from '@/features/contest/hooks/useContestExamActions';
import { hasExamPrecheckPassed } from '@/features/contest/anticheat/examPrecheckGate';
import {
  getClassroomContestDashboardPath,
  getExamReceiptPath,
  getClassroomContestPrecheckPath,
  shouldRouteToPrecheck,
} from '@/features/contest/domain/contestRoutePolicy';

interface Props {
  children: ReactNode;
}

export const RuntimeRouteWrapper = ({ children }: Props) => {
  const { t } = useTranslation('contest');
  const { t: tc } = useTranslation('common');
  const { classroomId, contestId } = useParams<{
    classroomId?: string;
    contestId?: string;
  }>();
  const navigate = useNavigate();
  const { contest, loading, refreshContest } = useContest();
  const timeUp = useIndividualDeadline(contest);
  const hasEnded = !!contest && (contest.individualDurationMinutes ? timeUp : isContestEnded(contest));
  const boundClassroomId = classroomId || contest?.boundClassroomId || undefined;

  const [errorOpen, setErrorOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Closes right-side AI chat panel for the lifetime of this wrapper
  useDisablePanel('right');

  // Single owner of the precheck redirect for every contest type. This wrapper
  // covers both answering routes, so a new exam type inherits the gate without
  // reimplementing it in its own screen.
  useEffect(() => {
    if (!contestId || !contest || !boundClassroomId || timeUp || (contest.individualDurationMinutes && contest.examStatus === "not_started")) return;
    if (
      !shouldRouteToPrecheck({
        contest,
        precheckPassed: hasExamPrecheckPassed(contestId),
      })
    ) {
      return;
    }
    navigate(getClassroomContestPrecheckPath(boundClassroomId, contestId), {
      replace: true,
    });
  }, [boundClassroomId, contest, contestId, navigate, timeUp]);

  const showError = (msg: string) => {
    setErrorMessage(msg);
    setErrorOpen(true);
  };

  const examActions = useContestExamActions({
    contest,
    contestId,
    hasEnded,
    refreshContest,
    navigate,
    messages: {
      popupBlocked: t("precheck.popupBlocked"),
      startError: t('error.startExamFailed'),
      endError: t('error.endExamFailed'),
      exitError: t('error.exitFailed'),
    },
    onError: showError,
  });

  // Guard: don't render runtime content until contest is loaded. The contest
  // surface wrapper owns ExamModeWrapper so dashboard and solve share one
  // monitoring lifecycle.
  if (loading || !contest) return null;
  if (contest.individualDurationMinutes && boundClassroomId && contestId) {
    if (contest.examStatus === "submitted") {
      return <Navigate to={getExamReceiptPath(boundClassroomId, contestId)} replace />;
    }
    if (contest.examStatus === "not_started") {
      return <Navigate to={getClassroomContestDashboardPath(boundClassroomId, contestId)} replace />;
    }
    if (timeUp || !contest.deadlineAt) {
      return <p role="status">{t("individual.collecting", "作答時間已到，正在確認交卷")}</p>;
    }
  }

  return (
    <>
      {children}

      <ExamSubmissionProgressModal
        state={examActions.submissionProgress.state}
        onRequestClose={examActions.submissionProgress.close}
      />

      <Dialog open={errorOpen} onClose={() => setErrorOpen(false)} size="sm">
        <DialogBar>
          <DialogTitle>{tc("message.error")}</DialogTitle>
          <DialogClose label={tc("button.close")} />
        </DialogBar>
        <DialogBody role="alert">{errorMessage}</DialogBody>
      </Dialog>
    </>
  );
};

export default RuntimeRouteWrapper;

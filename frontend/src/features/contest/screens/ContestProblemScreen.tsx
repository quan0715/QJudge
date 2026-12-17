import { getExamLockReason } from "../constants/eventTaxonomy";
import { useExamRehearsal } from "@/features/contest/contexts/ExamRehearsal";
import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useContestNavigationGuard } from "@/features/contest/hooks/useContestNavigationGuard";
import { SkeletonBlock, Button } from "@/shared/ui/kit";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { isContestEnded } from "@/core/entities/contest.entity";
import { useContestProblemSelection } from "@/features/contest/hooks/useContestProblemSelection";

// Components
import { useCodingRuntimeNavigator } from "@/features/contest/hooks/useCodingRuntimeNavigator";
import { useJudgeProblemStatuses, useLatestSubmissionVerdicts } from "@/features/problems/contexts/useJudgeQueue";
import { CodingAnswerCard } from "../components/coding/CodingAnswerCard";
import ContestProblemSubmissions from "@/features/contest/components/solver/submissions/ContestProblemSubmissions";
import {
  getClassroomContestDashboardPath,
  getClassroomContestSolvePath,
} from "@/features/contest/domain/contestRoutePolicy";
import { getClassroomBackPath } from "@/features/contest/domain/contestAdminPaths";
import "./ContestProblemScreen.scss";

const ContestProblemScreen = () => {
  const { t } = useTranslation("contest");
  const { contestId, classroomId, problemId } = useParams<{
    contestId?: string;
    classroomId?: string;
    problemId: string;
  }>();
  const navigate = useNavigate();
  const rehearsal = useExamRehearsal();
  // Keep trial edits across question changes, then drop them when leaving the solver.
  const [draftStorage] = useState(() => {
    if (!rehearsal) return undefined;
    const edits = new Map<string, string>();
    return {
      getItem: (key: string) => edits.get(key) ?? null,
      setItem: (key: string, value: string) => { edits.set(key, value); },
    };
  });
  const { user } = useAuth();
  const { contest, scoreboardData, loading: contestLoading } = useContest();
  const retakeId = contest?.retakeId;
  const scopedDrafts = useMemo(() => {
    if (draftStorage || !retakeId) return draftStorage;
    // A retake starts with a blank editor. A reconnect keeps the same draft.
    return {
      getItem: (key: string) => localStorage.getItem(`${key}:retake:${retakeId}`),
      setItem: (key: string, value: string) => localStorage.setItem(`${key}:retake:${retakeId}`, value),
    };
  }, [draftStorage, retakeId]);
  const effectiveClassroomId = classroomId || contest?.boundClassroomId || undefined;
  const classroomContestContext = useMemo(
    () => (classroomId && contestId ? { classroomId, contestId } : null),
    [classroomId, contestId],
  );
  const fallbackLobbyPath = rehearsal ? rehearsal.home : classroomContestContext
    ? getClassroomContestDashboardPath(
        classroomContestContext.classroomId!,
        classroomContestContext.contestId!,
      )
    : effectiveClassroomId && contestId
      ? getClassroomContestDashboardPath(effectiveClassroomId, contestId)
      : getClassroomBackPath(effectiveClassroomId);

  const hasEnded = !!contest && isContestEnded(contest);
  useContestNavigationGuard(
    contestId,
    !rehearsal && contest?.status === "published" && !hasEnded,
  );

  // Find current user's rank data for solved status
  const myRank = useMemo(() => {
    if (!scoreboardData?.rows || !user) return null;
    const userId = user.id?.toString();
    const byId = userId
      ? scoreboardData.rows.find((row) => row.userId === userId)
      : null;
    if (byId) return byId;
    return (
      scoreboardData.rows.find((row) => row.displayName === user.username) ||
      null
    );
  }, [scoreboardData, user]);

  // Use the contest problem selection hook
  const problemSelection = useContestProblemSelection({
    contest,
    myRank,
    initialProblemId: problemId,
  });

  useEffect(() => {
    if (!contestId || contest?.contestType !== "coding") return;
    if (problemId || (rehearsal && contest.problems?.length)) return;

    if (problemSelection.selectedProblemId) {
      const nextPath = classroomContestContext
        ? getClassroomContestSolvePath(
            classroomContestContext.classroomId!,
            classroomContestContext.contestId!,
            problemSelection.selectedProblemId,
          )
        : effectiveClassroomId
          ? getClassroomContestSolvePath(
              effectiveClassroomId,
              contestId,
              problemSelection.selectedProblemId,
            )
          : "/classrooms";
      navigate(nextPath, { replace: true });
      return;
    }

    if ((contest.problems?.length ?? 0) === 0) {
      navigate(
        fallbackLobbyPath,
        { replace: true },
      );
    }
  }, [
    rehearsal,
    classroomId,
    classroomContestContext,
    contest?.contestType,
    contest?.problems,
    fallbackLobbyPath,
    navigate,
    contestId,
    problemId,
    problemSelection.selectedProblemId,
    effectiveClassroomId,
  ]);

  const solvedIds = useMemo(() => new Set(problemSelection.problems.filter((p) => p.isSolved).map((p) => p.id)), [problemSelection.problems]);
  const verdicts = useLatestSubmissionVerdicts();
  const judgeStatuses = useJudgeProblemStatuses();
  useCodingRuntimeNavigator(contest?.problems ?? [], problemSelection.selectedProblemId, solvedIds, problemSelection.selectProblem, judgeStatuses, verdicts);

  // Check view permissions
  const canView =
    (contest?.status === "published" &&
      contest?.hasStarted &&
      contest?.examStatus !== "locked");

  const isSubmissionDisabled =
    contest?.status !== "published" || hasEnded;

  // Loading state
  if (contestLoading) {
    return (
      <div className="contest-problem-page contest-problem-page--loading">
        <SkeletonBlock />
      </div>
    );
  }

  if (contest?.examStatus === "locked" && !rehearsal) {
    return <div role="alert" className="contest-problem-page contest-problem-page--error">
      <h3>{t("examStatus.locked")}</h3>
      <p>{getExamLockReason(t, contest.lockReason)}</p>
      <p>{t("patrol.lockedHelp")}</p>
    </div>;
  }

  // Permission check
  if (!canView) {
    return (
      <div className="contest-problem-page contest-problem-page--error">
        <h3>{t("error.cannotViewProblem")}</h3>
        <Button
          kind="secondary"
          onClick={() => navigate(fallbackLobbyPath)}
        >
          {t("button.backToLobby")}
        </Button>
      </div>
    );
  }

  // Problem loading state
  if (problemSelection.isProblemLoading || (!problemSelection.selectedProblem && !problemSelection.error)) {
    return (
      <div className="contest-problem-page contest-problem-page--loading">
        <SkeletonBlock />
      </div>
    );
  }

  // Error state
  if (problemSelection.error || !problemSelection.selectedProblem) {
    return (
      <div className="contest-problem-page contest-problem-page--error">
        <h3>{t("error.loadProblemFailed")}</h3>
        <Button
          kind="secondary"
          onClick={() => navigate(fallbackLobbyPath)}
        >
          {t("button.backToLobby")}
        </Button>
      </div>
    );
  }

  return (
    <div className="contest-problem-page">
      <CodingAnswerCard
        points={contest?.problems.find(item => item.id === problemSelection.selectedProblemId)?.maxScore}
        key={JSON.stringify([problemSelection.selectedProblemId, retakeId])}
        problem={problemSelection.selectedProblem}
        problemLabel={problemSelection.selectedProblemLabel}
        contestId={contestId!}
        disableCopy={contest?.cheatDetectionEnabled}
        draftStorage={scopedDrafts}
        submissionDisabled={isSubmissionDisabled}
        renderSubmissions={() => (
          <ContestProblemSubmissions
            contestId={contestId!}
            codingProblemId={problemSelection.selectedCodingProblemId || ""}
          />
        )}
      />
    </div>
  );
};

export default ContestProblemScreen;

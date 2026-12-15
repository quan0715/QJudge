import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isIndividualJudging } from "../../../domain/studentExamStatus";
import type { ContestDetail, ExamQuestion } from "@/core/entities/contest.entity";
import { getExamDashboardSummary, type ExamDashboardSummaryDto } from "@/infrastructure/api/repositories/exam.repository";
import { getExamQuestions } from "@/infrastructure/api/repositories/examQuestions.repository";
import {
  getExamResults,
  getMyExamAnswers,
  type ExamAnswer,
  type ExamResults,
} from "@/infrastructure/api/repositories/examAnswers.repository";
import { useInterval } from "@/shared/hooks/useInterval";
import { buildPaperQuestionLabels } from "../../../domain/paperQuestionLabels";
import { isContestParticipant } from "../../../domain/contestRuntimePolicy";
import { getMarkedQuestionIds } from "../../../screens/paperExam/hooks";
import {
  canRejoinExam,
  buildCodingProgressSummary,
  buildCodingResultItems,
  buildPaperProgressSummary,
  resolveStudentContestPhase,
  type StudentResultItem,
} from "../../studentDashboard/studentDashboardState";

export interface PaperExamDashboardData {
  loading: boolean;
  error: string | null;
  questions: ExamQuestion[];
  answers: ExamAnswer[];
  results: ExamResults | null;
}

const EMPTY_PAPER_DATA: PaperExamDashboardData = { loading: false, error: null, questions: [], answers: [], results: null };

const CONTEST_STATE_REFRESH_INTERVAL_MS = 30_000;

/** What the dashboard outside answering time reads: answers, results, the class summary and the clock. */
export function useStudentOverviewData(contest: ContestDetail, onRefreshContest?: () => Promise<void>) {
  const { t } = useTranslation("contest");
  const [localNow, setNowMs] = useState(() => Date.now());
  const [paperData, setPaperData] = useState<PaperExamDashboardData>(EMPTY_PAPER_DATA);
  const [scoreSummary, setScoreSummary] = useState<ExamDashboardSummaryDto | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [markedQuestionIds, setMarkedQuestionIds] = useState<Set<string>>(() => getMarkedQuestionIds(contest.id));
  const refreshing = useRef(false);

  const nowMs = localNow + (contest.individualDurationMinutes ? contest.serverTimeOffsetMs ?? 0 : 0);
  const phase = resolveStudentContestPhase(contest, nowMs);
  const participant = isContestParticipant(contest);
  const examStatus = contest.examStatus ?? "not_started";
  const hasAnswerRecord =
    contest.resultsPublished ||
    examStatus !== "not_started" ||
    !!contest.hasStarted ||
    !!contest.startedAt ||
    contest.problems.some((problem) => !!problem.userStatus);
  const shouldLoadPaperData = contest.contestType === "paper_exam" && participant && hasAnswerRecord && phase !== "before";

  const ticking = phase !== "after" || (participant && canRejoinExam(contest, nowMs));
  useInterval(() => setNowMs(Date.now()), ticking ? 1000 : null);

  const refreshContestState = useCallback(async () => {
    if (!onRefreshContest || document.visibilityState === "hidden" || refreshing.current) return;
    refreshing.current = true;
    try {
      await onRefreshContest();
    } catch {
      // Keep the current dashboard usable when a background refresh fails.
    } finally {
      refreshing.current = false;
    }
  }, [onRefreshContest]);

  const awaitingSubmission = contest.individualDurationMinutes && phase === "after" && examStatus === "in_progress";
  const awaitingAttendance = !!(contest.attendanceStatus?.canCheckIn || contest.attendanceStatus?.canCheckOut);
  const refreshInterval = awaitingAttendance || awaitingSubmission || isIndividualJudging(contest) ? 3000 : CONTEST_STATE_REFRESH_INTERVAL_MS;
  useInterval(
    () => void refreshContestState(),
    participant && (awaitingAttendance || phase !== "before") && onRefreshContest ? refreshInterval : null,
  );

  useEffect(() => {
    if (!participant || (!awaitingAttendance && phase === "before") || !onRefreshContest) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshContestState();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [awaitingAttendance, onRefreshContest, participant, phase, refreshContestState]);

  useEffect(() => {
    if (!shouldLoadPaperData) {
      setPaperData(EMPTY_PAPER_DATA);
      setMarkedQuestionIds(getMarkedQuestionIds(contest.id));
      return;
    }
    let cancelled = false;
    setPaperData((previous) => ({ ...previous, loading: true, error: null }));
    setMarkedQuestionIds(getMarkedQuestionIds(contest.id));
    void (async () => {
      const [questionsResult, answersResult] = await Promise.allSettled([
        getExamQuestions(contest.id),
        contest.resultsPublished ? getExamResults(contest.id) : getMyExamAnswers(contest.id),
      ]);
      if (cancelled) return;
      const published = contest.resultsPublished;
      setPaperData({
        loading: false,
        // A failed answer load must not read as "every question unanswered".
        error:
          questionsResult.status === "rejected"
            ? t("studentDashboard.errors.questionsLoadFailed", "題目資料暫時無法載入")
            : answersResult.status === "rejected"
              ? t("studentDashboard.errors.answersLoadFailed", "作答紀錄暫時無法載入")
              : null,
        questions:
          questionsResult.status === "fulfilled" ? questionsResult.value.slice().sort((a, b) => a.order - b.order) : [],
        answers: answersResult.status === "fulfilled" && !published ? (answersResult.value as ExamAnswer[]) : [],
        results: answersResult.status === "fulfilled" && published ? (answersResult.value as ExamResults) : null,
      });
      setMarkedQuestionIds(getMarkedQuestionIds(contest.id));
    })();
    return () => {
      cancelled = true;
    };
    // `t` is stable for a mounted dashboard; reloading on it would refetch for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contest.contestType, contest.id, contest.resultsPublished, reloadKey, shouldLoadPaperData]);

  useEffect(() => {
    // The class summary has the same shape for paper and coding exams.
    if (!participant || contest.individualDurationMinutes || !contest.resultsPublished) {
      setScoreSummary(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const summary = await getExamDashboardSummary(contest.id);
        if (!cancelled) setScoreSummary(summary);
      } catch {
        // Without the summary the overview simply leaves out the class standing.
        if (!cancelled) setScoreSummary(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contest.id, contest.individualDurationMinutes, contest.resultsPublished, participant, reloadKey]);

  const progressSummary = useMemo(
    () =>
      contest.contestType === "paper_exam"
        ? buildPaperProgressSummary(paperData.questions, paperData.results?.answers ?? paperData.answers, paperData.results)
        : buildCodingProgressSummary(contest),
    [contest, paperData],
  );

  // Both exam types reduce to the same items, so results read one way for either.
  const resultItems = useMemo<StudentResultItem[]>(() => {
    if (contest.contestType !== "paper_exam") return buildCodingResultItems(contest);
    const labels = buildPaperQuestionLabels(paperData.questions);
    const results = new Map((paperData.results?.answers ?? []).map((result) => [String(result.questionId), result]));
    const answers = new Map(paperData.answers.map((answer) => [String(answer.questionId), answer]));
    return paperData.questions.map((question, index) => {
      const id = String(question.id);
      const result = results.get(id);
      return {
        key: id,
        label: labels.get(question.id)?.label ?? String(index + 1),
        answered: !!(result?.answer ?? answers.get(id)?.answer),
        // Only the policy-adjusted score counts; an excluded question's raw grade must not show.
        score: contest.resultsPublished ? (result?.effectiveScore ?? null) : null,
        maxScore: result?.effectiveMaxScore ?? question.score,
      };
    });
  }, [contest, paperData]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  return {
    nowMs,
    phase,
    participant,
    hasAnswerRecord,
    paperData,
    scoreSummary,
    progressSummary,
    resultItems,
    markedQuestionIds,
    reload,
  };
}

export type StudentOverviewData = ReturnType<typeof useStudentOverviewData>;

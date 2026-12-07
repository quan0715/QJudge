import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import type { ContestDetail } from "@/core/entities/contest.entity";
import {
  getExamDashboardQuestionDetail,
  getExamDashboardSummary,
  type ExamDashboardQuestionDetailDto,
  type ExamDashboardSummaryDto,
} from "@/infrastructure/api/repositories/exam.repository";
import type {
  ContestResultDashboard,
  DashboardQuestionDetail,
} from "./contestResultDashboard.types";

interface UseDashboardResult {
  data: ContestResultDashboard | null;
  loading: boolean;
  error: string | null;
  loadQuestionDetail: (questionId: string) => Promise<void>;
  detailLoadingIds: Record<string, boolean>;
  detailErrors: Record<string, string>;
}

export function useContestResultDashboard(
  contest: ContestDetail | null | undefined,
  refreshKey = 0,
): UseDashboardResult {
  const [data, setData] = useState<ContestResultDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailLoadingIds, setDetailLoadingIds] = useState<
    Record<string, boolean>
  >({});
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});
  const hydratedContestIdRef = useRef<string | null>(null);
  const requestRef = useRef<{
    contestId: string;
    inFlight: Set<string>;
    details: Record<string, DashboardQuestionDetail>;
  } | null>(null);

  const queryClient = useContext(QueryClientContext);
  const contestId = contest?.id;

  useEffect(() => {
    setDetailLoadingIds({});
    setDetailErrors({});
    setError(null);
    const isSameContest = hydratedContestIdRef.current === contestId;
    if (!isSameContest) {
      setData(null);
      hydratedContestIdRef.current = null;
    }
    setLoading(Boolean(contestId) && !isSameContest);
    if (!contestId) return;

    const request = { contestId, inFlight: new Set<string>(), details: {} };
    requestRef.current = request;

    void (async () => {
      try {
        const summary = queryClient
          ? await queryClient.fetchQuery({
              queryKey: ["exam-dashboard-summary", contestId],
              queryFn: () => getExamDashboardSummary(contestId),
              staleTime: refreshKey > 0 ? 0 : 20_000,
            })
          : await getExamDashboardSummary(contestId);
        if (requestRef.current !== request) return;
        setData({ ...mapDashboardSummary(summary), details: request.details });
        hydratedContestIdRef.current = contestId;
        setLoading(false);
      } catch (err) {
        if (requestRef.current !== request) return;
        setError(
          err instanceof Error ? err.message : "Failed to load dashboard",
        );
        setLoading(false);
      }
    })();

    return () => {
      requestRef.current = null;
    };
  }, [contestId, queryClient, refreshKey]);

  const loadQuestionDetail = useCallback(
    async (questionId: string) => {
      const request = requestRef.current;
      if (!request || request.contestId !== contestId) return;
      if (Object.hasOwn(request.details, questionId) || request.inFlight.has(questionId)) return;

      request.inFlight.add(questionId);
      setDetailLoadingIds((previous) => ({ ...previous, [questionId]: true }));
      setDetailErrors((previous) => {
        const next = { ...previous };
        delete next[questionId];
        return next;
      });
      try {
        const detail = await getExamDashboardQuestionDetail(
          request.contestId,
          questionId,
        );
        if (requestRef.current !== request) return;
        const details = { ...request.details, [questionId]: mapQuestionDetail(detail) };
        request.details = details;
        setData((previous) => previous && { ...previous, details });
      } catch (err) {
        if (requestRef.current !== request) return;
        setDetailErrors((previous) => ({
          ...previous,
          [questionId]:
            err instanceof Error
              ? err.message
              : "Failed to load question detail",
        }));
      } finally {
        if (requestRef.current === request) {
          request.inFlight.delete(questionId);
          setDetailLoadingIds((previous) => {
            const next = { ...previous };
            delete next[questionId];
            return next;
          });
        }
      }
    },
    [contestId],
  );

  return {
    data,
    loading,
    error,
    loadQuestionDetail,
    detailLoadingIds,
    detailErrors,
  };
}

function mapDashboardSummary(dto: ExamDashboardSummaryDto): ContestResultDashboard {
  return {
    contest: {
      id: dto.contest.id,
      name: dto.contest.name,
      course: dto.contest.course,
      contestType: dto.contest.contest_type,
      participantCount: dto.contest.participant_count,
      completedCount: dto.contest.completed_count,
      resultsPublished: dto.contest.results_published,
    },
    summary: {
      averageScore: dto.summary.average_score,
      medianScore: dto.summary.median_score,
      maxTotalScore: dto.summary.max_total_score,
    },
    scoreDistribution: dto.score_distribution.map((bucket) => ({
      rangeLabel: bucket.range_label,
      count: bucket.count,
    })),
    questions: dto.questions.map((question) => ({
      questionId: question.question_id,
      questionLabel: question.question_label,
      order: question.order,
      title: question.title,
      kind: question.kind as ContestResultDashboard["questions"][number]["kind"],
      maxScore: question.max_score,
      answerCount: question.answer_count,
      missingCount: question.missing_count,
      averageScore: question.average_score,
      scoreRate: question.score_rate,
      zeroRate: question.zero_rate,
      fullRate: question.full_rate,
      status: question.status,
      objectiveStats: question.objective_stats
        ? { correctRate: question.objective_stats.correct_rate }
        : undefined,
      subjectiveStats: question.subjective_stats
        ? {
            gradedCount: question.subjective_stats.graded_count,
            pendingCount: question.subjective_stats.pending_count,
            gradingRate: question.subjective_stats.grading_rate,
          }
        : undefined,
    })),
    details: {},
  };
}

function mapQuestionDetail(
  dto: ExamDashboardQuestionDetailDto,
): DashboardQuestionDetail {
  const common = {
    questionId: dto.question_id,
    scoreBands: dto.score_bands,
    responses: dto.responses.map((response) => ({
      participantId: response.participant_id,
      username: response.username,
      displayName: response.display_name,
      score: response.score,
      gradedAt: response.graded_at,
      feedback: response.feedback,
      answer: response.answer,
    })),
  };
  if (
    dto.kind === "single_choice" ||
    dto.kind === "multiple_choice" ||
    dto.kind === "true_false"
  ) {
    return {
      ...common,
      kind: dto.kind,
      optionDistribution: (dto.option_distribution ?? []).map((item) => ({
        label: item.label,
        count: item.count,
        percent: item.percent,
        isCorrect: item.is_correct,
        participants: (item.participants ?? []).map((participant) => ({
          participantId: participant.participant_id,
          username: participant.username,
          displayName: participant.display_name,
        })),
      })),
      omittedCount: dto.omitted_count ?? 0,
      omittedParticipants: (dto.omitted_participants ?? []).map((item) => ({
        participantId: item.participant_id,
        username: item.username,
        displayName: item.display_name,
      })),
    };
  }

  return {
    ...common,
    kind: dto.kind as "short_answer" | "essay",
    gradingProgress: {
      graded: dto.grading_progress?.graded ?? 0,
      total: dto.grading_progress?.total ?? 0,
    },
  };
}

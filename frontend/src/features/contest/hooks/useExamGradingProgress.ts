import { useQuery } from "@tanstack/react-query";
import { getExamDashboardSummary, type ExamDashboardSummaryDto } from "@/infrastructure/api/repositories/exam.repository";

export function summarizeGrading(summary: ExamDashboardSummaryDto) {
  let graded = 0;
  let pending = 0;
  for (const question of summary.questions) {
    if (question.subjective_stats) {
      graded += question.subjective_stats.graded_count;
      pending += question.subjective_stats.pending_count;
    }
  }
  return { graded, pending };
}

export function useExamGradingProgressQuery(contestId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["exam-dashboard-summary", contestId],
    queryFn: () => getExamDashboardSummary(contestId),
    select: summarizeGrading,
    staleTime: 20_000,
    enabled,
  });
}

export function useExamGradingProgress(contestId: string, enabled: boolean) {
  const { data } = useExamGradingProgressQuery(contestId, enabled);
  return enabled ? data ?? null : null;
}

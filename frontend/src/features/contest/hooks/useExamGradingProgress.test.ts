import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { getExamDashboardSummary, type ExamDashboardSummaryDto } from "@/infrastructure/api/repositories/exam.repository";
import { summarizeGrading, useExamGradingProgressQuery } from "./useExamGradingProgress";

vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({ getExamDashboardSummary: vi.fn() }));

const question = {
  question_id: "q1", title: "Essay", kind: "essay", order: 0, max_score: 5,
  answer_count: 40, missing_count: 0, average_score: 3, score_rate: 60, zero_rate: 0,
  full_rate: 10, status: "grading" as const,
};
const summary: ExamDashboardSummaryDto = {
  contest: {
    id: "exam", name: "Final", course: "Art", contest_type: "paper_exam",
    participant_count: 40, completed_count: 40, results_published: false,
  },
  summary: { average_score: 5, median_score: 5, max_total_score: 15 },
  score_distribution: [],
  questions: [
    { ...question, subjective_stats: { graded_count: 30, pending_count: 10, grading_rate: 75 } },
    { ...question, order: 1, question_id: "q2", answer_count: 10, subjective_stats: { graded_count: 8, pending_count: 2, grading_rate: 80 } },
    { ...question, order: 2, question_id: "q3", kind: "single_choice", objective_stats: { correct_rate: 100 } },
  ],
};

it("sums only subjective grading counts across questions", () => {
  expect(summarizeGrading(summary)).toEqual({ graded: 38, pending: 12 });
  expect(summarizeGrading({ ...summary, questions: [] })).toEqual({ graded: 0, pending: 0 });
});

it("fetches progress only when enabled and keeps different exams separate", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(getExamDashboardSummary).mockResolvedValue(summary);
  const { result, rerender } = renderHook(({ id, enabled }) => useExamGradingProgressQuery(id, enabled), {
    wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children),
    initialProps: { id: "exam", enabled: false },
  });
  expect(result.current.data).toBeUndefined();
  expect(getExamDashboardSummary).not.toHaveBeenCalled();
  rerender({ id: "exam", enabled: true });
  expect(result.current.data).toBeUndefined();
  await waitFor(() => expect(result.current.data).toEqual({ graded: 38, pending: 12 }));
  rerender({ id: "exam", enabled: false });
  expect(result.current.fetchStatus).toBe("idle");
  expect(getExamDashboardSummary).toHaveBeenCalledTimes(1);
  vi.mocked(getExamDashboardSummary).mockResolvedValue({ ...summary, questions: [] });
  rerender({ id: "other-exam", enabled: true });
  expect(result.current.data).toBeUndefined();
  await waitFor(() => expect(result.current.data).toEqual({ graded: 0, pending: 0 }));
});

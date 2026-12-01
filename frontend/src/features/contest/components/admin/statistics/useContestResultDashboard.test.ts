import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import {
  getExamDashboardQuestionDetail,
  getExamDashboardSummary,
  type ExamDashboardQuestionDetailDto,
  type ExamDashboardSummaryDto,
} from "@/infrastructure/api/repositories/exam.repository";
import { useContestResultDashboard } from "./useContestResultDashboard";

vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({
  getExamDashboardSummary: vi.fn(),
  getExamDashboardQuestionDetail: vi.fn(),
}));

const codingSummary: ExamDashboardSummaryDto = {
  contest: {
    id: "coding-1",
    name: "Coding Midterm",
    course: "CS101",
    contest_type: "coding",
    participant_count: 12,
    completed_count: 10,
    results_published: false,
  },
  summary: {
    average_score: 150,
    median_score: 160,
    max_total_score: 300,
  },
  score_distribution: [
    { range_label: "0-9%", count: 1 },
    { range_label: "50-59%", count: 3 },
  ],
  questions: [],
};

const codingContest = {
  id: "coding-1",
  name: "Coding Midterm",
  contestType: "coding",
} as ContestDetail;

describe("useContestResultDashboard", () => {
  beforeEach(() => {
    vi.mocked(getExamDashboardSummary).mockReset();
    vi.mocked(getExamDashboardSummary).mockResolvedValue(codingSummary);
  });

  it("loads the dashboard summary for coding contests", async () => {
    const { result } = renderHook(() =>
      useContestResultDashboard(codingContest),
    );

    await waitFor(() => {
      expect(result.current.data?.contest.contestType).toBe("coding");
    });

    expect(getExamDashboardSummary).toHaveBeenCalledTimes(1);
    expect(getExamDashboardSummary).toHaveBeenCalledWith("coding-1");
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.data?.scoreDistribution).toEqual([
      { rangeLabel: "0-9%", count: 1 },
      { rangeLabel: "50-59%", count: 3 },
    ]);
  });

  it("ignores a late summary from the previous contest", async () => {
    const old = Promise.withResolvers<ExamDashboardSummaryDto>();
    vi.mocked(getExamDashboardSummary).mockReturnValueOnce(old.promise);
    const { result, rerender } = renderHook(({ id }) =>
      useContestResultDashboard({ ...codingContest, id }),
      { initialProps: { id: "previous" } },
    );
    rerender({ id: codingContest.id });
    await waitFor(() => expect(result.current.data?.contest.id).toBe(codingContest.id));
    await act(async () => old.resolve({
      ...codingSummary, contest: { ...codingSummary.contest, id: "previous" },
    }));
    expect(result.current.data?.contest.id).toBe(codingContest.id);
  });

  it("isolates question details and loading indicators across refreshes", async () => {
    const old = Promise.withResolvers<ExamDashboardQuestionDetailDto>();
    const current = Promise.withResolvers<ExamDashboardQuestionDetailDto>();
    vi.mocked(getExamDashboardQuestionDetail)
      .mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    const { result, rerender } = renderHook(({ refresh }) =>
      useContestResultDashboard(codingContest, refresh), { initialProps: { refresh: 0 } },
    );
    await waitFor(() => expect(result.current.data).not.toBeNull());
    act(() => { void result.current.loadQuestionDetail("q1"); });
    rerender({ refresh: 1 });
    act(() => { void result.current.loadQuestionDetail("q1"); });
    const detail = { question_id: "q1", kind: "essay", score_bands: [], responses: [] };
    await act(async () => old.resolve(detail));
    expect(result.current.data?.details.q1).toBeUndefined();
    expect(result.current.detailLoadingIds.q1).toBe(true);
    await act(async () => current.resolve(detail));
    expect(result.current.data?.details.q1?.questionId).toBe("q1");
    expect(result.current.detailLoadingIds.q1).toBeUndefined();
  });

  it("retains canonical paper question labels from the dashboard summary", async () => {
    vi.mocked(getExamDashboardSummary).mockResolvedValue({
      ...codingSummary,
      contest: { ...codingSummary.contest, contest_type: "paper_exam" },
      questions: [{
        question_id: "group-child", question_label: "2(b)", order: 4,
        title: "Explain", kind: "essay", max_score: 10, answer_count: 1,
        missing_count: 0, average_score: 5, score_rate: 50, zero_rate: 0,
        full_rate: 0, status: "stable",
      }],
    });
    const { result } = renderHook(() =>
      useContestResultDashboard({ ...codingContest, contestType: "paper_exam" }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data?.questions[0]).toMatchObject({
      questionId: "group-child", questionLabel: "2(b)", order: 4,
    });
  });
});

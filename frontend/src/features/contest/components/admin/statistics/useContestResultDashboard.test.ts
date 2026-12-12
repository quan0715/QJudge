import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getExamDashboardSummary,
  type ExamDashboardSummaryDto,
} from "@/infrastructure/api/repositories/exam.repository";
import { useContestResultDashboard } from "./useContestResultDashboard";

vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({
  getExamDashboardSummary: vi.fn(),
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

describe("useContestResultDashboard", () => {
  beforeEach(() => {
    vi.mocked(getExamDashboardSummary).mockReset();
    vi.mocked(getExamDashboardSummary).mockResolvedValue(codingSummary);
  });

  it("loads the dashboard summary for coding contests", async () => {
    const { result } = renderHook(() =>
      useContestResultDashboard("coding-1"),
    );

    await waitFor(() => expect(result.current.summary).toEqual({
      averageScore: 150, medianScore: 160, maxTotalScore: 300,
    }));
    expect(getExamDashboardSummary).toHaveBeenCalledTimes(1);
    expect(getExamDashboardSummary).toHaveBeenCalledWith("coding-1");
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("keeps the last summary when refreshing the same contest fails", async () => {
    const { result, rerender } = renderHook(
      ({ refresh }) => useContestResultDashboard("coding-1", refresh),
      { initialProps: { refresh: 0 } },
    );
    await waitFor(() => expect(result.current.summary?.averageScore).toBe(150));
    vi.mocked(getExamDashboardSummary).mockRejectedValueOnce(new Error("Network error"));
    rerender({ refresh: 1 });
    await waitFor(() => expect(result.current.error).toBe("Network error"));
    expect(result.current.summary?.averageScore).toBe(150);
    expect(result.current.loading).toBe(false);
  });

  it("ignores a late summary from the previous contest", async () => {
    const old = Promise.withResolvers<ExamDashboardSummaryDto>();
    vi.mocked(getExamDashboardSummary).mockReturnValueOnce(old.promise).mockResolvedValueOnce(codingSummary);
    const { result, rerender } = renderHook(({ id }) => useContestResultDashboard(id), {
      initialProps: { id: "old" },
    });
    rerender({ id: "coding-1" });
    await waitFor(() => expect(result.current.summary?.averageScore).toBe(150));
    await act(async () => old.resolve({ ...codingSummary, summary: { ...codingSummary.summary, average_score: 0 } }));
    expect(result.current.summary?.averageScore).toBe(150);
  });
});

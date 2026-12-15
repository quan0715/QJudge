import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { getExamQuestions } from "@/infrastructure/api/repositories/examQuestions.repository";
import { getExamResults, getMyExamAnswers } from "@/infrastructure/api/repositories/examAnswers.repository";
import { getExamDashboardSummary } from "@/infrastructure/api/repositories/exam.repository";
import { useStudentOverviewData } from "./useStudentOverviewData";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key }),
}));
vi.mock("@/infrastructure/api/repositories/examQuestions.repository", () => ({ getExamQuestions: vi.fn() }));
vi.mock("@/infrastructure/api/repositories/examAnswers.repository", () => ({
  getExamResults: vi.fn(),
  getMyExamAnswers: vi.fn(),
}));
vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({ getExamDashboardSummary: vi.fn() }));

const question = (id: string, order: number) => ({
  id,
  contestId: "contest-1",
  questionType: "short_answer",
  prompt: "Explain",
  options: [],
  explanation: "",
  score: 10,
  order,
  createdAt: "2000-05-05T10:00:00.000Z",
  updatedAt: "2000-05-05T10:00:00.000Z",
});

const contest = (overrides: Partial<ContestDetail> = {}) =>
  ({
    id: "contest-1",
    startTime: "2000-05-05T10:00:00.000Z",
    endTime: "2099-05-05T12:00:00.000Z",
    status: "published",
    hasJoined: true,
    canParticipate: true,
    contestType: "paper_exam",
    resultsPublished: false,
    examStatus: "in_progress",
    problems: [],
    permissions: {},
    ...overrides,
  }) as unknown as ContestDetail;

describe("useStudentOverviewData", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, "visibilityState");
  });

  it("counts autosaved paper answers before results are published", async () => {
    vi.mocked(getExamQuestions).mockResolvedValueOnce([question("q2", 2), question("q1", 1)] as never);
    vi.mocked(getMyExamAnswers).mockResolvedValueOnce([{ id: "a1", questionId: "q1", answer: { text: "x" } }] as never);
    const { result } = renderHook(() => useStudentOverviewData(contest()));
    await waitFor(() => expect(result.current.paperData.loading).toBe(false));
    expect(result.current.resultItems.map((item) => [item.key, item.answered])).toEqual([
      ["q1", true],
      ["q2", false],
    ]);
    expect(getExamResults).not.toHaveBeenCalled();
  });

  it("reports a failed answer load instead of reading every question as unanswered", async () => {
    vi.mocked(getExamQuestions).mockResolvedValueOnce([question("q1", 1)] as never);
    vi.mocked(getMyExamAnswers).mockRejectedValueOnce(new Error("Contest has ended."));
    const { result } = renderHook(() => useStudentOverviewData(contest({ examStatus: "submitted" })));
    await waitFor(() => expect(result.current.paperData.error).toBe("作答紀錄暫時無法載入"));
  });

  it("loads the class summary once results are published", async () => {
    vi.mocked(getExamQuestions).mockResolvedValueOnce([] as never);
    vi.mocked(getExamResults).mockResolvedValueOnce({ answers: [] } as never);
    vi.mocked(getExamDashboardSummary).mockResolvedValueOnce({ summary: { average_score: 40 } } as never);
    const { result } = renderHook(() =>
      useStudentOverviewData(contest({ examStatus: "submitted", resultsPublished: true })),
    );
    await waitFor(() => expect(result.current.scoreSummary?.summary.average_score).toBe(40));
  });

  it("refreshes a submitted exam every half minute while open", async () => {
    vi.useFakeTimers();
    vi.mocked(getExamQuestions).mockResolvedValue([] as never);
    vi.mocked(getMyExamAnswers).mockResolvedValue([] as never);
    const refresh = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useStudentOverviewData(contest({ examStatus: "submitted", contestType: "coding" }), refresh));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("continues ticking after early hand-in until re-entry closes", () => {
    vi.useFakeTimers();
    const end = Date.now() + 1000;
    const exam = contest({ contestType: "coding", examStatus: "submitted", allowMultipleJoins: true,
      individualDurationMinutes: 45, deadlineAt: new Date(end).toISOString() });
    const { result } = renderHook(() => useStudentOverviewData(exam));
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.nowMs).toBe(end);
  });

  it("refreshes as soon as the page becomes visible again", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useStudentOverviewData(contest({ examStatus: "submitted", contestType: "coding" }), refresh));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

it("scores a handed-in individual exam without retrieving class statistics", () => {
  vi.clearAllMocks();
  const exam = contest({
    contestType: "coding", examStatus: "submitted", individualDurationMinutes: 45,
    problems: [{ id: "1", userStatus: "AC", maxScore: 75 }] as ContestDetail["problems"],
  });
  const { result } = renderHook(() => useStudentOverviewData(exam));
  expect(result.current.progressSummary.totalScore).toBe(75);
  expect(result.current.resultItems[0].score).toBe(75);
  expect(getExamDashboardSummary).not.toHaveBeenCalled();
});

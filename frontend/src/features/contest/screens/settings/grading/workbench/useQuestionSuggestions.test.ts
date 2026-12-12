import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GradingAnswerRow } from "../gradingTypes";

const mocks = vi.hoisted(() => ({
  ai: {
    resultsByAnswerId: {} as Record<string, { score: number | null; reason: string; synced: boolean }>,
    sessionId: "sess" as string | undefined,
    trackedQuestionId: "q1" as string | undefined,
    error: undefined as string | undefined,
    start: vi.fn(),
    restore: vi.fn(),
    refreshSuggestions: vi.fn(),
    markAnswersSynced: vi.fn(),
  },
  gradeExamAnswer: vi.fn(),
  refreshSessions: vi.fn(),
  select: vi.fn(),
  runActive: false,
  listStatus: "ready",
  sessions: [] as { id: string; metadata: Record<string, unknown> }[],
}));

vi.mock("../useAiQuestionGrading", () => ({
  AI_GRADING_TASK_TYPE: "grading.question",
  useAiQuestionGrading: () => mocks.ai,
}));
vi.mock("@copilot", () => ({
  useCopilotSessions: () => ({
    sessions: mocks.sessions,
    listStatus: mocks.listStatus,
    activeSession: { id: null, status: "idle" },
    refresh: mocks.refreshSessions,
    select: mocks.select,
  }),
  useCopilotRun: () => ({ state: { status: "ready" } }),
}));
vi.mock("../../copilotGradingSelectors", () => ({
  selectEffectiveGradingRun: () => (mocks.runActive ? { id: "r", status: "running" } : null),
}));
vi.mock("@/infrastructure/api/repositories/examAnswers.repository", () => ({
  gradeExamAnswer: mocks.gradeExamAnswer,
}));

import { useQuestionSuggestions } from "./useQuestionSuggestions";

const row = (id: string): GradingAnswerRow =>
  ({ id, questionId: "q1", questionIndex: 3, questionLabel: "3", score: null, feedback: "" }) as GradingAnswerRow;
const ROWS = [row("1"), row("2")];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.ai.sessionId = "sess";
  mocks.ai.trackedQuestionId = "q1";
  mocks.ai.resultsByAnswerId = { "1": { score: 4, reason: "ok", synced: false } };
  mocks.ai.markAnswersSynced.mockResolvedValue(true);
  mocks.ai.refreshSuggestions.mockResolvedValue(undefined);
  mocks.gradeExamAnswer.mockResolvedValue({});
  mocks.runActive = false;
  mocks.sessions = [];
  mocks.listStatus = "ready";
});

describe("useQuestionSuggestions", () => {
  it("restores the matching task once when the session list is ready", () => {
    mocks.ai.sessionId = undefined;
    mocks.listStatus = "loading";
    const manifest = {
      schema_version: 1,
      task_type: "grading.question",
      context: { contest_id: "c1", question_id: "q1" },
      created_at: "2026-07-19T00:00:00Z",
    };
    mocks.sessions = [{ id: "match", metadata: { task_manifest: manifest } }];
    const { rerender } = renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));
    expect(mocks.ai.restore).not.toHaveBeenCalled();
    mocks.listStatus = "ready";
    rerender();
    mocks.sessions = [...mocks.sessions];
    rerender();
    expect(mocks.ai.restore).toHaveBeenCalledExactlyOnceWith("match", "c1", "q1", ROWS);
  });

  it("leaves unmatched questions unbound without starting a task", () => {
    const { rerender } = renderHook(() => useQuestionSuggestions("c1", "q2", ROWS));
    rerender();
    expect(mocks.ai.restore).not.toHaveBeenCalled();
    expect(mocks.ai.start).not.toHaveBeenCalled();
  });

  it("exposes suggestions of the bound question", () => {
    const { result } = renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));
    expect(result.current.suggestions).toEqual(mocks.ai.resultsByAnswerId);
  });

  it("adopt writes grades then marks synced", async () => {
    const { result } = renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));

    await act(() => result.current.adopt([{ row: ROWS[0], score: 4, feedback: "ok" }]));

    expect(mocks.gradeExamAnswer).toHaveBeenCalledWith("c1", "1", { score: 4, feedback: "ok" });
    expect(mocks.ai.markAnswersSynced).toHaveBeenCalledWith(["1"]);
  });

  it("adopt keeps successful ids synced when one write fails", async () => {
    mocks.gradeExamAnswer.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));

    let error: unknown;
    await act(async () => {
      try {
        await result.current.adopt([
          { row: ROWS[0], score: 4, feedback: "ok" },
          { row: ROWS[1], score: 2, feedback: "x" },
        ]);
      } catch (err) {
        error = err;
      }
    });

    expect(error).toEqual(new Error("boom"));
    expect(mocks.ai.markAnswersSynced).toHaveBeenCalledWith(["1"]);
  });

  it("skip only marks synced", async () => {
    const { result } = renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));

    await act(() => result.current.skip(["1"]));

    expect(mocks.gradeExamAnswer).not.toHaveBeenCalled();
    expect(mocks.ai.markAnswersSynced).toHaveBeenCalledWith(["1"]);
  });

  it("start asks the question grader for suggestions on the given rows", async () => {
    mocks.ai.start.mockResolvedValue("sess-2");
    const { result } = renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));

    await act(() => result.current.start([ROWS[1]], "model-x"));

    expect(mocks.ai.start).toHaveBeenCalledWith("c1", "q1", [ROWS[1]], { modelId: "model-x", title: "AI 建議 · 3." });
  });

  it("start selects the new session so the copilot streams its run", async () => {
    mocks.ai.start.mockResolvedValue("sess-2");
    const { result } = renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));

    await act(() => result.current.start(ROWS));

    expect(mocks.select).toHaveBeenCalledWith("sess-2");
  });

  it("group unit is inert", async () => {
    const { result } = renderHook(() => useQuestionSuggestions("c1", null, ROWS));

    await act(() => result.current.start(ROWS));

    expect(result.current.suggestions).toEqual({});
    expect(mocks.ai.start).not.toHaveBeenCalled();
  });

  it("start reports a failure instead of closing silently", async () => {
    mocks.ai.start.mockResolvedValue(null);
    const { result } = renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));
    let error: unknown;
    await act(async () => {
      try {
        await result.current.start(ROWS);
      } catch (err) {
        error = err;
      }
    });
    expect(error).toBeInstanceOf(Error);
  });

  it("refreshes the session list while a suggestion run is active", async () => {
    vi.useFakeTimers();
    try {
      mocks.runActive = true;
      renderHook(() => useQuestionSuggestions("c1", "q1", ROWS));
      mocks.refreshSessions.mockClear();
      await act(async () => {
        vi.advanceTimersByTime(5_000);
      });
      expect(mocks.refreshSessions).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

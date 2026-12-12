import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GradingAnswerRow } from "./gradingTypes";
import { useAiQuestionGrading } from "./useAiQuestionGrading";

const api = vi.hoisted(() => ({
  listArtifacts: vi.fn(),
  fetchArtifactContent: vi.fn(),
  uploadUserArtifact: vi.fn(),
  bindExistingTaskSession: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories/artifact.repository", () => api);
vi.mock("@/features/ai-tasks/lib/aiTaskRuntime", () => api);
vi.mock("@/infrastructure/api/repositories/chatbot.repository", () => ({ default: {} }));

const rows = [{ id: "a" }, { id: "b" }] as GradingAnswerRow[];

describe("single question suggestion artifacts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.bindExistingTaskSession.mockResolvedValue({ ok: true });
    api.listArtifacts.mockResolvedValue([
      { artifact_id: "grade", filename: "grade.csv", content_type: "text/plain" },
      { artifact_id: "notes", filename: "rubric.md", content_type: "text/markdown" },
      { artifact_id: "other", filename: "paper.pdf", content_type: "application/pdf" },
      { artifact_id: "extra", filename: "extra", content_type: "text/csv" },
    ]);
    api.fetchArtifactContent.mockImplementation(async (id) => ({
      content: id === "grade"
        ? "exam_answer_id,score,reason,synced\na,0,ok,false\nother,8,test,false"
        : "answer_id,suggested_score,feedback,synced\nb,4,good,yes",
    }));
  });

  it("restores only relevant answers and rereads updated grading CSVs", async () => {
    const { result } = renderHook(useAiQuestionGrading);
    await act(() => result.current.restore("s", "exam", "q", rows));
    expect(result.current.resultsByAnswerId).toEqual({
      a: { score: 0, reason: "ok", synced: false },
      b: { score: 4, reason: "good", synced: true },
    });
    expect(api.fetchArtifactContent.mock.calls.flat()).toEqual(["grade", "extra"]);
    api.fetchArtifactContent.mockResolvedValueOnce({ content: "id,score\na,9" });
    await act(() => result.current.refreshSuggestions("s", "q", rows));
    expect(result.current.resultsByAnswerId.a.score).toBe(9);
    await act(() => result.current.markAnswersSynced(["a"]));
    expect(api.uploadUserArtifact).toHaveBeenCalledWith("s", expect.any(File), { step: "grade" });
    expect(result.current.resultsByAnswerId.a.synced).toBe(true);
  });

  it("does not load suggestions for a different task context", async () => {
    api.bindExistingTaskSession.mockResolvedValue({ ok: false, reason: "context_mismatch" });
    const { result } = renderHook(useAiQuestionGrading);
    await act(() => result.current.restore("s", "exam", "q", rows));
    expect(api.listArtifacts).not.toHaveBeenCalled();
    expect(result.current.sessionId).toBeUndefined();
  });
});

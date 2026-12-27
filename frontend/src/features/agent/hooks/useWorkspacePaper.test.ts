import { createElement, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createExamServer, examQuestion, type ExamServerOptions } from "../__stories__/examServer.fixtures";
import { QuestionCarryoverContext, type QuestionCarryover } from "../contexts/agentSession";
import { useWorkspacePaper } from "./useWorkspacePaper";

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPaper(options: ExamServerOptions = {}, examId: string | null = "c1") {
  const server = createExamServer(options);
  const fetchSpy = vi.fn(server.fetch);
  vi.stubGlobal("fetch", fetchSpy);
  const carryover: { current: QuestionCarryover } = { current: { settled: Promise.resolve(), changes: new Map(), place: null } };
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QuestionCarryoverContext.Provider, { value: carryover }, children);
  const view = renderHook(({ id }) => useWorkspacePaper(id), { wrapper, initialProps: { id: examId } });
  return { ...view, server, fetchSpy, carryover };
}

describe("useWorkspacePaper", () => {
  it("loads the exam and its questions", async () => {
    const { result } = renderPaper({
      contest: { has_exam_attempts: true },
      questions: [examQuestion("q1"), examQuestion("q2")],
    });
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.contest?.name).toBe("期中考");
    expect(result.current.questions.map(({ id }) => id)).toEqual(["q1", "q2"]);
    expect(result.current.answered).toBe(true);
  });

  it("asks for nothing while no exam is open", () => {
    const { fetchSpy } = renderPaper({}, null);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each<[string, ExamServerOptions, string]>([
    ["does not exist", {}, "missing"],
    ["is not a paper exam", { contest: { contest_type: "coding" } }, "c1"],
    ["may not be edited", { contest: { permissions: { can_edit_contest: false } } }, "c1"],
  ])("is unavailable when the exam %s", async (_case, options, examId) => {
    const { result } = renderPaper(options, examId);
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
    expect(result.current.questions).toEqual([]);
  });

  it("can be loaded again after a failure", async () => {
    const { result, server } = renderPaper();
    server.control.offline = true;
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
    server.control.offline = false;
    await act(() => result.current.reload());
    expect(result.current.status).toBe("ready");
  });

  it("changes the revision only when the forms have to be replaced", async () => {
    const { result, server } = renderPaper();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const { revision } = result.current;
    server.state.questions = [examQuestion("q1", { score: 6 })];

    const { questions } = await act(() => result.current.reload());
    expect(questions[0].score).toBe(6);
    expect(result.current.questions[0].score).toBe(6);
    expect(result.current.revision).toBe(revision);

    await act(() => result.current.reload({ replaceForms: true }));
    expect(result.current.revision).toBe(revision + 1);
  });

  it("keeps what it shows when reloading fails", async () => {
    const { result, server } = renderPaper();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    server.control.offline = true;
    await act(async () => expect(result.current.reload()).rejects.toThrow());
    expect(result.current.status).toBe("ready");
    expect(result.current.questions).toHaveLength(1);
  });

  it("does not go back to an older answer that arrives late", async () => {
    const { result, server, fetchSpy } = renderPaper();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    fetchSpy.mockImplementation(async (...request: Parameters<typeof server.fetch>) => {
      const response = await server.fetch(...request);
      await held;
      return response;
    });
    const older = result.current.reload({ replaceForms: true });
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve));
    fetchSpy.mockImplementation(server.fetch);
    server.state.questions = [examQuestion("q1", { score: 6 })];
    const { revision } = result.current;

    await act(() => result.current.reload());
    await act(async () => {
      release();
      await older;
    });
    expect(result.current.questions[0].score).toBe(6);
    expect(result.current.revision).toBe(revision + 1);
  });

  it("does not show the last exam in place of the one just opened", async () => {
    const { result, rerender } = renderPaper();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender({ id: "missing" });
    expect(result.current.status).toBe("loading");
    expect(result.current.questions).toEqual([]);
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
  });

  it("loads only after edits left behind have been saved", async () => {
    let settle = () => {};
    const { result, rerender, carryover, fetchSpy } = renderPaper({}, null);
    carryover.current.settled = new Promise<void>((resolve) => (settle = resolve));
    rerender({ id: "c1" });
    await act(async () => {});
    expect(fetchSpy).not.toHaveBeenCalled();
    settle();
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("tells whether students have answered together with the questions, whichever exam is open by then", async () => {
    const { result, rerender } = renderPaper({ contest: { has_exam_attempts: true } });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const { reload } = result.current;
    rerender({ id: null });
    const read = await act(() => reload());
    expect(read.answered).toBe(true);
    expect(read.questions).toHaveLength(1);
  });
});

describe("after somebody else wrote to the exam", () => {
  const holdAnswers = (server: ReturnType<typeof createExamServer>, fetchSpy: ReturnType<typeof renderPaper>["fetchSpy"]) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    fetchSpy.mockImplementation(async (...request: Parameters<typeof server.fetch>) => {
      const response = await server.fetch(...request);
      await held;
      return response;
    });
    return () => release();
  };

  it("lets nothing be edited until the exam has been read, except the form in use", async () => {
    const { result, server, fetchSpy } = renderPaper({ questions: [examQuestion("q1"), examQuestion("q2")] });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.isOutdated("q1")).toBe(false);
    const release = holdAnswers(server, fetchSpy);
    let refreshed: Promise<void>;
    act(() => {
      refreshed = result.current.refresh({ keepForm: "q2" });
    });
    expect(result.current.isOutdated("q1")).toBe(true);
    expect(result.current.isOutdated("q2")).toBe(false);
    const { revision } = result.current;
    await act(async () => {
      release();
      await refreshed;
    });
    expect(result.current.isOutdated("q1")).toBe(false);
    expect(result.current.revision).toBe(revision);
    await act(() => result.current.refresh({ keepForm: null }));
    expect(result.current.revision).toBe(revision + 1);
  });

  it("does not take an answer for new that was asked for before", async () => {
    const { result, server, fetchSpy } = renderPaper();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const release = holdAnswers(server, fetchSpy);
    const older = result.current.reload();
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    fetchSpy.mockImplementation(() => new Promise(() => {}));
    act(() => void result.current.refresh({ keepForm: null }));
    await act(async () => {
      release();
      await older;
    });
    expect(result.current.isOutdated("q1")).toBe(true);
  });

  it("is not loaded when it cannot be read, until a later read works", async () => {
    const { result, server } = renderPaper();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    server.control.offline = true;
    await act(async () => expect(result.current.refresh({ keepForm: null })).rejects.toThrow());
    expect(result.current.status).toBe("unavailable");
    expect(result.current.questions).toEqual([]);
    await act(async () => expect(result.current.reload()).rejects.toThrow());
    expect(result.current.status).toBe("unavailable");
    server.control.offline = false;
    await act(() => result.current.reload());
    expect(result.current.status).toBe("ready");
    expect(result.current.isOutdated("q1")).toBe(false);
  });

  it("stays unavailable when an older answer arrives after a read that failed", async () => {
    const { result, server, fetchSpy } = renderPaper();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const release = holdAnswers(server, fetchSpy);
    const older = result.current.reload();
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    fetchSpy.mockRejectedValue(new TypeError("Failed to fetch"));
    await act(async () => expect(result.current.refresh({ keepForm: null })).rejects.toThrow());
    expect(result.current.status).toBe("unavailable");
    await act(async () => {
      release();
      await older;
    });
    expect(result.current.status).toBe("unavailable");
    fetchSpy.mockImplementation(server.fetch);
    await act(() => result.current.reload());
    expect(result.current.status).toBe("ready");
    expect(result.current.isOutdated("q1")).toBe(false);
  });

  it("does not come back as it was when it was closed meanwhile", async () => {
    const { result, rerender, server } = renderPaper();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender({ id: null });
    await act(() => result.current.refresh({ keepForm: null }));
    server.control.offline = true;
    rerender({ id: "c1" });
    expect(result.current.questions).toEqual([]);
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
  });
});

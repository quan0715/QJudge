import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { ExamPaper } from "@/core/entities/contest.entity";
import { getExamPaper } from "@/infrastructure/api/repositories/examPaper.repository";
import { getMyExamAnswers } from "@/infrastructure/api/repositories/examAnswers.repository";
import { ToastProvider } from "@/shared/contexts/ToastContext";

import { usePaperExamQuestions } from "./usePaperExamQuestions";

vi.mock("@/infrastructure/api/repositories/examPaper.repository", () => ({
  getExamPaper: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories/examAnswers.repository", () => ({
  getMyExamAnswers: vi.fn(),
}));

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(ToastProvider, null, children);

describe("usePaperExamQuestions", () => {
  it("keeps edits and cleared answers when a slow response arrives", async () => {
    let release!: (answers: Awaited<ReturnType<typeof getMyExamAnswers>>) => void;
    vi.mocked(getExamPaper).mockResolvedValue({ questions: [], groups: [], sections: [], blocks: [] });
    vi.mocked(getMyExamAnswers).mockReturnValue(new Promise(resolve => { release = resolve; }));
    const { result } = renderHook(() => usePaperExamQuestions("exam"), { wrapper });
    await waitFor(() => expect(result.current.loadingQuestions).toBe(false));
    expect(result.current.loadingAnswers).toBe(true);
    act(() => result.current.setAnswers({q1: "new", q2: ""}));
    await act(async () => release(["q1","q2","q3"].map(id => ({
      questionId: id, id, answer: {text: "old"}, createdAt: "", updatedAt: ""
    }))));
    expect(result.current.answers).toEqual({q1:"new",q2:"",q3:"old"});
    expect(result.current.loadingAnswers).toBe(false);
  });

  it("loads the composite paper while keeping navigation items flat", async () => {
    const paper: ExamPaper = {
      blocks: [],
      groups: [
        {
          id: "group-1",
          contestId: "contest-1",
          title: "題組",
          sharedStemMarkdown: "共同題幹",
          order: 1,
          totalScore: 10,
          createdAt: "",
          updatedAt: "",
        },
      ],
      questions: [
        {
          id: "q1",
          contestId: "contest-1",
          questionType: "essay",
          prompt: "第一題",
          options: [],
          explanation: "",
          score: 10,
          order: 1,
          groupId: "group-1",
          orderInGroup: 1,
          answerFormat: "markdown_math",
          createdAt: "",
          updatedAt: "",
        },
      ],
      sections: [],
    };

    vi.mocked(getExamPaper).mockResolvedValue(paper);
    vi.mocked(getMyExamAnswers).mockResolvedValue([]);

    const { result } = renderHook(() => usePaperExamQuestions("contest-1"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.loadingQuestions).toBe(false));

    expect(getExamPaper).toHaveBeenCalledWith("contest-1", expect.any(AbortSignal));
    expect(result.current.groups).toEqual(paper.groups);
    expect(result.current.items).toEqual([
      {
        kind: "question",
        data: paper.questions[0],
      },
    ]);

    await act(async () => result.current.setAnswers({ q1: "unsaved draft" }));
    vi.mocked(getExamPaper).mockResolvedValue({
      ...paper, questions: [...paper.questions, { ...paper.questions[0], id: "q2" }],
    });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(result.current.items.map((item) => item.data.id)).toEqual(["q1", "q2"]));
    expect(result.current.answers).toEqual({ q1: "unsaved draft" });
  });

  it("ignores stale paper responses when contestId changes", async () => {
    let resolveFirst!: (paper: ExamPaper) => void;
    let resolveSecond!: (paper: ExamPaper) => void;
    const firstPaper = new Promise<ExamPaper>((resolve) => {
      resolveFirst = resolve;
    });
    const secondPaper = new Promise<ExamPaper>((resolve) => {
      resolveSecond = resolve;
    });
    const createPaper = (contestId: string, questionId: string): ExamPaper => ({
      blocks: [],
      groups: [],
      questions: [
        {
          id: questionId,
          contestId,
          questionType: "essay",
          prompt: questionId,
          options: [],
          explanation: "",
          score: 10,
          order: 1,
          groupId: null,
          orderInGroup: null,
          answerFormat: "plain_text",
          createdAt: "",
          updatedAt: "",
        },
      ],
      sections: [
        {
          kind: "flat",
          item: {
            id: questionId,
            contestId,
            questionType: "essay",
            prompt: questionId,
            options: [],
            explanation: "",
            score: 10,
            order: 1,
            groupId: null,
            orderInGroup: null,
            answerFormat: "plain_text",
            createdAt: "",
            updatedAt: "",
          },
        },
      ],
    });

    vi.mocked(getExamPaper)
      .mockReturnValueOnce(firstPaper)
      .mockReturnValueOnce(secondPaper);
    vi.mocked(getMyExamAnswers).mockResolvedValue([]);

    const { result, rerender } = renderHook(
      ({ contestId }) => usePaperExamQuestions(contestId),
      {
        initialProps: { contestId: "contest-1" },
        wrapper,
      },
    );

    const signal = vi.mocked(getExamPaper).mock.calls.at(-1)?.[1];
    act(() => result.current.setAnswers({ q1: "first exam" }));
    rerender({ contestId: "contest-2" });
    expect(signal?.aborted).toBe(true);
    expect(result.current.answers).toEqual({});
    expect(result.current.loadingQuestions).toBe(true);

    await act(async () => {
      resolveSecond(createPaper("contest-2", "q2"));
      await secondPaper;
    });

    await waitFor(() => expect(result.current.items[0]?.data.id).toBe("q2"));

    await act(async () => {
      resolveFirst(createPaper("contest-1", "q1"));
      await firstPaper;
    });

    expect(result.current.items[0]?.data.id).toBe("q2");
  });

  it("unwraps saved open document answers for the runtime editor", async () => {
    const document = {
      version: 1 as const,
      nodes: [
        {
          type: "paragraph" as const,
          children: [{ type: "text" as const, text: "已儲存推導" }],
        },
      ],
    };

    vi.mocked(getExamPaper).mockResolvedValue({
      blocks: [],
      groups: [],
      questions: [],
      sections: [],
    });
    vi.mocked(getMyExamAnswers).mockResolvedValue([
      {
        id: "answer-1",
        questionId: "q1",
        // The server also stores a text projection; the editor still gets the document.
        answer: { document, text: "已儲存推導" },
        createdAt: "",
        updatedAt: "",
      },
    ]);

    const { result } = renderHook(() => usePaperExamQuestions("contest-1"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.answers.q1).toEqual(document));
  });
});

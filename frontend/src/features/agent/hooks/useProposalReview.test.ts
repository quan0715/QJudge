import { createElement, type ReactNode } from "react";
import { act, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CopilotApprovalDecision } from "@copilot";
import type { ChatRun } from "@/core/types/chatbot.types";
import i18n from "@/i18n";
import { ToastProvider } from "@/shared/contexts";
import {
  agentRun,
  createFakeAgent,
  storedMessage,
  type FakeAgentOptions,
} from "../__stories__/agentConversation.fixtures";
import { createExamServer, examQuestion, type ExamServerOptions } from "../__stories__/examServer.fixtures";
import { AgentCopilotBoundary } from "../contexts/AgentCopilotProvider";
import { useProposalReview, type ReviewHost } from "./useProposalReview";
import { useWorkspacePaper } from "./useWorkspacePaper";

vi.mock("react-i18next", async (importOriginal) => importOriginal());

beforeAll(async () => {
  await i18n.changeLanguage("zh-TW");
});

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

type Args = Record<string, unknown>;
type Submit = (runId: string, decisions: CopilotApprovalDecision[], pauseSequence: number) => Promise<ChatRun>;

const update = (question: string, fields: Args) => ({
  name: "qjudge_exam",
  args: { action: "update", contest_id: "c1", question_id: question, ...fields },
});
const THREE = [update("q1", { score: 6 }), update("q2", { score: 7 }), update("q3", { score: 8 })];

const waitingRun = (requests: { name: string; args: Args }[], pauseSequence: number | undefined = 7) =>
  agentRun("awaiting_approval", {
    approvalPayload: { action_requests: requests },
    pauseSequence,
    lastEventSeq: pauseSequence ?? 3,
  });

const refusal = (status: number, code?: string) => Object.assign(new Error("Refused"), { status, code });

interface Options {
  requests?: { name: string; args: Args }[];
  run?: ChatRun;
  submit?: Submit;
  exam?: ExamServerOptions;
  agent?: FakeAgentOptions;
  host?: ReviewHost;
  examId?: string | null;
}

async function renderReview({ requests = THREE, run = waitingRun(requests), submit, exam, agent, host, examId = "c1" }: Options = {}) {
  const server = createExamServer({ questions: ["q1", "q2", "q3"].map((id) => examQuestion(id)), ...exam });
  vi.stubGlobal("fetch", server.fetch);
  const submitDecisions = vi.fn<Submit>(submit ?? (async () => agentRun("running", { kind: "resume", lastEventSeq: 7 })));
  const fake = createFakeAgent({
    messages: [storedMessage(1, "user", "改配分"), storedMessage(2, "assistant", "建議如下。")],
    activeRun: run,
    ...agent,
    agent: { submitDecisions, ...agent?.agent },
  });
  const open = vi.spyOn(fake.repository, "open");
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      ToastProvider,
      null,
      createElement(
        AgentCopilotBoundary,
        { repository: fake.repository, transport: fake.transport, ownerKey: "7", children },
      ),
    );
  const view = renderHook(({ id }: { id: string | null }) => useProposalReview(useWorkspacePaper(id), host), {
    wrapper,
    initialProps: { id: examId },
  });
  const review = () => view.result.current;
  const ready = () => waitFor(() => expect(review().proposals).toHaveLength(requests.length));
  /** Outside of `act`, or the renders that a submission waits for would be held back. */
  const press = async (...actions: (() => Promise<unknown>)[]) => {
    await act(async () => {
      for (const action of actions) void action();
    });
  };
  return { ...view, review, ready, press, server, submitDecisions, fake, open };
}

describe("deciding", () => {
  it("sends everything once, in the order of the actions, after the last decision", async () => {
    const { review, ready, press, submitDecisions } = await renderReview();
    await ready();
    await press(() => review().decide("2", "apply"));
    await press(() => review().decide("0", "decline"));
    expect(submitDecisions).not.toHaveBeenCalled();
    await press(() => review().decide("1", "apply"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions).toHaveBeenCalledWith("run-1", [{ type: "reject" }, { type: "approve" }, { type: "approve" }], 7);
  });

  it("sends what the form shows at the end", async () => {
    const { review, ready, press, submitDecisions } = await renderReview({
      requests: [update("q1", { score: 6, prompt: "New prompt" })],
    });
    await ready();
    act(() => review().setForm("0", (form) => ({ ...form, score: "9" })));
    act(() => review().toggleBlock("0", "prompt"));
    await press(() => review().decide("0", "apply"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions.mock.calls[0][1]).toEqual([
      { type: "edit", args: { action: "update", contest_id: "c1", question_id: "q1", score: 9 } },
    ]);
  });

  it("applies only what is still undecided", async () => {
    const { review, ready, press, submitDecisions } = await renderReview();
    await ready();
    await press(() => review().decide("1", "decline"));
    await press(() => review().applyAll());
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions.mock.calls[0][1].map(({ type }) => type)).toEqual(["approve", "reject", "approve"]);
  });

  it("does not apply a change with an error, alone or with the others", async () => {
    const { review, ready, press, submitDecisions } = await renderReview();
    await ready();
    act(() => review().setForm("1", (form) => ({ ...form, score: "0" })));
    expect(review().errors["1"]).toBe("invalidScore");
    await press(() => review().decide("1", "apply"));
    await press(() => review().applyAll());
    expect(review().drafts["1"].verdict).toBeNull();
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("asks again about a change that is edited after its decision", async () => {
    const { review, ready, press } = await renderReview();
    await ready();
    await press(() => review().decide("0", "apply"));
    expect(review().drafts["0"].verdict).toBe("apply");
    act(() => review().setForm("0", (form) => ({ ...form, score: "4" })));
    expect(review().drafts["0"].verdict).toBeNull();
  });

  it("sends once for quick clicks, and leaves the form alone meanwhile", async () => {
    let answer = (_run: ChatRun) => {};
    const { review, ready, press, submitDecisions } = await renderReview({
      requests: [THREE[0]],
      submit: () => new Promise((resolve) => (answer = resolve)),
    });
    await ready();
    await press(
      () => review().decide("0", "apply"),
      () => review().decide("0", "apply"),
      () => review().applyAll(),
      () => review().reply("另外一句"),
    );
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(review().submitting).toBe(true);
    act(() => review().setForm("0", (form) => ({ ...form, score: "99" })));
    act(() => review().toggleBlock("0", "score"));
    await press(() => review().decide("0", "decline"));
    expect(review().drafts["0"]).toMatchObject({ form: { score: "6" }, skipped: [], verdict: "apply" });
    await act(async () => answer(agentRun("running", { kind: "resume", lastEventSeq: 7 })));
    expect(submitDecisions).toHaveBeenCalledTimes(1);
  });
});

describe("before anything is sent", () => {
  it("asks again when the question changed after the proposal", async () => {
    const { review, ready, press, server, submitDecisions } = await renderReview();
    await ready();
    await press(() => review().decide("0", "apply"));
    await press(() => review().decide("1", "apply"));
    server.state.questions = server.state.questions.map((question) =>
      question.id === "q1" ? { ...question, score: 3, updated_at: "2026-12-25T05:00:00Z" } : question,
    );
    await press(() => review().decide("2", "apply"));
    await waitFor(() => expect(review().originals["0"]?.score).toBe(3));
    expect(submitDecisions).not.toHaveBeenCalled();
    expect(review().submitting).toBe(false);
    expect(Object.values(review().drafts).map(({ verdict }) => verdict)).toEqual([null, "apply", "apply"]);

    await press(() => review().decide("0", "apply"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
  });

  it("asks again when students have started meanwhile", async () => {
    const { review, ready, press, server, submitDecisions } = await renderReview({ requests: [THREE[0]] });
    await ready();
    server.state.contest = { ...server.state.contest, has_exam_attempts: true };
    await press(() => review().decide("0", "apply"));
    await waitFor(() => expect(review().errors["0"]).toBe("gradesActionRequired"));
    await waitFor(() => expect(review().submitting).toBe(false));
    expect(review().drafts["0"].verdict).toBeNull();
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("keeps the decisions when the exam cannot be read, and sends them on the next click", async () => {
    const { review, ready, press, server, submitDecisions } = await renderReview({ requests: [THREE[0]] });
    await ready();
    server.control.offline = true;
    await press(() => review().decide("0", "apply"));
    await waitFor(() => expect(review().submitting).toBe(false));
    expect(submitDecisions).not.toHaveBeenCalled();
    server.control.offline = false;
    await press(() => review().resend());
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
  });
});

describe("what became of a submission", () => {
  it("reloads instead of failing when another device already decided", async () => {
    const { review, ready, press, submitDecisions, fake, open } = await renderReview({
      submit: async () => {
        throw refusal(409, "RUN_STATE_CONFLICT");
      },
    });
    await ready();
    fake.state.activeRun = null;
    const before = open.mock.calls.length;
    await press(() => review().applyAll());
    await waitFor(() => expect(open.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(review().pending).toBeNull());
    expect(review().proposals).toEqual([]);
    expect(submitDecisions).toHaveBeenCalledTimes(1);
  });

  it("does not take up a pause that has been decided when the event stream replays it", async () => {
    const { review, ready, press, submitDecisions, fake } = await renderReview({
      submit: async () => {
        throw refusal(409, "RUN_STATE_CONFLICT");
      },
    });
    await ready();
    const newer = [update("q2", { score: 1 })];
    fake.state.activeRun = waitingRun(newer, 20);
    await press(() => review().applyAll());
    await waitFor(() => expect(review().proposals.map(({ questionId }) => questionId)).toEqual(["q2"]));
    act(() => fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: THREE }, 7));
    expect(review().proposals.map(({ questionId }) => questionId)).toEqual(["q2"]);
    await press(() => review().decide("0", "decline"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(2));
    expect(submitDecisions.mock.calls[1]).toEqual(["run-1", [{ type: "reject" }], 20]);
  });

  it("shows what the server says when the result is unknown, and sends nothing again by itself", async () => {
    const submit = vi
      .fn<Submit>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(agentRun("running", { kind: "resume", lastEventSeq: 7 }));
    const { review, ready, press, open } = await renderReview({ submit });
    await ready();
    const before = open.mock.calls.length;
    await press(() => review().applyAll());
    await waitFor(() => expect(open.mock.calls.length).toBeGreaterThan(before));
    await ready();
    expect(Object.values(review().drafts).every(({ verdict }) => verdict === null)).toBe(true);
    expect(submit).toHaveBeenCalledTimes(1);
    await press(() => review().applyAll());
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  });

  it("keeps the decisions when the server refused them", async () => {
    const submit = vi
      .fn<Submit>()
      .mockRejectedValueOnce(refusal(422))
      .mockResolvedValueOnce(agentRun("running", { kind: "resume", lastEventSeq: 7 }));
    const { review, ready, press, open } = await renderReview({ submit, requests: [THREE[0]] });
    await ready();
    const before = open.mock.calls.length;
    act(() => review().setForm("0", (form) => ({ ...form, score: "5" })));
    await press(() => review().decide("0", "apply"));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(review().submitting).toBe(false));
    expect(open.mock.calls.length).toBe(before);
    expect(review().drafts["0"].form.score).toBe("5");
    expect(review().sent).toEqual([]);
    await press(() => review().resend());
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  });

  it("keeps the forms on screen until the changes are written, then reads the exam again", async () => {
    const refresh = vi.fn(async () => {});
    const { review, ready, press, fake } = await renderReview({
      requests: THREE.slice(0, 2),
      host: { isEditing: () => false, saveEdits: async () => {}, refresh },
    });
    await ready();
    await press(() => review().decide("0", "apply"));
    await press(() => review().decide("1", "decline"));
    await waitFor(() => expect(review().applying).toBe(true));
    expect(review().proposals).toHaveLength(2);
    expect(refresh).not.toHaveBeenCalled();
    act(() => fake.completeRun(fake.state.messages));
    await waitFor(() => expect(review().proposals).toEqual([]));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("a comment instead of decisions", () => {
  it("declines what is undecided with it, and keeps the decisions that were made", async () => {
    const { review, ready, press, submitDecisions } = await renderReview();
    await ready();
    await press(() => review().decide("1", "apply"));
    const results: unknown[] = [];
    await press(async () => results.push(await review().reply("配分先不要動")));
    await waitFor(() => expect(results).toEqual([{ undeliveredMessage: null }]));
    expect(submitDecisions).toHaveBeenCalledTimes(1);
    expect(submitDecisions.mock.calls[0][1]).toEqual([
      { type: "reject", message: "配分先不要動" },
      { type: "approve" },
      { type: "reject", message: "配分先不要動" },
    ]);
    expect(review().sent[0].entry.decisions[0].message).toBe("配分先不要動");
  });

  it("works while the exam is not open", async () => {
    const { review, press, submitDecisions } = await renderReview({ examId: null });
    await waitFor(() => expect(review().pending?.kind).toBe("workspace"));
    await press(() => review().reply("先不要改"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions.mock.calls[0][1]).toEqual(THREE.map(() => ({ type: "reject", message: "先不要改" })));
  });

  it("hands the text back when it did not go out", async () => {
    const { review, ready, press } = await renderReview({
      submit: async () => {
        throw refusal(422);
      },
    });
    await ready();
    const results: unknown[] = [];
    await press(async () => results.push(await review().reply("先不要改")));
    await waitFor(() => expect(results).toEqual([{ undeliveredMessage: "先不要改" }]));
  });

  it("applies nothing by itself when every change was to be applied and could not be sent", async () => {
    const { review, ready, press, submitDecisions } = await renderReview({
      submit: async () => {
        throw refusal(422);
      },
    });
    await ready();
    await press(() => review().applyAll());
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(review().submitting).toBe(false));
    const results: unknown[] = [];
    await press(async () => results.push(await review().reply("先不要改")));
    await waitFor(() => expect(results).toEqual([{ undeliveredMessage: "先不要改" }]));
    expect(submitDecisions).toHaveBeenCalledTimes(1);
  });

  it("only changes a decision after a refusal, until the teacher sends them", async () => {
    const submit = vi
      .fn<Submit>()
      .mockRejectedValueOnce(refusal(422))
      .mockResolvedValueOnce(agentRun("running", { kind: "resume", lastEventSeq: 7 }));
    const { review, ready, press } = await renderReview({ submit, requests: THREE.slice(0, 2) });
    await ready();
    await press(() => review().applyAll());
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(review().submitting).toBe(false));
    await press(() => review().decide("1", "decline"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(review().drafts["1"].verdict).toBe("decline");
    expect(submit).toHaveBeenCalledTimes(1);
    await press(() => review().resend());
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    expect(submit.mock.calls[1][1]).toEqual([{ type: "approve" }, { type: "reject" }]);
  });

  it("does not send earlier decisions with a comment that cannot go along", async () => {
    const submit = vi
      .fn<Submit>()
      .mockRejectedValueOnce(refusal(422))
      .mockResolvedValueOnce(agentRun("running", { kind: "resume", lastEventSeq: 7 }));
    const { review, ready, press } = await renderReview({ submit, requests: THREE.slice(0, 2) });
    await ready();
    await press(() => review().decide("0", "apply"));
    await press(() => review().decide("1", "decline"));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(review().submitting).toBe(false));
    const results: unknown[] = [];
    await press(async () => results.push(await review().reply("先不要改")));
    await waitFor(() => expect(results).toEqual([{ undeliveredMessage: "先不要改" }]));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.getByText("先送出這些決定，再送出訊息")).toBeInTheDocument();
    expect(Object.values(review().drafts).map(({ verdict }) => verdict)).toEqual(["apply", "decline"]);

    await press(() => review().resend());
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    expect(submit.mock.calls[1][1]).toEqual([{ type: "approve" }, { type: "reject" }]);
  });

  it("does not drop the undecided question of a batch for a comment", async () => {
    const item = { question_type: "essay", prompt: "Explain recursion", score: 5 };
    const batch = {
      name: "qjudge_exam",
      args: { action: "batch_create", contest_id: "c1", items: [item, { ...item, prompt: "Explain iteration" }] },
    };
    const { review, press, submitDecisions } = await renderReview({ requests: [batch] });
    await waitFor(() => expect(review().proposals).toHaveLength(2));
    await press(() => review().decide("0:0", "apply"));
    const results: unknown[] = [];
    await press(async () => results.push(await review().reply("第二題太難")));
    await waitFor(() => expect(results).toEqual([{ undeliveredMessage: "第二題太難" }]));
    expect(submitDecisions).not.toHaveBeenCalled();
    expect(review().drafts["0:0"].verdict).toBe("apply");
    expect(review().drafts["0:1"].verdict).toBeNull();
  });

  it.each([
    ["the changes", THREE],
    ["a request on the card", [{ name: "qjudge_grading", args: { action: "batch_grade", contest_id: "c1" } }]],
  ])("does not decline %s without the comment when that is too long", async (_case, requests) => {
    const { review, press, submitDecisions } = await renderReview({ requests });
    await waitFor(() => expect(review().pending).not.toBeNull());
    const comment = "長".repeat(10_001);
    const results: unknown[] = [];
    await press(async () => results.push(await review().reply(comment)));
    await waitFor(() => expect(results).toEqual([{ undeliveredMessage: comment }]));
    expect(submitDecisions).not.toHaveBeenCalled();
    expect(screen.getByText("訊息超過 10,000 字")).toBeInTheDocument();
  });

  it.each([
    ["closed", null],
    ["left for another exam", "c2"],
  ])("sends the choice about grades when the exam is %s right after it was applied", async (_case, id) => {
    const { review, ready, press, rerender, server, submitDecisions } = await renderReview({
      requests: [THREE[0]],
      exam: { contest: { has_exam_attempts: true } },
    });
    await ready();
    act(() => review().setGradesAction("0", "regrade"));
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (...request: Parameters<typeof server.fetch>) => {
      const response = await server.fetch(...request);
      await held;
      return response;
    });
    await press(() => review().decide("0", "apply"));
    rerender({ id });
    await act(async () => release());
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions.mock.calls[0][1]).toEqual([
      {
        type: "edit",
        args: {
          action: "update",
          contest_id: "c1",
          question_id: "q1",
          score: 6,
          existing_grades_action: "regrade",
        },
      },
    ]);
  });

  it("still checks the questions of an exam that was closed after a decision", async () => {
    const { review, ready, press, rerender, server, submitDecisions } = await renderReview();
    await ready();
    await press(() => review().decide("0", "apply"));
    rerender({ id: null });
    server.state.questions = server.state.questions.map((question) => ({
      ...question,
      updated_at: "2026-12-25T05:00:00Z",
    }));
    const results: unknown[] = [];
    await press(async () => results.push(await review().reply("其他先不要改")));
    await waitFor(() => expect(results).toEqual([{ undeliveredMessage: "其他先不要改" }]));
    expect(submitDecisions).not.toHaveBeenCalled();
    expect(review().drafts["0"].verdict).toBeNull();
    // The number comes from what was read: no exam is open to look it up in.
    expect(screen.getByText("第 1 題在別處改過，請再確認一次")).toBeInTheDocument();
  });

  it("does not decline changes that arrived after the comment was written", async () => {
    const { review, ready, press, fake, submitDecisions } = await renderReview();
    await ready();
    const { reply } = review();
    act(() =>
      fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [update("q2", { score: 3 })] }, 9),
    );
    await waitFor(() => expect(review().proposals).toHaveLength(1));
    const results: unknown[] = [];
    await press(async () => results.push(await reply("先不要改")));
    await waitFor(() => expect(results).toEqual([{ undeliveredMessage: "先不要改" }]));
    expect(submitDecisions).not.toHaveBeenCalled();
    expect(screen.getByText("待決定的內容已經變了")).toBeInTheDocument();
  });
});

describe("starting the review", () => {
  const host = (extra: Partial<ReviewHost>): ReviewHost => ({
    isEditing: () => false,
    saveEdits: async () => {},
    refresh: async () => {},
    ...extra,
  });

  it("saves the teacher's own changes first and builds on them", async () => {
    const holder: { save?: () => void } = {};
    const { review, ready } = await renderReview({
      requests: [THREE[0]],
      host: host({ saveEdits: async () => holder.save?.() }),
      exam: { questions: [examQuestion("q1", { score: 2 })] },
    });
    await ready();
    expect(review().originals["0"]?.score).toBe(2);
  });

  it("does not start while those cannot be saved, and tries again when asked", async () => {
    const saveEdits = vi.fn<ReviewHost["saveEdits"]>().mockRejectedValue(new Error("題目已鎖定"));
    const { review, ready, press, submitDecisions } = await renderReview({ host: host({ saveEdits }) });
    await waitFor(() => expect(review().isBlocked).toBe(true));
    expect(review().proposals).toEqual([]);
    expect(review().pending?.kind).toBe("workspace");
    expect(saveEdits).toHaveBeenCalledTimes(1);
    expect(saveEdits).toHaveBeenLastCalledWith(["q1", "q2", "q3"], false);

    await press(() => review().begin());
    expect(saveEdits).toHaveBeenCalledTimes(2);
    expect(saveEdits).toHaveBeenLastCalledWith(["q1", "q2", "q3"], true);
    expect(review().proposals).toEqual([]);
    saveEdits.mockResolvedValue();
    await press(() => review().begin());
    await ready();
    expect(review().isBlocked).toBe(false);
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("waits for the teacher who is typing in one of the questions", async () => {
    const saveEdits = vi.fn(async () => {});
    const { review, ready, press } = await renderReview({ host: host({ isEditing: () => true, saveEdits }) });
    await waitFor(() => expect(review().isBlocked).toBe(true));
    expect(saveEdits).not.toHaveBeenCalled();
    await press(() => review().begin());
    await ready();
  });

  it("keeps unsent decisions while the exam is closed", async () => {
    const { review, ready, press, rerender } = await renderReview();
    await ready();
    await press(() => review().decide("0", "apply"));
    rerender({ id: null });
    expect(review().pending?.kind).toBe("workspace");
    rerender({ id: "c1" });
    await waitFor(() => expect(review().isBlocked).toBe(false));
    expect(review().drafts["0"].verdict).toBe("apply");
  });

  it("drops the review when the run is stopped", async () => {
    const { review, ready, fake, submitDecisions } = await renderReview();
    await ready();
    act(() => fake.completeRun(fake.state.messages));
    await waitFor(() => expect(review().proposals).toEqual([]));
    expect(review().pending).toBeNull();
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("reloads the conversation once when the request does not say which pause it belongs to", async () => {
    const run = agentRun("awaiting_approval", { approvalPayload: { action_requests: THREE }, lastEventSeq: 7 });
    const { review, press, open, submitDecisions, fake } = await renderReview({ run });
    await waitFor(() => expect(review().isUnidentified).toBe(true));
    await waitFor(() => expect(open.mock.calls.length).toBeGreaterThan(1));
    await act(async () => {});
    const calls = open.mock.calls.length;
    await press(() => review().applyAll());
    await press(() => review().reply("不要改"));
    await act(async () => {});
    expect(open.mock.calls.length).toBe(calls);
    expect(submitDecisions).not.toHaveBeenCalled();
    expect(fake.state.activeRun).toBe(run);
  });
});

describe("the confirmation card", () => {
  const mixed = [
    { name: "qjudge_grading", args: { action: "batch_grade", contest_id: "c1" } },
    update("q1", { score: 6, existing_grades_action: "keep" }),
    update("q2", { score: 2.5, existing_grades_action: "regrade" }),
  ];

  it("approves with one decision each, without the handling of grades that the agent chose", async () => {
    const { review, press, submitDecisions } = await renderReview({ requests: mixed });
    await waitFor(() => expect(review().pending).toEqual({ kind: "card" }));
    await press(
      () => review().decideCard("approve"),
      () => review().decideCard("approve"),
    );
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions).toHaveBeenCalledWith(
      "run-1",
      [
        { type: "approve" },
        { type: "edit", args: { action: "update", contest_id: "c1", question_id: "q1", score: 6 } },
        { type: "reject" },
      ],
      7,
    );
    expect(review().sent[0].leftOut).toEqual([2]);
  });

  it("rejects every request, with the comment when there is one", async () => {
    const { review, press, submitDecisions } = await renderReview({ requests: mixed });
    await waitFor(() => expect(review().pending).toEqual({ kind: "card" }));
    await press(() => review().reply("先不要評分"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions.mock.calls[0][1]).toEqual(mixed.map(() => ({ type: "reject", message: "先不要評分" })));
  });
});

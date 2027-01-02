import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CopilotApprovalDecision } from "@copilot";
import type { ChatRun, ToolInfo } from "@/core/types/chatbot.types";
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
import AgentScreen from "./AgentScreen";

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
type Request = { name: string; args: Args };
type Submit = (runId: string, decisions: CopilotApprovalDecision[], pauseSequence: number) => Promise<ChatRun>;

const exam = (action: string, args: Args): Request => ({
  name: "qjudge_exam",
  args: { action, contest_id: "c1", ...args },
});
const update = (question: string, fields: Args) => exam("update", { question_id: question, ...fields });
const NEW_QUESTION = { question_type: "essay", prompt: "Explain recursion", score: 5 };

const waitingRun = (requests: Request[], pauseSequence = 7) =>
  agentRun("awaiting_approval", {
    approvalPayload: { action_requests: requests },
    pauseSequence,
    lastEventSeq: pauseSequence,
  });
const resumedRun = () => agentRun("running", { kind: "resume", lastEventSeq: 7 });

/** A finished call as the server stores it. */
const written = (id: string, args: Args, result: unknown): ToolInfo => ({
  toolCallId: id,
  toolName: "qjudge_exam",
  inputData: { contest_id: "c1", ...args },
  result: JSON.stringify(result),
});

interface Options {
  requests: Request[];
  submit?: Submit;
  exam?: ExamServerOptions;
  agent?: FakeAgentOptions;
  path?: string;
}

async function renderReview({ requests, submit, exam, agent, path = "/agent?exam=c1&question=q1" }: Options) {
  const server = createExamServer({ questions: ["q1", "q2", "q3"].map((id) => examQuestion(id)), ...exam });
  vi.stubGlobal("fetch", server.fetch);
  const submitDecisions = vi.fn<Submit>(submit ?? (async () => resumedRun()));
  const startRun = vi.fn(async () => agentRun("running"));
  const fake = createFakeAgent({
    messages: [storedMessage(1, "user", "檢查期中考"), storedMessage(2, "assistant", "建議如下。")],
    activeRun: waitingRun(requests),
    ...agent,
    agent: { submitDecisions, ...agent?.agent },
    base: { startRun, ...agent?.base },
  });
  const open = vi.spyOn(fake.repository, "open");
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route
            path="/agent"
            element={
              <AgentCopilotBoundary repository={fake.repository} transport={fake.transport} ownerKey="7">
                <AgentScreen />
              </AgentCopilotBoundary>
            }
          />
          <Route path="*" element={<p>Another page</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  return { server, fake, open, submitDecisions, startRun };
}

const bar = () => screen.findByRole("region", { name: "決定這項修改" }, { timeout: 5000 });
const press = async (name: string) => fireEvent.click(within(await bar()).getByRole("button", { name }));
/** Lets the moment pass in which a click still belongs to the question before. */
async function unhurried() {
  // It begins once the next question is on screen, and `act` renders only at its end.
  await act(async () => {});
  await act(() => new Promise((resolve) => setTimeout(resolve, 450)));
}
const strip = () => screen.getByRole("navigation", { name: "題目" });
const go = (name: string | RegExp) => fireEvent.click(within(strip()).getByRole("button", { name }));
const input = () => screen.getByRole("textbox", { name: "訊息" });
function say(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "送出" }));
}
/** Long enough for everything that needs no typing or timer. */
const quiet = () => act(() => new Promise((resolve) => setTimeout(resolve, 100)));
/** Longer than an unsaved text waits before it is saved by itself. */
async function autosave() {
  await act(async () => {});
  await act(() => new Promise((resolve) => setTimeout(resolve, 1200)));
}
/** Changes a question on the server, as the agent does. */
function rewrite(server: ReturnType<typeof createExamServer>, id: string, fields: Partial<ReturnType<typeof examQuestion>>) {
  server.state.questions = server.state.questions.map((question) =>
    question.id === id ? { ...question, ...fields, updated_at: "2026-12-25T05:00:00Z" } : question,
  );
}
const score = () => screen.getByRole("spinbutton");
const decisionsOf = (submit: ReturnType<typeof vi.fn<Submit>>, call = 0) => submit.mock.calls[call][1];
const teacherTexts = () =>
  screen.getAllByRole("article", { name: "你" }).map((article) => article.textContent);

it.each([
  { button: "建立考試", args: { action: "create", classroom_id: "room-1", name: "期末考", contest_type: "paper_exam" } },
  { button: "確認執行", args: { action: "update", contest_id: "c1", name: "期末考" } },
])("submits a versioned decision for the exam manager's $button card", async ({ button, args }) => {
  // Restoring the conversation and restoring its paused run are separate updates.
  const { submitDecisions } = await act(() => renderReview({
    path: "/agent",
    requests: [{ name: "qjudge_contest_manager", args }],
  }));
  await screen.findByText(args.name);
  const approve = screen.getByRole("button", { name: button });
  expect(submitDecisions).not.toHaveBeenCalled();
  fireEvent.click(approve);
  await waitFor(() => expect(submitDecisions).toHaveBeenCalledWith("run-1", [{ type: "approve" }], 7));
});

describe("showing the changes", () => {
  it("strikes out the old value and names both", async () => {
    await renderReview({ requests: [update("q1", { score: 6, explanation: "Better" })] });
    await bar();
    const question = screen.getByRole("region", { name: "第 1 題" });
    const deleted = [...question.querySelectorAll("del")].map((node) => node.textContent);
    expect(deleted).toEqual(["原本 10", expect.stringContaining("原本 Explanation q1")]);
    expect(within(question).getByRole("insertion")).toHaveTextContent("改為 Better");
    expect(score()).toHaveValue(6);
    expect(within(await bar()).getByText("2 項修改")).toBeInTheDocument();
  });

  it("sends what the form shows after an adjustment and a skipped block", async () => {
    const { submitDecisions } = await renderReview({
      requests: [update("q1", { score: 6, explanation: "Better" })],
    });
    await bar();
    fireEvent.change(score(), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "略過詳解" }));
    expect(within(await bar()).getByText("1 項修改")).toBeInTheDocument();
    await press("套用");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions).toHaveBeenCalledWith(
      "run-1",
      [{ type: "edit", args: { action: "update", contest_id: "c1", question_id: "q1", score: 8 } }],
      7,
    );
  });

  it("does not save anything by itself while the changes are reviewed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { server } = await renderReview({ requests: [update("q1", { score: 6 })] });
      await bar();
      fireEvent.change(score(), { target: { value: "8" } });
      await act(() => vi.advanceTimersByTimeAsync(5000));
      go(/第 2 題/);
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(server.saves).toEqual([]);
      go(/第 1 題/);
      await bar();
      expect(score()).toHaveValue(8);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a question to be deleted as a whole", async () => {
    const { submitDecisions } = await renderReview({ requests: [exam("delete", { question_id: "q2" })] });
    await bar();
    expect(screen.getByText("將刪除")).toBeInTheDocument();
    const question = screen.getByRole("region", { name: "第 2 題" });
    expect(within(question).getByText("Prompt q2")).toBeInTheDocument();
    expect(within(question).getByText("Explanation q2")).toBeInTheDocument();
    expect(within(question).queryByRole("button", { name: /編輯文字/ })).not.toBeInTheDocument();
    expect(score()).toBeDisabled();
    await press("套用");
    await waitFor(() => expect(decisionsOf(submitDecisions)).toEqual([{ type: "approve" }]));
  });

  it("prepares a request about the draft picked from the conversation without deciding it", async () => {
    const { submitDecisions } = await renderReview({
      requests: [exam("batch_create", { items: [NEW_QUESTION, { ...NEW_QUESTION, prompt: "Explain iteration" }] })],
    });
    // The conversation can render before the paper reload builds the review drafts.
    await bar();
    const second = screen.getByRole("button", { name: /新題目 2.*Explain iteration/ });
    fireEvent.click(second);
    await waitFor(() => expect(second).toHaveAttribute("aria-current", "true"));
    fireEvent.click(screen.getByRole("button", { name: "更多操作" }));
    fireEvent.click(screen.getByRole("button", { name: "請小米調整" }));
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "訊息" });
    expect(field.value).toContain("新題目 2");
    expect(field.value.slice(field.selectionStart - 1, field.selectionEnd + 1)).toBe("「」");
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("lists new questions with a plus, to be declined one by one", async () => {
    const other = { ...NEW_QUESTION, prompt: "Explain iteration" };
    const { submitDecisions } = await renderReview({
      requests: [exam("batch_create", { items: [NEW_QUESTION, other] })],
    });
    expect(await screen.findByRole("region", { name: "新題目 1" })).toHaveTextContent("Explain recursion");
    expect(within(strip()).getAllByText("＋")).toHaveLength(2);
    await press("不採用");
    expect(submitDecisions).not.toHaveBeenCalled();
    expect(await screen.findByRole("region", { name: "新題目 2" })).toHaveTextContent("Explain iteration");
    expect(screen.getByRole("region", { name: "新題目 2" })).toBeInTheDocument();
    await unhurried();
    await press("套用");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([
      { type: "edit", args: { action: "batch_create", contest_id: "c1", items: [other] } },
    ]);
  });

  it("shows new questions of an exam that has none yet", async () => {
    await renderReview({ requests: [exam("create", NEW_QUESTION)], exam: { questions: [] }, path: "/agent?exam=c1" });
    expect(await screen.findByRole("region", { name: "新題目" })).toHaveTextContent("Explain recursion");
    await bar();
  });

  it("does not apply a new question without a prompt, and says why at the field", async () => {
    await renderReview({ requests: [exam("create", NEW_QUESTION)] });
    await screen.findByRole("region", { name: "新題目" });
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：題目" }));
    fireEvent.change(screen.getByRole("textbox", { name: "題目" }), { target: { value: " " } });
    expect(within(screen.getByRole("region", { name: "題目" })).getByRole("alert")).toHaveTextContent("題目不能空白");
    expect(within(await bar()).getByRole("button", { name: "套用" })).toBeDisabled();
    expect(within(await bar()).getByRole("button", { name: "套用" })).toHaveAccessibleDescription("題目不能空白");
  });

  it("shows the plain texts that will be written next to a formatted document", async () => {
    const document = (text: string) => ({
      version: 1 as const,
      nodes: [{ type: "paragraph" as const, children: [{ type: "text" as const, text }] }],
    });
    await renderReview({
      requests: [update("q1", { explanation: "New plain text" })],
      exam: {
        questions: [
          examQuestion("q1", {
            question_type: "essay",
            options: [],
            correct_answer: "Old answer",
            explanation: "Old plain text",
            answer_format: "open_document",
            explanation_document: document("In the document"),
          }),
        ],
      },
    });
    await bar();
    const explanation = screen.getByRole("region", { name: "詳解" });
    expect(within(explanation).getByRole("insertion")).toHaveTextContent("New plain text");
    expect(explanation.querySelector("del")).toHaveTextContent("Old plain text");
  });
});

describe("deciding", () => {
  const three = [update("q1", { score: 6 }), update("q2", { score: 7 }), update("q3", { score: 8 })];

  it("goes on to the next undecided question, around the end, and sends once after the last", async () => {
    // The strip has its own order, whatever the order of the requests.
    const { submitDecisions } = await renderReview({ requests: [three[2], three[0], three[1]] });
    await bar();
    go("第 2 題，有修改");
    await screen.findByRole("region", { name: "第 2 題" });
    const apply = within(await bar()).getByRole("button", { name: "套用" });
    apply.focus();
    fireEvent.click(apply);
    expect(await screen.findByRole("region", { name: "第 3 題" })).toHaveFocus();
    await unhurried();
    // Navigating back around the strip also commits the router transition.
    const decline = within(await bar()).getByRole("button", { name: "不採用" });
    await act(async () => { fireEvent.click(decline); });
    expect(await screen.findByRole("region", { name: "第 1 題" }, { timeout: 5000 })).toHaveFocus();
    expect(within(strip()).getByRole("button", { name: "第 2 題，已決定" })).toBeInTheDocument();
    expect(within(strip()).getByRole("button", { name: "第 3 題，已決定" })).toBeInTheDocument();
    expect(submitDecisions).not.toHaveBeenCalled();
    await unhurried();
    const last = within(await bar()).getByRole("button", { name: "套用" });
    last.focus();
    fireEvent.click(last);
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([{ type: "reject" }, { type: "approve" }, { type: "approve" }]);
    await waitFor(() => expect(input()).toHaveFocus());
  });

  it("does not decide the question that just appeared with a second click", async () => {
    const { submitDecisions } = await renderReview({ requests: three.slice(0, 2) });
    await bar();
    // Keep all four presses inside the same gesture even on a busy CI runner.
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    try {
      await press("套用");
      await screen.findByRole("region", { name: "第 2 題" });
      await press("套用");
      await press("不採用");
      await press("全部套用");
      expect(within(strip()).getByRole("button", { name: "第 2 題，有修改" })).toBeInTheDocument();
      expect(submitDecisions).not.toHaveBeenCalled();
      clock.mockReturnValue(1450);
      await press("不採用");
    } finally {
      clock.mockRestore();
    }
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([{ type: "approve" }, { type: "reject" }]);
  });

  it("offers only the other decision on a decided question", async () => {
    const { submitDecisions } = await renderReview({ requests: three.slice(0, 2) });
    await press("套用");
    await screen.findByRole("region", { name: "第 2 題" });
    go("第 1 題，已決定");
    await screen.findByRole("region", { name: "第 1 題" });
    expect(within(await bar()).getByText("將套用")).toBeInTheDocument();
    expect(within(await bar()).queryByRole("button", { name: "套用" })).not.toBeInTheDocument();
    await unhurried();
    await press("不採用");
    await screen.findByRole("region", { name: "第 2 題" });
    await unhurried();
    await press("套用");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([{ type: "reject" }, { type: "approve" }]);
  });

  it("offers to send the decisions again when they were refused, and keeps the focus there", async () => {
    const submit = vi
      .fn<Submit>()
      .mockRejectedValueOnce(Object.assign(new Error("Invalid"), { status: 422 }))
      .mockResolvedValueOnce(resumedRun());
    const { submitDecisions } = await renderReview({ requests: [three[0]], submit });
    const apply = within(await bar()).getByRole("button", { name: "套用" });
    apply.focus();
    fireEvent.click(apply);
    expect(await screen.findByText("決定沒有送出")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "第 1 題" })).toHaveFocus();
    await unhurried();
    await press("送出決定");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(2));
    expect(decisionsOf(submitDecisions, 1)).toEqual([{ type: "approve" }]);
  });

  it("only changes a decision while it offers to send them again", async () => {
    const submit = vi
      .fn<Submit>()
      .mockRejectedValueOnce(Object.assign(new Error("Invalid"), { status: 422 }))
      .mockResolvedValueOnce(resumedRun());
    const { submitDecisions } = await renderReview({ requests: three.slice(0, 2), submit });
    await press("全部套用");
    expect(await screen.findByText("決定沒有送出")).toBeInTheDocument();
    await unhurried();
    await press("不採用");
    await quiet();
    expect(within(await bar()).getByText("將不採用")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "第 1 題" })).toHaveFocus();
    expect(submitDecisions).toHaveBeenCalledTimes(1);
    await unhurried();
    await press("送出決定");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(2));
    expect(decisionsOf(submitDecisions, 1)).toEqual([{ type: "reject" }, { type: "approve" }]);
  });

  it("takes no click for the moment in which the question on screen comes back changed", async () => {
    const { server, submitDecisions } = await renderReview({ requests: [three[0]] });
    await bar();
    rewrite(server, "q1", { score: 3 });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (...request: Parameters<typeof server.fetch>) => {
      await held;
      return server.fetch(...request);
    });
    await press("套用");
    // The answer takes longer than the moment after the click.
    await unhurried();
    await act(async () => release());
    expect(await screen.findByText("第 1 題在別處改過，請再確認一次")).toBeInTheDocument();
    await press("套用");
    await quiet();
    expect(submitDecisions).not.toHaveBeenCalled();
    await unhurried();
    await press("套用");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
  });

  it("goes back to the question that has to be decided again", async () => {
    const { server, submitDecisions } = await renderReview({ requests: three.slice(0, 2) });
    await press("套用");
    await screen.findByRole("region", { name: "第 2 題" });
    await unhurried();
    server.state.questions = server.state.questions.map((question) =>
      question.id === "q1" ? { ...question, updated_at: "2026-12-25T05:00:00Z" } : question,
    );
    await press("套用");
    expect(await screen.findByText("第 1 題在別處改過，請再確認一次")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "第 1 題" })).toHaveFocus();
    expect(within(await bar()).getByRole("button", { name: "套用" })).toBeEnabled();
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("applies the rest at once", async () => {
    const { submitDecisions } = await renderReview({ requests: three });
    await press("不採用");
    await screen.findByRole("region", { name: "第 2 題" });
    await unhurried();
    await press("全部套用");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([{ type: "reject" }, { type: "approve" }, { type: "approve" }]);
  });

  it("sends a double click once", async () => {
    let answer = (_run: ChatRun) => {};
    const { submitDecisions } = await renderReview({
      requests: [three[0]],
      submit: () => new Promise((resolve) => (answer = resolve)),
    });
    const apply = within(await bar()).getByRole("button", { name: "套用" });
    await act(async () => {
      apply.click();
      apply.click();
    });
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    for (const button of within(await bar()).getAllByRole("button")) expect(button).toBeDisabled();
    expect(score()).toBeDisabled();
    expect(screen.getByRole("button", { name: "停止" })).toBeDisabled();
    await act(async () => answer(resumedRun()));
    expect(submitDecisions).toHaveBeenCalledTimes(1);
  });

  it("needs to know what happens to grades before it changes an answered question", async () => {
    const { submitDecisions } = await renderReview({
      requests: [update("q1", { score: 6 }), update("q2", { prompt: "Clearer" })],
      exam: {
        contest: { has_exam_attempts: true },
        answers: [
          { question_id: "q1", score: 10 },
          { question_id: "q1", score: null },
        ],
      },
    });
    const apply = within(await bar()).getByRole("button", { name: "套用" });
    expect(apply).toBeDisabled();
    expect(apply).toHaveAccessibleDescription("先選擇既有批改怎麼處理");
    const all = within(await bar()).getByRole("button", { name: "全部套用" });
    expect(all).toBeDisabled();
    expect(all).toHaveAccessibleDescription("第 1 題：先選擇既有批改怎麼處理");
    const choice = screen.getByRole("group", { name: "既有批改" });
    await waitFor(() => expect(choice).toHaveAccessibleDescription("已有 2 份作答"));
    fireEvent.click(within(choice).getByRole("radio", { name: "重新批改" }));
    expect(apply).toBeEnabled();
    fireEvent.click(all);
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([
      {
        type: "edit",
        args: { action: "update", contest_id: "c1", question_id: "q1", score: 6, existing_grades_action: "regrade" },
      },
      { type: "approve" },
    ]);
  });

  it("asks again when the question changed after the proposal", async () => {
    const { server, submitDecisions } = await renderReview({ requests: [update("q1", { score: 6 })] });
    await bar();
    server.state.questions = server.state.questions.map((question) =>
      question.id === "q1" ? { ...question, score: 3, updated_at: "2026-12-25T05:00:00Z" } : question,
    );
    await press("套用");
    expect(await screen.findByText("第 1 題在別處改過，請再確認一次")).toBeInTheDocument();
    const question = screen.getByRole("region", { name: "第 1 題" });
    expect(question.querySelector("del")).toHaveTextContent("原本 3");
    expect(within(strip()).getByRole("button", { name: "第 1 題，有修改" })).toBeInTheDocument();
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("does not call a question new that was deleted after the proposal", async () => {
    const { server, submitDecisions } = await renderReview({ requests: [update("q1", { score: 6 })] });
    await bar();
    server.state.questions = server.state.questions.filter(({ id }) => id !== "q1");
    await press("套用");
    expect(await screen.findByText("找不到的題目在別處改過，請再確認一次")).toBeInTheDocument();
    expect(within(strip()).getByRole("button", { name: "找不到的題目，有修改" })).toBeInTheDocument();
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("reloads instead of failing when another device already decided", async () => {
    const { fake, open, submitDecisions } = await renderReview({
      requests: [update("q1", { score: 6 })],
      submit: async () => {
        throw Object.assign(new Error("Conflict"), { status: 409, code: "RUN_STATE_CONFLICT" });
      },
    });
    await bar();
    fake.state.activeRun = null;
    fake.state.messages = [storedMessage(1, "user", "檢查期中考"), storedMessage(2, "assistant", "在另一台裝置改好了。")];
    const before = open.mock.calls.length;
    await press("套用");
    expect(await screen.findByText("在另一台裝置改好了。")).toBeInTheDocument();
    expect(open.mock.calls.length).toBeGreaterThan(before);
    await waitFor(() => expect(screen.queryByRole("region", { name: "決定這項修改" })).not.toBeInTheDocument());
    expect(submitDecisions).toHaveBeenCalledTimes(1);
  });
});

describe("after the changes were sent", () => {
  it("does not let an open editor overwrite what the agent just wrote", async () => {
    const { server, fake } = await renderReview({ requests: [update("q1", { score: 6 })] });
    await press("套用");
    await waitFor(() => expect(within(strip()).getByRole("button", { name: "第 1 題，已決定" })).toBeInTheDocument());
    // The strip updates optimistically. The fake cannot deliver completion until
    // the resumed run has subscribed and the decision has been accepted.
    await waitFor(() => expect(fake.stream.callbacks?.onComplete).toBeTypeOf("function"));
    await screen.findByText("套用中：1 項");
    rewrite(server, "q1", { score: 6 });
    await act(async () =>
      fake.completeRun([
        storedMessage(1, "user", "檢查期中考"),
        storedMessage(2, "assistant", "建議如下。改好了。", {
          toolExecutions: [written("call-1", { action: "update", question_id: "q1", score: 6 }, { id: "q1" })],
          approvalHistory: [{ contentOffset: 5, decisions: [{ type: "approve" }] }],
        }),
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("region", { name: "決定這項修改" })).not.toBeInTheDocument());
    expect(score()).toHaveValue(6);
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：詳解" }));
    fireEvent.change(screen.getByRole("textbox", { name: "詳解" }), { target: { value: "My own words" } });
    await waitFor(() => expect(server.saves).toHaveLength(1), { timeout: 3000 });
    expect(server.saves[0]).toEqual({ questionId: "q1", fields: { explanation: "My own words" } });
    await waitFor(() => expect(server.state.questions[0]).toMatchObject({ score: 6, explanation: "My own words" }));
    expect(score()).toHaveValue(6);
  });

  it("shows no question from before the write while the exam cannot be read", async () => {
    const { server, fake } = await renderReview({ requests: [update("q1", { score: 6 })] });
    await press("套用");
    await screen.findByText("套用中：1 項");
    rewrite(server, "q1", { score: 6 });
    server.control.offline = true;
    act(() =>
      fake.completeRun([
        storedMessage(1, "user", "檢查期中考"),
        storedMessage(2, "assistant", "建議如下。改好了。", {
          toolExecutions: [written("call-1", { action: "update", question_id: "q1", score: 6 }, { id: "q1" })],
          approvalHistory: [{ contentOffset: 5, decisions: [{ type: "approve" }] }],
        }),
      ]),
    );
    expect(await screen.findByText("無法開啟這場考試")).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重新載入" }));
    await quiet();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    server.control.offline = false;
    fireEvent.click(screen.getByRole("button", { name: "重新載入" }));
    expect(await screen.findByRole("spinbutton")).toHaveValue(6);
    expect(score()).toBeEnabled();
    expect(server.saves).toEqual([]);
  });

  it("lets no other question be changed between a write and the read after it", async () => {
    const { server, fake } = await renderReview({
      requests: [update("q1", { score: 6 }), update("q2", { score: 7 })],
      agent: {
        // The rest of a reply streams into the message that belongs to the run.
        messages: [storedMessage(1, "user", "檢查期中考"), storedMessage(2, "assistant", "建議如下。", { runId: "run-1" })],
      },
    });
    await press("全部套用");
    await screen.findByText("套用中：2 項");
    go("第 3 題");
    await screen.findByText("Prompt q3");
    expect(score()).toBeEnabled();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (...request: Parameters<typeof server.fetch>) => {
      await held;
      return server.fetch(...request);
    });
    // The first of two: the round is not over yet.
    const first = written("call-1", { action: "update", question_id: "q1", score: 6 }, { id: "q1" });
    await act(async () => fake.stream.callbacks?.onMessageUpdate?.({ toolExecutions: [first] }));
    await waitFor(() => expect(score()).toBeDisabled());
    await act(async () => release());
    await waitFor(() => expect(score()).toBeEnabled());
  });

  it("does not come back with old questions when only the read at the end of the run fails", async () => {
    const { server, fake } = await renderReview({ requests: [], agent: { activeRun: agentRun("running") } });
    await screen.findByText("Prompt q1");
    await screen.findByRole("button", { name: "停止" });
    server.control.offline = true;
    act(() => fake.completeRun(fake.state.messages));
    expect(await screen.findByText("無法開啟這場考試")).toBeInTheDocument();
    server.control.offline = false;
    fireEvent.click(screen.getByRole("button", { name: "重新載入" }));
    expect(await screen.findByText("Prompt q1")).toBeInTheDocument();
  });

  it("does not save an option over what was written while the exam cannot be read", async () => {
    const { server, fake } = await renderReview({ requests: [], agent: { activeRun: agentRun("running") } });
    await screen.findByText("Prompt q1");
    await screen.findByRole("button", { name: "停止" });
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：選項 A" }));
    const option = screen.getByRole("textbox", { name: "選項 A" });
    option.focus();
    fireEvent.change(option, { target: { value: "Mine" } });
    rewrite(server, "q1", { correct_answer: 2 });
    // Saving would work, only reading does not.
    vi.stubGlobal("fetch", async (...[target, init]: Parameters<typeof server.fetch>) => {
      if (init?.method !== "PATCH") throw new TypeError("Failed to fetch");
      return server.fetch(target, init);
    });
    act(() => fake.completeRun(fake.state.messages));
    expect(await screen.findByText("無法開啟這場考試")).toBeInTheDocument();
    await act(() => new Promise((resolve) => setTimeout(resolve, 1200)));
    expect(server.saves).toEqual([]);

    vi.stubGlobal("fetch", server.fetch);
    fireEvent.click(screen.getByRole("button", { name: "重新載入" }));
    expect(await screen.findByText("Mine")).toBeInTheDocument();
    expect(screen.getByText("這題在別處也改過")).toBeInTheDocument();
    await autosave();
    expect(server.saves).toEqual([]);
    fireEvent.change(score(), { target: { value: "7" } });
    await waitFor(() => expect(server.saves).toHaveLength(1), { timeout: 3000 });
    expect(server.saves[0].fields).toMatchObject({ score: 7, options: expect.arrayContaining(["Mine"]) });
  });

  /** The agent rewrites the option that the teacher has just changed. */
  async function meetInOneOption() {
    const { server, fake } = await renderReview({ requests: [], agent: { activeRun: agentRun("running") } });
    await screen.findByText("Prompt q1");
    await screen.findByRole("button", { name: "停止" });
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：選項 A" }));
    const option = screen.getByRole("textbox", { name: "選項 A" });
    option.focus();
    fireEvent.change(option, { target: { value: "Mine" } });
    rewrite(server, "q1", { correct_answer: 2 });
    act(() => fake.completeRun(fake.state.messages));
    expect(await screen.findByText("這題在別處也改過")).toBeInTheDocument();
    return { server, option };
  }

  it("saves a text that met another change only after the teacher goes on with it", async () => {
    const { server, option } = await meetInOneOption();
    await autosave();
    expect(server.saves).toEqual([]);
    expect(option).toHaveValue("Mine");
    fireEvent.change(option, { target: { value: "Mine again" } });
    await waitFor(() => expect(server.saves).toHaveLength(1), { timeout: 3000 });
    expect(server.saves[0].fields.options).toContain("Mine again");
  });

  it("does not save it by itself either when that was already on its way", async () => {
    const { server, fake } = await renderReview({ requests: [], agent: { activeRun: agentRun("running") } });
    await screen.findByText("Prompt q1");
    await screen.findByRole("button", { name: "停止" });
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：選項 A" }));
    const option = screen.getByRole("textbox", { name: "選項 A" });
    option.focus();
    fireEvent.change(option, { target: { value: "Mine" } });
    rewrite(server, "q1", { correct_answer: 2 });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (...request: Parameters<typeof server.fetch>) => {
      await held;
      return server.fetch(...request);
    });
    act(() => fake.completeRun(fake.state.messages));
    // The first save reads the exam before it writes, and the second waits for the first.
    await autosave();
    fireEvent.change(option, { target: { value: "Mine too" } });
    await autosave();
    await act(async () => release());
    expect(await screen.findByText("這題在別處也改過")).toBeInTheDocument();
    await autosave();
    expect(server.saves).toEqual([]);
    expect(option).toHaveValue("Mine too");
  }, 10_000);

  it("saves such a text when the teacher leaves the question", async () => {
    const { server } = await meetInOneOption();
    go("第 2 題");
    await waitFor(() => expect(server.saves).toHaveLength(1));
    expect(server.saves[0].fields.options).toContain("Mine");
  });

  it("goes on with what the teacher was typing on top of what was written", async () => {
    const { server, fake } = await renderReview({ requests: [], agent: { activeRun: agentRun("running") } });
    await screen.findByText("Prompt q1");
    await screen.findByRole("button", { name: "停止" });
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：選項 A" }));
    const option = screen.getByRole("textbox", { name: "選項 A" });
    option.focus();
    fireEvent.change(option, { target: { value: "Mine" } });
    rewrite(server, "q1", { score: 6 });
    act(() => fake.completeRun(fake.state.messages));
    await waitFor(() => expect(score()).toHaveValue(6));
    expect(screen.getByRole("textbox", { name: "選項 A" })).toBe(option);
    expect(option).toHaveFocus();
    await waitFor(() => expect(server.saves).toHaveLength(1), { timeout: 3000 });
    expect(server.saves[0].fields).not.toHaveProperty("score");
  });

  it.each<[string, string[], unknown, string[], string[]]>([
    ["applied", ["全部套用"], { status: "success" }, ["已套用：3 項"], ["已套用：3 項"]],
    ["partly declined", ["不採用", "全部套用"], { status: "success" }, ["已套用：2 項", "未採用：1 項"], ["已套用"]],
    ["declined", ["不採用", "不採用", "不採用"], null, ["未採用：3 項"], ["未採用"]],
    ["not created", ["全部套用"], { error: true, rolled_back: 1 }, ["套用失敗：3 項"], ["套用失敗：3 項"]],
  ])(
    "counts new questions like the strip when they are %s, and after a reload gives only a number that is sure",
    async (_case, presses, result, now, later) => {
      const items = ["One", "Two", "Three"].map((prompt) => ({ ...NEW_QUESTION, prompt }));
      const { fake, submitDecisions } = await renderReview({ requests: [exam("batch_create", { items })] });
      for (const name of presses) {
        await press(name);
        await unhurried();
      }
      await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
      const [{ type }] = decisionsOf(submitDecisions);
      const messages = [
        storedMessage(1, "user", "檢查期中考"),
        storedMessage(2, "assistant", "建議如下。", {
          toolExecutions: result === null ? [] : [written("call-1", { action: "batch_create", items }, result)],
          approvalHistory: [{ contentOffset: 5, decisions: [{ type }] }],
        }),
      ];
      act(() => fake.completeRun(messages));
      const notes = () =>
        screen.getAllByRole("listitem").map(({ textContent }) => textContent).filter((text) => /套用|採用/.test(text ?? ""));
      await waitFor(() => expect(notes()).toEqual(now));

      cleanup();
      await renderReview({ requests: [], agent: { activeRun: null, messages } });
      await screen.findByText("建議如下。");
      expect(notes()).toEqual(later);
    },
  );

  it("tells from the results which changes were carried out", async () => {
    const { fake } = await renderReview({
      requests: [update("q1", { score: 6 }), update("q2", { score: 7 }), update("q3", { score: 8 })],
    });
    await press("不採用");
    await screen.findByRole("region", { name: "第 2 題" });
    await unhurried();
    await press("全部套用");
    expect(await screen.findByText("套用中：2 項")).toBeInTheDocument();
    act(() =>
      fake.completeRun([
        storedMessage(1, "user", "檢查期中考"),
        storedMessage(2, "assistant", "建議如下。", {
          toolExecutions: [
            written("call-2", { action: "update", question_id: "q2", score: 7 }, { id: "q2" }),
            written("call-3", { action: "update", question_id: "q3", score: 8 }, { error: true, detail: "Locked" }),
          ],
          approvalHistory: [
            { contentOffset: 5, decisions: [{ type: "reject" }, { type: "approve" }, { type: "approve" }] },
          ],
        }),
      ]),
    );
    expect(await screen.findByText("已套用：第 2 題")).toBeInTheDocument();
    expect(screen.getByText("套用失敗：第 3 題")).toBeInTheDocument();
    expect(screen.getByText("未採用：1 項")).toBeInTheDocument();
    expect(screen.queryByText(/套用中/)).not.toBeInTheDocument();
  });

  it("reads the exam again when the run ends, also without a review", async () => {
    const { server, fake } = await renderReview({ requests: [], agent: { activeRun: agentRun("running") } });
    expect(await screen.findByText("Prompt q1")).toBeInTheDocument();
    server.state.questions = [examQuestion("q1", { prompt: "Rewritten" })].map((question) => ({ order: 0, ...question }));
    await screen.findByRole("button", { name: "停止" });
    act(() => fake.completeRun(fake.state.messages));
    expect(await screen.findByText("Rewritten")).toBeInTheDocument();
  });
});

describe("a comment while changes wait", () => {
  it("declines them with it, and shows it once and at the same place after a reload", async () => {
    const { fake, submitDecisions, startRun } = await renderReview({
      requests: [update("q1", { score: 6 }), update("q2", { score: 7 })],
    });
    await bar();
    say("配分先不要動");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([
      { type: "reject", message: "配分先不要動" },
      { type: "reject", message: "配分先不要動" },
    ]);
    await waitFor(() => expect(input()).toHaveValue(""));
    expect(teacherTexts()).toEqual(["檢查期中考", "配分先不要動"]);
    expect(startRun).not.toHaveBeenCalled();

    const rejected = { type: "reject" as const, message: "配分先不要動" };
    act(() =>
      fake.completeRun([
        storedMessage(1, "user", "檢查期中考"),
        storedMessage(2, "assistant", "建議如下。好，配分不動。", {
          approvalHistory: [{ contentOffset: 5, decisions: [rejected, rejected] }],
        }),
      ]),
    );
    expect(await screen.findByText("好，配分不動。")).toBeInTheDocument();
    expect(teacherTexts()).toEqual(["檢查期中考", "配分先不要動"]);
    const texts = screen.getAllByRole("article").map((article) => article.textContent);
    expect(texts).toEqual(["檢查期中考", "建議如下。", "配分先不要動", "好，配分不動。"]);
  });

  it("leaves the comment in the input when it did not go out", async () => {
    await renderReview({
      requests: [update("q1", { score: 6 })],
      submit: async () => {
        throw Object.assign(new Error("Invalid"), { status: 422 });
      },
    });
    await bar();
    say("配分先不要動");
    expect(await screen.findByText("決定沒有送出")).toBeInTheDocument();
    expect(input()).toHaveValue("配分先不要動");
    expect(teacherTexts()).toEqual(["檢查期中考"]);
    await bar();
  });

  /** The server takes the decisions, but its answer never arrives. */
  async function sayWithoutAnswer(typedMeanwhile?: string) {
    let fail = (_reason: Error) => {};
    const { fake, submitDecisions } = await renderReview({
      requests: [update("q1", { score: 6 })],
      submit: () => new Promise((_resolve, reject) => (fail = reject)),
    });
    await bar();
    say("配分先不要動");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    if (typedMeanwhile) fireEvent.change(input(), { target: { value: typedMeanwhile } });
    fake.state.activeRun = agentRun("running", { kind: "resume", lastEventSeq: 8 });
    fake.state.messages = [
      storedMessage(1, "user", "檢查期中考"),
      storedMessage(2, "assistant", "建議如下。", {
        approvalHistory: [{ contentOffset: 5, decisions: [{ type: "reject", message: "配分先不要動" }] }],
      }),
    ];
    await act(async () => fail(new TypeError("Failed to fetch")));
    expect(await screen.findByText("無法確認決定是否送出，已重新載入對話")).toBeInTheDocument();
    await waitFor(() => expect(teacherTexts()).toEqual(["檢查期中考", "配分先不要動"]));
    expect(submitDecisions).toHaveBeenCalledTimes(1);
  }

  it("leaves the input once the reloaded conversation shows that it arrived", async () => {
    await sayWithoutAnswer();
    await waitFor(() => expect(input()).toHaveValue(""));
  });

  it("does not take a text away that was changed meanwhile", async () => {
    await sayWithoutAnswer("配分先不要動，題目也是");
    await quiet();
    expect(input()).toHaveValue("配分先不要動，題目也是");
  });

  it("stays in the input with the reason when no decision could carry it", async () => {
    const items = [NEW_QUESTION, { ...NEW_QUESTION, prompt: "Explain iteration" }];
    const { submitDecisions } = await renderReview({ requests: [exam("batch_create", { items })] });
    await press("套用");
    await screen.findByText("Explain iteration");
    say("第二題太難");
    expect(await screen.findByText("先完成這些修改的決定，再送出訊息")).toBeInTheDocument();
    expect(input()).toHaveValue("第二題太難");
    expect(submitDecisions).not.toHaveBeenCalled();
  });
});

describe("getting to the changes", () => {
  it("opens the exam at the first changed question", async () => {
    await renderReview({ requests: [update("q2", { score: 6 })], path: "/agent" });
    await bar();
    expect(screen.getByRole("region", { name: "第 2 題" })).toBeInTheDocument();
  });

  it("goes to the changed question from another one", async () => {
    await renderReview({ requests: [update("q3", { score: 6 })] });
    await bar();
    expect(screen.getByRole("region", { name: "第 3 題" })).toBeInTheDocument();
  });

  it("leaves a teacher alone who is writing a message, and offers the way there", async () => {
    const { fake } = await renderReview({ requests: [], agent: { activeRun: agentRun("running") } });
    await screen.findByText("Prompt q1");
    await screen.findByRole("button", { name: "停止" });
    input().focus();
    fireEvent.change(input(), { target: { value: "Half a sentence" } });
    act(() =>
      fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [update("q2", { score: 6 })] }, 7),
    );
    const row = await screen.findByRole("button", { name: /第 2 題.*1 項修改/ });
    expect(screen.getByRole("region", { name: "第 1 題" })).toBeInTheDocument();
    fireEvent.click(row);
    await bar();
    expect(screen.getByRole("region", { name: "第 2 題" })).toBeInTheDocument();
  });

  it("offers a closed exam again with the decisions that were made", async () => {
    const { submitDecisions } = await renderReview({
      requests: [update("q1", { score: 6 }), update("q2", { score: 7 })],
    });
    await press("套用");
    // Closing awaits the editor's save barrier before the router changes panes.
    const close = screen.getByRole("button", { name: "關閉" });
    await act(async () => { fireEvent.click(close); });
    expect(close).not.toBeInTheDocument();
    const reopen = await screen.findByRole("button", { name: "檢視修改" });
    await act(async () => { fireEvent.click(reopen); });
    await bar();
    expect(within(strip()).getByRole("button", { name: "第 1 題，已決定" })).toBeInTheDocument();
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("reaches a new question with the arrow keys", async () => {
    await renderReview({ requests: [update("q3", { score: 6 }), exam("create", NEW_QUESTION)] });
    await bar();
    const third = within(strip()).getByRole("button", { name: "第 3 題，有修改" });
    third.focus();
    fireEvent.keyDown(third, { key: "ArrowRight" });
    expect(await screen.findByRole("region", { name: "新題目" })).toHaveTextContent("Explain recursion");
    expect(within(strip()).getByRole("button", { name: "新題目，有修改" })).toHaveFocus();
  });

  it("shows a change whose question is gone, which can only be declined", async () => {
    const { submitDecisions } = await renderReview({ requests: [update("gone", { score: 6 })] });
    const apply = within(await bar()).getByRole("button", { name: "套用" });
    expect(apply).toBeDisabled();
    expect(apply).toHaveAccessibleDescription("這題已經不在考卷上");
    await press("不採用");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([{ type: "reject" }]);
  });

  it("offers to load the conversation again when nobody can tell what would be decided", async () => {
    const { open, submitDecisions } = await renderReview({
      requests: [],
      agent: {
        activeRun: agentRun("awaiting_approval", {
          approvalPayload: { action_requests: [update("q1", { score: 6 })] },
        }),
      },
    });
    expect(await screen.findByText("對話載入失敗")).toBeInTheDocument();
    await quiet();
    // It has tried once by itself, and does not go on forever.
    const calls = open.mock.calls.length;
    await quiet();
    expect(open).toHaveBeenCalledTimes(calls);
    fireEvent.change(input(), { target: { value: "套用吧" } });
    expect(screen.queryByRole("button", { name: "送出" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "停止" })).toBeEnabled();
    expect(screen.queryByRole("region", { name: "決定這項修改" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "重新載入" }));
    await waitFor(() => expect(open.mock.calls.length).toBeGreaterThan(calls));
    expect(input()).toHaveValue("套用吧");
    expect(submitDecisions).not.toHaveBeenCalled();
  });

  it("opens another exam only once the text of a replaced page is saved", async () => {
    const { server, fake, open } = await renderReview({ requests: [], agent: { activeRun: agentRun("running") } });
    await screen.findByText("Prompt q1");
    await screen.findByRole("button", { name: "停止" });
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：題目" }));
    fireEvent.change(screen.getByRole("textbox", { name: "題目" }), { target: { value: "Just typed" } });
    const other = { name: "qjudge_exam", args: { action: "update", contest_id: "c2", question_id: "x1", score: 6 } };
    fake.state.activeRun = waitingRun([other]);
    const before = open.mock.calls.length;
    act(() => fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [other] }));
    await waitFor(() => expect(open.mock.calls.length).toBeGreaterThan(before));
    expect(await screen.findByRole("button", { name: "檢視修改" })).toBeInTheDocument();
    await quiet();
    expect(server.saves).toHaveLength(1);
    expect(screen.queryByText("無法開啟這場考試")).not.toBeInTheDocument();
    release();
    expect(await screen.findByText("無法開啟這場考試")).toBeInTheDocument();
    expect(server.state.questions[0].prompt).toBe("Just typed");
  });

  it("does not start while the teacher's own changes cannot be saved", async () => {
    const { server, fake, submitDecisions } = await renderReview({
      requests: [],
      agent: { activeRun: agentRun("running") },
      exam: { questions: [examQuestion("q1")] },
    });
    await screen.findByText("Prompt q1");
    server.control.refuse = { status: 400, message: "題目已鎖定" };
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：題目" }));
    fireEvent.change(screen.getByRole("textbox", { name: "題目" }), { target: { value: "Just typed" } });
    fake.state.activeRun = waitingRun([update("q1", { score: 6 })]);
    act(() =>
      fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [update("q1", { score: 6 })] }, 7),
    );
    const begin = await screen.findByRole("button", { name: "檢視修改" });
    fireEvent.click(begin);
    expect(await screen.findByText("無法檢視修改")).toBeInTheDocument();
    expect(screen.getByText("題目已鎖定")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Just typed");
    expect(screen.queryByRole("region", { name: "決定這項修改" })).not.toBeInTheDocument();

    server.control.refuse = null;
    fireEvent.click(begin);
    await bar();
    expect(server.state.questions[0].prompt).toBe("Just typed");
    expect(screen.getByText("Just typed")).toBeInTheDocument();
    expect(submitDecisions).not.toHaveBeenCalled();
  });
});

describe("a text that met another change", () => {
  const first = written("call-1", { action: "update", question_id: "q1", correct_answer: 2 }, { id: "q1" });

  /** The agent rewrites the option the teacher has just changed, and goes on working. */
  async function holdText() {
    const view = await renderReview({
      requests: [],
      agent: {
        activeRun: agentRun("running"),
        messages: [storedMessage(1, "user", "檢查期中考"), storedMessage(2, "assistant", "建議如下。", { runId: "run-1" })],
      },
    });
    await screen.findByText("Prompt q1");
    await screen.findByRole("button", { name: "停止" });
    fireEvent.click(screen.getByRole("button", { name: "編輯文字：選項 A" }));
    fireEvent.change(screen.getByRole("textbox", { name: "選項 A" }), { target: { value: "Mine" } });
    rewrite(view.server, "q1", { correct_answer: 2 });
    act(() => view.fake.stream.callbacks?.onMessageUpdate?.({ toolExecutions: [first] }));
    expect(await screen.findByText("這題在別處也改過")).toBeInTheDocument();
    act(() => (document.activeElement as HTMLElement).blur());
    return view;
  }
  const ask = ({ fake }: Awaited<ReturnType<typeof holdText>>, request: Request) =>
    act(() => fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [request] }, 7));
  /** Still there, and nothing was sent. */
  async function expectHeld({ server }: Awaited<ReturnType<typeof holdText>>) {
    await autosave();
    expect(server.saves).toEqual([]);
    expect(screen.getByRole("region", { name: "第 1 題" })).toHaveTextContent("Mine");
  }
  async function expectSaved({ server }: Awaited<ReturnType<typeof holdText>>) {
    await waitFor(() => expect(server.saves).toHaveLength(1));
    expect(server.saves[0].fields.options).toContain("Mine");
  }

  it("is not saved for a review of another question, but when the teacher goes there", async () => {
    const view = await holdText();
    ask(view, update("q2", { score: 6 }));
    const row = await screen.findByRole("button", { name: /第 2 題.*1 項修改/ });
    await expectHeld(view);
    fireEvent.click(row);
    await expectSaved(view);
    expect(await screen.findByRole("region", { name: "第 2 題" })).toBeInTheDocument();
    await bar();
  });

  it("is not saved for a review of its own question, but when the teacher asks for it", async () => {
    const view = await holdText();
    ask(view, update("q1", { score: 6 }));
    const begin = await screen.findByRole("button", { name: "檢視修改" });
    await expectHeld(view);
    expect(screen.queryByRole("region", { name: "決定這項修改" })).not.toBeInTheDocument();
    fireEvent.click(begin);
    await expectSaved(view);
    await bar();
    expect(screen.getByRole("region", { name: "第 1 題" })).toHaveTextContent("Mine");
  });

  it.each([
    ["another exam", { contest_id: "c2", question_id: null }],
    ["another question", { contest_id: "c1", question_id: "q2" }],
  ])("is not saved when the agent shows %s", async (_case, target) => {
    const view = await holdText();
    const shown: ToolInfo = {
      toolCallId: "call-2",
      toolName: "show_in_workspace",
      result: JSON.stringify({ workspace: { ...target, findings: null, shown_at: "2026-12-25T01:30:00.000000+00:00" } }),
    };
    await act(async () => {
      view.fake.stream.callbacks!.onMessageUpdate!({ toolExecutions: [first, shown] });
    });
    // Start the autosave check only once the streamed offer has reached the UI.
    if (target.contest_id !== "c1") {
      await screen.findByRole("button", { name: "顯示考試" }, { timeout: 5000 });
    }
    await expectHeld(view);
    if (target.contest_id === "c1") go("第 2 題");
    else fireEvent.click(screen.getByRole("button", { name: "顯示考試" }));
    await expectSaved(view);
  });

  it("is not saved when the conversation reloads, but when the teacher sends a message", async () => {
    const view = await holdText();
    const { fake, open, startRun } = view;
    fake.state.activeRun = null;
    const before = open.mock.calls.length;
    // Without its pause, nobody can tell what this request belongs to.
    act(() => fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [update("q2", { score: 6 })] }));
    await waitFor(() => expect(open.mock.calls.length).toBeGreaterThan(before));
    expect(await screen.findByText("Mine")).toBeInTheDocument();
    await expectHeld(view);
    say("看一下");
    await expectSaved(view);
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  });

  describe("while its exam is not on screen", () => {
    /** The conversation reloads, and the exam does not arrive before `answer` is called. */
    async function reloadConversation(view: Awaited<ReturnType<typeof holdText>>, next: ChatRun | null = null) {
      const { fake, open, server } = view;
      let answer = () => {};
      const held = new Promise<void>((resolve) => (answer = resolve));
      vi.stubGlobal("fetch", async (...request: Parameters<typeof server.fetch>) => {
        await held;
        return server.fetch(...request);
      });
      fake.state.activeRun = next;
      const before = open.mock.calls.length;
      act(() => fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [update("q2", { score: 6 })] }));
      await waitFor(() => expect(open.mock.calls.length).toBeGreaterThan(before));
      await screen.findByText("建議如下。");
      await quiet();
      expect(screen.queryByText("Mine")).not.toBeInTheDocument();
      return () => act(async () => answer());
    }

    /** Not the one of a message, which is outside the page. */
    const closeButton = () => within(screen.getByRole("main")).queryByRole("button", { name: "關閉" });
    const departures: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
      [
        "closes the exam",
        async () => fireEvent.click(closeButton()!),
        () => waitFor(() => expect(closeButton()).not.toBeInTheDocument()),
      ],
      [
        "leaves for the classrooms",
        async () => {
          fireEvent.keyDown(screen.getByRole("button", { name: "選單" }), { key: "Enter" });
          fireEvent.click(await screen.findByRole("menuitem", { name: "回到教室" }));
        },
        () => screen.findByText("Another page"),
      ],
    ];

    it("stays when a review of another exam arrives", async () => {
      const view = await holdText();
      const other = { name: "qjudge_exam", args: { action: "update", contest_id: "c2", question_id: "x1", score: 6 } };
      const answer = await reloadConversation(view, waitingRun([other]));
      expect(await screen.findByRole("button", { name: "檢視修改" })).toBeInTheDocument();
      await answer();
      expect(await screen.findByText("Mine")).toBeInTheDocument();
      await expectHeld(view);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "檢視修改" }));
      await expectSaved(view);
      expect(await screen.findByText("無法開啟這場考試")).toBeInTheDocument();
    });

    it.each(departures)("is saved when the teacher %s", async (_case, depart, arrived) => {
      const view = await holdText();
      const answer = await reloadConversation(view);
      await depart();
      await quiet();
      expect(closeButton()).toBeInTheDocument();
      expect(view.server.saves).toEqual([]);
      await answer();
      await expectSaved(view);
      await arrived();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it.each(departures)("is asked about when the exam cannot be loaded and the teacher %s", async (_case, depart, arrived) => {
      const view = await holdText();
      const answer = await reloadConversation(view);
      view.server.control.offline = true;
      await answer();
      await screen.findByText("無法開啟這場考試");

      await depart();
      let dialog = await screen.findByRole("alertdialog");
      expect(dialog).toHaveTextContent("這題有未儲存的變更");
      fireEvent.click(within(dialog).getByRole("button", { name: "繼續編輯" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(closeButton()).toBeInTheDocument();

      await depart();
      dialog = await screen.findByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "捨棄變更" }));
      await arrived();
      expect(view.server.saves).toEqual([]);
    });

    it("comes back when the teacher stays and the exam can be loaded again", async () => {
      const view = await holdText();
      const answer = await reloadConversation(view);
      view.server.control.offline = true;
      await answer();
      await screen.findByText("無法開啟這場考試");
      fireEvent.click(closeButton()!);
      const dialog = await screen.findByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "繼續編輯" }));
      view.server.control.offline = false;
      fireEvent.click(await screen.findByRole("button", { name: "重新載入" }));
      expect(await screen.findByText("Mine")).toBeInTheDocument();
      await expectHeld(view);
    });
  });

  it("does not keep a review from starting once its question is gone", async () => {
    const view = await holdText();
    view.server.state.questions = view.server.state.questions.filter(({ id }) => id !== "q1");
    const second = written("call-2", { action: "delete", question_id: "q1" }, { deleted: true });
    act(() => view.fake.stream.callbacks?.onMessageUpdate?.({ toolExecutions: [first, second] }));
    expect(await screen.findByText("變更沒有儲存")).toBeInTheDocument();
    expect(screen.getByText("這題已經不在考卷上")).toBeInTheDocument();
    act(() =>
      view.fake.stream.callbacks?.onAwaitingApproval?.(
        { actionRequests: [update("q1", { score: 6 }), update("q2", { score: 6 })] },
        7,
      ),
    );
    await bar();
    expect(view.server.saves).toEqual([]);
  });
});

describe("what only the card can show", () => {
  const mixed = [
    { name: "qjudge_grading", args: { action: "batch_grade", contest_id: "c1" } },
    update("q1", { score: 2.5, existing_grades_action: "regrade" }),
  ];

  it("sends one decision each and says what could not be carried out", async () => {
    const submitRunApproval = vi.fn();
    const { submitDecisions } = await renderReview({ requests: mixed, agent: { base: { submitRunApproval } } });
    fireEvent.change(await screen.findByRole("textbox", { name: "訊息" }), { target: { value: "順便看第二題" } });
    fireEvent.click(await screen.findByRole("button", { name: "確認執行" }));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions).toHaveBeenCalledWith("run-1", [{ type: "approve" }, { type: "reject" }], 7);
    expect(submitRunApproval).not.toHaveBeenCalled();
    expect(await screen.findByText("無法執行：清單中的第 2 項")).toBeInTheDocument();
    expect(input()).toHaveValue("順便看第二題");
    expect(screen.queryByRole("region", { name: "決定這項修改" })).not.toBeInTheDocument();
  });

  it("rejects every request", async () => {
    const { submitDecisions } = await renderReview({ requests: mixed });
    fireEvent.click(await screen.findByRole("button", { name: "取消" }));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(decisionsOf(submitDecisions)).toEqual([{ type: "reject" }, { type: "reject" }]);
  });
});

import { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { userEvent } from "storybook/test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CopilotApprovalDecision } from "@copilot";
import type { ChatRun, ToolInfo } from "@/core/types/chatbot.types";
import i18n from "@/i18n";
import { ToastProvider } from "@/shared/contexts";
import {
  agentRun,
  createFakeAgent,
  shownExam,
  storedMessage,
  storedTurns,
  type FakeAgentOptions,
} from "../__stories__/agentConversation.fixtures";
import { createExamServer, examQuestion, type ExamServerOptions } from "../__stories__/examServer.fixtures";
import { AgentCopilotBoundary } from "../contexts/AgentCopilotProvider";
import AgentScreen from "./AgentScreen";

vi.mock("react-i18next", async (importOriginal) => importOriginal());

beforeAll(async () => {
  await i18n.changeLanguage("zh-TW");
});

/** Stands in for the width of the window. */
let isPhone = true;
let widthListeners = new Set<() => void>();
function resizeTo(size: "phone" | "wide") {
  isPhone = size === "phone";
  act(() => widthListeners.forEach((listener) => listener()));
}

const focusAnything = HTMLElement.prototype.focus;

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn();
  isPhone = true;
  widthListeners = new Set();
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      return isPhone && query === "(max-width: 672px)";
    },
    addEventListener: (_name: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_name: string, listener: () => void) => widthListeners.delete(listener),
  }));
  // As in a browser: what is hidden cannot take the focus. jsdom lets it.
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    if (getComputedStyle(this).visibility !== "hidden") focusAnything.call(this, options);
  };
});

afterEach(() => {
  HTMLElement.prototype.focus = focusAnything;
  vi.unstubAllGlobals();
});

type Submit = (runId: string, decisions: CopilotApprovalDecision[], pauseSequence: number) => Promise<ChatRun>;

const update = (question: string, fields: Record<string, unknown>) => ({
  name: "qjudge_exam",
  args: { action: "update", contest_id: "c1", question_id: question, ...fields },
});
type Request = ReturnType<typeof update>;

const PAUSE = 7;
const waitingRun = (requests: Request[]) =>
  agentRun("awaiting_approval", {
    approvalPayload: { action_requests: requests },
    pauseSequence: PAUSE,
    lastEventSeq: PAUSE,
  });
const resumedRun = () => agentRun("running", { kind: "resume", lastEventSeq: PAUSE });

let address = "";
let goBack: () => void;
let goForward: () => void;
function Browser() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    address = pathname + search;
    goBack = () => navigate(-1);
    goForward = () => navigate(1);
  });
  return null;
}

interface Options {
  /** Changes that wait for the teacher. */
  requests?: Request[];
  submit?: Submit;
  /** What the agent has shown in its last reply. */
  shown?: ToolInfo;
  exam?: ExamServerOptions;
  agent?: FakeAgentOptions;
  path?: string;
}

const WITH_EXAM = "/agent?exam=c1&question=q1";

async function renderScreen({ requests, submit, shown, exam, agent, path = "/agent" }: Options = {}) {
  const server = createExamServer({ questions: ["q1", "q2", "q3"].map((id) => examQuestion(id)), ...exam });
  vi.stubGlobal("fetch", server.fetch);
  const submitDecisions = vi.fn<Submit>(submit ?? (async () => resumedRun()));
  const startRun = vi.fn(async () => agentRun("running"));
  const fake = createFakeAgent({
    messages: [
      storedMessage(1, "user", "檢查期中考"),
      storedMessage(2, "assistant", "看完了", shown && { toolExecutions: [shown] }),
    ],
    activeRun: requests ? waitingRun(requests) : null,
    ...agent,
    agent: { submitDecisions, ...agent?.agent },
    base: { startRun, ...agent?.base },
  });
  const { container } = render(
    <MemoryRouter initialEntries={[path]}>
      <Browser />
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
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText("載入中")).not.toBeInTheDocument());
  await settle();
  return { container, server, fake, submitDecisions, startRun };
}

/** Long enough for everything that needs no timer. */
const settle = (duration = 50) => act(() => new Promise((resolve) => setTimeout(resolve, duration)));
/** Lets the moment pass in which a click still belongs to the question before. */
async function unhurried() {
  await act(async () => {});
  await settle(450);
}

// Roles are only found in what is on screen; labels in both panes.
const conversation = () => screen.getByLabelText("對話");
const input = () => screen.getByLabelText<HTMLTextAreaElement>("訊息");
const examPane = () => screen.queryByLabelText("考試");

function expectConversation() {
  expect(conversation()).toBeVisible();
  expect(input()).toBeVisible();
  if (examPane()) expect(examPane()).not.toBeVisible();
}
function expectWorkspace() {
  expect(examPane()).toBeVisible();
  expect(conversation()).not.toBeVisible();
  expect(input()).not.toBeVisible();
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const back = () => screen.queryByRole("button", { name: /^回到對話/ });
const wayToExam = () => screen.queryByRole("button", { name: "顯示期中考" });
const question = (name: string) => screen.getByRole("region", { name });
const strip = () => screen.getByRole("navigation", { name: "題目" });
const row = (name: RegExp) => screen.findByRole("button", { name });
const bar = () => screen.findByRole("region", { name: "決定這項修改" });
const press = async (name: string) => {
  const control = within(await bar()).getByRole("button", { name });
  control.focus();
  fireEvent.click(control);
};
/** A tap or a click: the control has the focus by then. */
function choose(control: HTMLElement) {
  control.focus();
  fireEvent.click(control);
}
function editPrompt(value: string) {
  fireEvent.click(button("編輯文字：題目"));
  const box = screen.getByRole("textbox", { name: "題目" });
  fireEvent.change(box, { target: { value } });
  return box;
}

describe("one pane at a time", () => {
  it("shows the conversation while no exam is open", async () => {
    await renderScreen();
    expectConversation();
    expect(back()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^顯示/ })).not.toBeInTheDocument();
  });

  it("starts in the conversation when the link names an exam without a question", async () => {
    await renderScreen({ path: "/agent?exam=c1" });
    expectConversation();
    choose(wayToExam()!);
    expectWorkspace();
    expect(question("第 1 題")).toBeVisible();
  });

  it("shows the exam in the address, with the way back in the place of closing", async () => {
    await renderScreen({ path: WITH_EXAM });
    expectWorkspace();
    expect(question("第 1 題")).toBeVisible();
    expect(screen.queryByRole("button", { name: "關閉" })).not.toBeInTheDocument();
    // First in the bar, before the name of the exam and the numbers.
    const [first] = within(examPane()!).getAllByRole("button");
    expect(first).toBe(back());
    expect(screen.getByRole("link", { name: "期中考" })).toBeVisible();
    expect(within(strip()).getAllByRole("button")).toHaveLength(3);
  });

  it("goes back to the conversation and to the exam again, which stays open at its question", async () => {
    await renderScreen({ path: "/agent?exam=c1&question=q2" });
    const pane = examPane();
    fireEvent.click(back()!);
    expectConversation();
    expect(address).toBe("/agent?exam=c1&question=q2");
    choose(wayToExam()!);
    expectWorkspace();
    expect(examPane()).toBe(pane);
    expect(question("第 2 題")).toHaveFocus();
  });

  it("offers a way to an exam that cannot be opened as well", async () => {
    await renderScreen({ path: "/agent?exam=missing" });
    expectConversation();
    fireEvent.click(button("顯示考試"));
    expectWorkspace();
    expect(screen.getByText("無法開啟這場考試")).toBeVisible();
    fireEvent.click(back()!);
    fireEvent.click(button("顯示考試"));
    expect(screen.getByText("無法開啟這場考試")).toBeVisible();
  });

  it("keeps the hidden pane out of reach, live regions included", async () => {
    await renderScreen({ requests: [update("q1", { score: 6 })], path: WITH_EXAM });
    await bar();
    const sayingWorkspace = screen.getAllByRole("status");
    sayingWorkspace.forEach((status) => expect(examPane()).toContainElement(status));
    act(() => input().focus());
    expect(input()).not.toHaveFocus();

    fireEvent.click(back()!);
    screen.getAllByRole("status").forEach((status) => expect(examPane()).not.toContainElement(status));
    expect(screen.queryByRole("region", { name: "決定這項修改" })).not.toBeInTheDocument();
  });

  it("keeps what is typed in both panes, and the place in the conversation", async () => {
    await renderScreen({ exam: { contest: { has_exam_attempts: true } }, path: WITH_EXAM });
    const box = editPrompt("Half a question");
    fireEvent.click(back()!);
    fireEvent.change(input(), { target: { value: "Half a sentence" } });
    conversation().scrollTop = 120;
    const message = input();
    choose(button("顯示期中考，需要處理"));
    expect(screen.getByRole("textbox", { name: "題目" })).toBe(box);
    expect(box).toHaveValue("Half a question");
    fireEvent.click(back()!);
    expect(input()).toBe(message);
    expect(message).toHaveValue("Half a sentence");
    expect(conversation().scrollTop).toBe(120);
  });

  it("puts the focus back where the teacher left the conversation", async () => {
    await renderScreen({ requests: [update("q2", { score: 6 })] });
    const change = await row(/第 2 題.*1 項修改/);
    choose(change);
    fireEvent.click(back()!);
    expect(change).toHaveFocus();
  });

  it("puts the focus into the conversation when there is no such place", async () => {
    await renderScreen({ path: WITH_EXAM });
    fireEvent.click(back()!);
    expect(conversation()).toHaveFocus();
  });
});

describe("what the teacher asks for", () => {
  it("leads from the row of a change to its question", async () => {
    await renderScreen({ requests: [update("q2", { score: 6, explanation: "Better" })] });
    expectConversation();
    const change = await row(/第 2 題.*2 項修改/);
    expect(screen.getAllByRole("button", { name: /2 項修改/ })).toHaveLength(1);
    choose(change);
    expectWorkspace();
    expect(question("第 2 題")).toHaveFocus();
    expect(within(await bar()).getByText("2 項修改")).toBeVisible();
  });

  it.each([
    ["the open question", "q1", "/agent?exam=c1&question=q1"],
    ["another question", "q2", "/agent?exam=c1&question=q2"],
  ])("leads from a finding to its field in %s", async (_case, id, target) => {
    await renderScreen({ shown: shownExam("a", { findings: [[id, "score", "配分偏高"]] }), path: WITH_EXAM });
    fireEvent.click(back()!);
    choose(await row(/配分偏高/));
    await waitFor(expectWorkspace);
    await waitFor(() => expect(address).toBe(target));
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "配分" })).toHaveFocus());
  });

  it("opens an exam the agent has shown, and moves the focus on once its question is there", async () => {
    await renderScreen({ shown: shownExam("a", { questionId: "q2" }) });
    choose(button("顯示考試"));
    await screen.findByRole("region", { name: "第 2 題" });
    expectWorkspace();
    await waitFor(() => expect(question("第 2 題")).toHaveFocus());
  });

  it("puts the focus on the question of another exam, not on the one before", async () => {
    const { server } = await renderScreen({
      shown: shownExam("a", { examId: "c2", questionId: "q3" }),
      path: WITH_EXAM,
    });
    const other = createExamServer({
      contest: { id: "c2" },
      questions: ["q3", "q4"].map((id) => examQuestion(id)),
    });
    vi.stubGlobal("fetch", (...request: Parameters<typeof fetch>) =>
      (String(request[0]).includes("/c2/") ? other : server).fetch(...request),
    );
    fireEvent.click(back()!);
    choose(button("顯示考試"));
    await waitFor(() => expect(address).toBe("/agent?exam=c2&question=q3"));
    expectWorkspace();
    await waitFor(() => expect(question("第 1 題")).toHaveFocus());
    expect(screen.getByText("Prompt q3")).toBeVisible();
  });

  it("does not come back for a question that was slow to open", async () => {
    const { server } = await renderScreen({ path: WITH_EXAM });
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    editPrompt("Just typed");
    choose(within(strip()).getByRole("button", { name: "第 2 題" }));
    fireEvent.click(back()!);
    await act(async () => release());
    await waitFor(() => expect(address).toBe("/agent?exam=c1&question=q2"));
    expectConversation();
    expect(conversation()).toHaveFocus();
  });

  it("does not interrupt a teacher who began to type before the way was free", async () => {
    const { server } = await renderScreen({
      shown: shownExam("a", { findings: [["q2", "score", "配分偏高"]] }),
      path: WITH_EXAM,
    });
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    editPrompt("Just typed");
    fireEvent.click(back()!);
    choose(await row(/配分偏高/));
    act(() => input().focus());
    await act(async () => release());
    await waitFor(() => expect(address).toBe("/agent?exam=c1&question=q2"));
    await settle();
    expectConversation();
    expect(input()).toHaveFocus();
  });

  it("shows by a sign that rows lead elsewhere, only where the exam is not beside them", async () => {
    await renderScreen({
      requests: [update("q2", { score: 6 })],
      shown: shownExam("a", { findings: [["q1", "score", "配分偏高"]] }),
    });
    const rows = [await row(/第 2 題.*1 項修改/), await row(/配分偏高/)];
    rows.forEach((item) => expect(item.querySelectorAll("svg")).toHaveLength(1));
    resizeTo("wide");
    rows.forEach((item) => expect(item.querySelector("svg")).toBeNull());
  });

  it("starts a review that waited for it", async () => {
    const { fake } = await renderScreen({ agent: { activeRun: agentRun("running") }, path: WITH_EXAM });
    const box = editPrompt("Prompt q1");
    act(() => box.focus());
    act(() => fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [update("q1", { score: 6 })] }, PAUSE));
    await settle();
    fireEvent.click(back()!);
    choose(button("檢視修改"));
    expectWorkspace();
    await bar();
  });

  it("goes to the text that keeps the teacher from leaving", async () => {
    await renderScreen({
      exam: { contest: { has_exam_attempts: true } },
      shown: shownExam("a", { examId: "c2" }),
      path: WITH_EXAM,
    });
    editPrompt("Unsaved");
    fireEvent.click(back()!);
    fireEvent.keyDown(button("選單"), { key: "Enter" });
    fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "回到教室" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "繼續編輯" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expectWorkspace();
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Unsaved");
  });

  it("keeps the focus on the field when the text before it is dropped", async () => {
    await renderScreen({
      exam: { contest: { has_exam_attempts: true } },
      shown: shownExam("a", { findings: [["q2", "score", "配分偏高"]] }),
      path: WITH_EXAM,
    });
    editPrompt("Unsaved");
    fireEvent.click(back()!);
    choose(await row(/配分偏高/));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "捨棄變更" }));
    await screen.findByRole("region", { name: "第 2 題" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await settle();
    expect(screen.getByRole("spinbutton", { name: "配分" })).toHaveFocus();
  });
});

describe("what the assistant does by itself", () => {
  it("shows an exam as a button and leaves the teacher in the conversation", async () => {
    const { fake } = await renderScreen();
    fireEvent.change(input(), { target: { value: "看期中考" } });
    fireEvent.click(button("送出"));
    await screen.findByRole("button", { name: "停止" });
    await waitFor(() => expect(input()).toHaveValue(""));
    act(() => input().focus());
    await act(async () =>
      fake.stream.callbacks?.onMessageUpdate?.({ toolExecutions: [shownExam("a", { questionId: "q2" })] }),
    );
    await waitFor(() => expect(address).toBe("/agent?exam=c1&question=q2"));
    await settle();
    expectConversation();
    expect(input()).toHaveFocus();
    choose(button("顯示考試"));
    expectWorkspace();
    expect(question("第 2 題")).toHaveFocus();
  });

  it("shows a change as a row and leaves the teacher in the conversation", async () => {
    const { fake } = await renderScreen({ agent: { activeRun: agentRun("running") } });
    await screen.findByRole("button", { name: "停止" });
    act(() => fake.stream.callbacks?.onAwaitingApproval?.({ actionRequests: [update("q3", { score: 6 })] }, PAUSE));
    expect(await row(/第 3 題.*1 項修改/)).toBeVisible();
    await settle();
    expect(address).toBe("/agent?exam=c1&question=q3");
    expectConversation();
  });

  it("does not show the exam because an earlier one was looked at", async () => {
    await renderScreen({ path: WITH_EXAM, requests: [update("q1", { score: 6 })] });
    fireEvent.click(back()!);
    choose(wayToExam()!);
    expectWorkspace();
    resizeTo("wide");
    fireEvent.click(button("關閉"));
    await waitFor(() => expect(examPane()).not.toBeInTheDocument());
    resizeTo("phone");
    expectConversation();
  });
});

describe("after a decision", () => {
  const two = [update("q1", { score: 6 }), update("q2", { score: 7 })];

  it("goes on to the next question, and to the input after the last", async () => {
    const { submitDecisions } = await renderScreen({ requests: two, path: WITH_EXAM });
    await press("套用");
    expect(await screen.findByRole("region", { name: "第 2 題" })).toHaveFocus();
    expectWorkspace();
    await unhurried();
    await press("不採用");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(input()).toHaveFocus());
    expectConversation();
  });

  it("goes to the input with two panes as well", async () => {
    isPhone = false;
    const { submitDecisions } = await renderScreen({ requests: [two[0]], path: WITH_EXAM });
    await press("不採用");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(input()).toHaveFocus());
  });

  it("stays at the question when the decisions were refused", async () => {
    await renderScreen({
      requests: [two[0]],
      submit: () => Promise.reject(Object.assign(new Error("Invalid"), { status: 422 })),
      path: WITH_EXAM,
    });
    await press("套用");
    expect(await screen.findByText("決定沒有送出")).toBeVisible();
    expectWorkspace();
    expect(question("第 1 題")).toHaveFocus();
  });

  /** Decides, and lets the test act before the server answers. */
  async function decideSlowly(answer: () => Promise<ChatRun>, meanwhile: () => void) {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await renderScreen({ requests: [two[0]], submit: () => held.then(answer), path: WITH_EXAM });
    await press("套用");
    await settle();
    meanwhile();
    release();
    await settle();
  }

  it("leaves a teacher alone who went to another question meanwhile", async () => {
    await decideSlowly(async () => resumedRun(), () => choose(within(strip()).getByRole("button", { name: "第 3 題" })));
    expectWorkspace();
    expect(within(strip()).getByRole("button", { name: "第 3 題" })).toHaveFocus();
  });

  it("leaves a teacher alone who went back to the conversation meanwhile", async () => {
    await decideSlowly(async () => resumedRun(), () => fireEvent.click(back()!));
    expectConversation();
    expect(conversation()).toHaveFocus();
  });

  it("tells in the conversation that the decisions were refused, and does not take the teacher away", async () => {
    await decideSlowly(
      () => Promise.reject(Object.assign(new Error("Invalid"), { status: 422 })),
      () => fireEvent.click(back()!),
    );
    expect(screen.getByText("決定沒有送出")).toBeVisible();
    expectConversation();
    expect(conversation()).toHaveFocus();
  });

  it("goes to the input when another device has decided", async () => {
    const { fake } = await renderScreen({
      requests: [two[0]],
      submit: async () => {
        fake.state.activeRun = null;
        throw Object.assign(new Error("Conflict"), { status: 409, code: "RUN_STATE_CONFLICT" });
      },
      path: WITH_EXAM,
    });
    const before = input();
    await press("套用");
    expect(await screen.findByText("已在其他裝置決定")).toBeVisible();
    await waitFor(() => expect(before).not.toBeInTheDocument());
    await waitFor(() => expect(input()).toHaveFocus());
    expectConversation();
  });

  it("does not send a draft with a second press when another device has decided", async () => {
    const { fake, startRun } = await renderScreen({
      requests: [two[0]],
      submit: async () => {
        fake.state.activeRun = null;
        throw Object.assign(new Error("Conflict"), { status: 409, code: "RUN_STATE_CONFLICT" });
      },
      path: WITH_EXAM,
    });
    const before = input();
    const draft = "Half a sentence";
    fireEvent.change(before, { target: { value: draft } });
    // Keep the second tap in the same gesture regardless of how long rendering takes.
    const tap = performance.now();
    const clock = vi.spyOn(performance, "now").mockReturnValue(tap);
    try {
      await press("套用");
      await waitFor(() => expect(before).not.toBeInTheDocument());
      await waitFor(() => expect(input()).toHaveFocus());
      fireEvent.click(button("送出"));
      fireEvent.keyDown(input(), { key: "Enter" });
      await act(async () => {});
      expect(startRun).not.toHaveBeenCalled();
      expect(input()).toHaveValue(draft);

      // A deliberate later press must still be able to send that draft.
      clock.mockReturnValue(tap + 1000);
      await act(async () => {
        fireEvent.click(button("送出"));
      });
      await waitFor(() => expect(input()).toHaveValue(""));
      expect(startRun).toHaveBeenCalledTimes(1);
      expect(startRun).toHaveBeenCalledWith(expect.anything(), draft, expect.anything());
    } finally {
      clock.mockRestore();
    }
  });

  const card = { name: "qjudge_exam", args: { action: "import_from_bank", contest_id: "c1", question_id: "b1" } };

  it("goes to the input after the card in the conversation", async () => {
    isPhone = false;
    const { submitDecisions } = await renderScreen({ requests: [card] });
    choose(button("確認執行"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(input()).toHaveFocus());
  });

  it("goes to the input after the card where a press focuses what is around the button", async () => {
    const { submitDecisions } = await renderScreen({ requests: [card] });
    // Safari does not focus a button.
    act(() => conversation().focus());
    fireEvent.click(button("確認執行"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(input()).toHaveFocus());
  });

  it("takes a message at once when the input had the focus all along", async () => {
    const { submitDecisions } = await renderScreen({ requests: [card] });
    fireEvent.change(input(), { target: { value: "Next" } });
    act(() => input().focus());
    fireEvent.click(button("確認執行"));
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    await settle();
    fireEvent.click(button("送出"));
    await settle();
    expect(input()).toHaveValue("");
  });

  it("leaves a teacher alone who went elsewhere after the card", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await renderScreen({ requests: [card], submit: () => held.then(resumedRun) });
    act(() => conversation().focus());
    fireEvent.click(button("確認執行"));
    act(() => button("選單").focus());
    release();
    await settle();
    expect(button("選單")).toHaveFocus();
  });

  it.each<[string, "phone" | "wide", () => void]>([
    ["a tap", "phone", () => fireEvent.click(button("送出"))],
    ["Enter", "phone", () => fireEvent.keyDown(input(), { key: "Enter" })],
    ["Enter beside the exam", "wide", () => fireEvent.keyDown(input(), { key: "Enter" })],
  ])("does not send a draft with %s that was meant for the last decision", async (_case, size, press_) => {
    isPhone = size === "phone";
    await renderScreen({ requests: [two[0]], path: WITH_EXAM });
    fireEvent.change(input(), { target: { value: "Half a sentence" } });
    await press("套用");
    await waitFor(() => expect(input()).toHaveFocus());
    press_();
    await settle();
    expect(input()).toHaveValue("Half a sentence");
    await unhurried();
    press_();
    await waitFor(() => expect(input()).toHaveValue(""));
  });
});

describe("a message for the teacher in the other pane", () => {
  it("tells in the conversation that a change was not saved", async () => {
    const { server } = await renderScreen({ path: WITH_EXAM });
    server.control.refuse = { status: 400, message: "題目已鎖定" };
    editPrompt("Just typed");
    fireEvent.click(back()!);
    await settle(1200);
    expect(screen.getByText("題目已鎖定")).toBeVisible();
    expectConversation();
  });

  /** The way to the exam, which tells as long as text there needs the teacher. */
  const examName = () => screen.getByRole("button", { name: /^顯示期中考/ }).getAttribute("aria-label");
  const MARKED = "顯示期中考，需要處理";

  it("marks the way to the exam while its text was refused, and no longer than that", async () => {
    const { server } = await renderScreen({ path: WITH_EXAM });
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    server.control.refuse = { status: 400, message: "題目已鎖定" };
    editPrompt("Just typed");
    fireEvent.click(back()!);
    // Waiting for the autosave, and during it.
    expect(examName()).toBe("顯示期中考");
    await settle(1200);
    expect(server.saves).toHaveLength(1);
    expect(examName()).toBe("顯示期中考");
    await act(async () => release());
    await waitFor(() => expect(screen.getByText("題目已鎖定")).toBeVisible());
    await waitFor(() => expect(screen.queryByText("題目已鎖定")).not.toBeInTheDocument(), { timeout: 5000 });
    expect(examName()).toBe(MARKED);

    server.control.refuse = null;
    choose(screen.getByRole("button", { name: MARKED }));
    fireEvent.change(screen.getByRole("textbox", { name: "題目" }), { target: { value: "Typed again" } });
    await settle(1200);
    fireEvent.click(back()!);
    expect(examName()).toBe("顯示期中考");
    expect(server.saves).toHaveLength(2);
  }, 15_000);

  it("marks the way to the exam when its text met another change", async () => {
    const { fake, server } = await renderScreen({ agent: { activeRun: agentRun("running") }, path: WITH_EXAM });
    await screen.findByText("Prompt q1");
    const box = editPrompt("Mine");
    act(() => box.focus());
    fireEvent.click(back()!);
    server.state.questions = server.state.questions.map((stored) =>
      stored.id === "q1" ? { ...stored, prompt: "Theirs", updated_at: "2026-12-25T05:00:00Z" } : stored,
    );
    act(() => fake.completeRun(fake.state.messages));
    await waitFor(() => expect(examName()).toBe(MARKED));
    expect(server.saves).toEqual([]);
  });

  it("marks the way to an answered exam until the teacher has saved the text", async () => {
    const { server } = await renderScreen({ exam: { contest: { has_exam_attempts: true } }, path: WITH_EXAM });
    editPrompt("Half a question");
    fireEvent.click(back()!);
    expect(examName()).toBe(MARKED);
    choose(screen.getByRole("button", { name: MARKED }));
    fireEvent.click(button("儲存變更"));
    await waitFor(() => expect(server.saves).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: "儲存變更" })).not.toBeInTheDocument());
    fireEvent.click(back()!);
    expect(examName()).toBe("顯示期中考");
  });

  it("marks the way back when the assistant asks something", async () => {
    const { fake } = await renderScreen({ agent: { activeRun: agentRun("running") }, path: WITH_EXAM });
    expect(back()).toHaveAccessibleName("回到對話");
    act(() => fake.stream.callbacks?.onAwaitingUserAnswer?.({ question: "哪一份？", input_type: "text" }));
    await waitFor(() => expect(back()).toHaveAccessibleName("回到對話，需要處理"));
    expectWorkspace();
  });

  it("marks the way back when the run fails", async () => {
    const { fake } = await renderScreen({ agent: { activeRun: agentRun("running") }, path: WITH_EXAM });
    await waitFor(() => expect(fake.stream.callbacks).not.toBeNull());
    await settle();
    act(() => fake.failRun());
    await waitFor(() => expect(back()).toHaveAccessibleName("回到對話，需要處理"));
  });
});

describe("the browser's history", () => {
  it("closes the exam with Back, and shows it again with Forward", async () => {
    await renderScreen({ shown: shownExam("a", { questionId: "q2" }) });
    choose(button("顯示考試"));
    await screen.findByRole("region", { name: "第 2 題" });
    await act(async () => goBack());
    await waitFor(() => expect(address).toBe("/agent"));
    expectConversation();
    expect(examPane()).not.toBeInTheDocument();
    await act(async () => goForward());
    await screen.findByRole("region", { name: "第 2 題" });
    expectWorkspace();
  });
});

describe("another width", () => {
  it("shows the pane in which the teacher types, and keeps the text and the focus", async () => {
    isPhone = false;
    await renderScreen({ exam: { contest: { has_exam_attempts: true } }, path: "/agent?exam=c1&question=q2" });
    const box = editPrompt("Half a question");
    act(() => box.focus());
    resizeTo("phone");
    expectWorkspace();
    expect(box).toHaveFocus();
    resizeTo("wide");
    expect(conversation()).toBeVisible();
    expect(examPane()).toBeVisible();
    expect(box).toHaveFocus();
    expect(box).toHaveValue("Half a question");

    act(() => input().focus());
    fireEvent.change(input(), { target: { value: "Half a sentence" } });
    resizeTo("phone");
    expectConversation();
    expect(input()).toHaveFocus();
    expect(input()).toHaveValue("Half a sentence");
    expect(address).toBe("/agent?exam=c1&question=q2");
  });

  it("keeps the focus on the control that turns from going back into closing", async () => {
    await renderScreen({ path: WITH_EXAM });
    act(() => back()!.focus());
    resizeTo("wide");
    expect(button("關閉")).toHaveFocus();
    resizeTo("phone");
    expect(back()).toHaveFocus();
  });

  it("has no second way to the exam beside it", async () => {
    isPhone = false;
    await renderScreen({ shown: shownExam("a"), path: WITH_EXAM });
    expect(back()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^顯示/ })).not.toBeInTheDocument();
  });
});

describe("when the conversation is loaded again", () => {
  /** Another device started over, which the page finds out on scrolling up. */
  async function renderRestarted() {
    const { fake } = await renderScreen({ agent: { messages: storedTurns(51, 100) }, path: WITH_EXAM });
    fake.state.sessionId = "agent-2";
    fake.state.messages = [];
    const before = input();
    return async () => {
      conversation().scrollTop = 0;
      fireEvent.scroll(conversation());
      await waitFor(() => expect(before).not.toBeInTheDocument());
      await settle();
    };
  }

  it("keeps the teacher in the conversation", async () => {
    const reload = await renderRestarted();
    fireEvent.click(back()!);
    await reload();
    expectConversation();
  });

  it("keeps the teacher in the workspace", async () => {
    const reload = await renderRestarted();
    await reload();
    expectWorkspace();
  });
});

describe.each(["phone", "wide"] as const)("with the keyboard alone, %s", (size) => {
  /** Tab until it is there, as many times as it takes to go around once. */
  async function tabTo(target: () => HTMLElement, shift = false) {
    for (let presses = 0; presses < 60; presses += 1) {
      await userEvent.tab({ shift });
      expect(document.activeElement).toBeVisible();
      if (document.activeElement === target()) return;
    }
    throw new Error("Tab never got there");
  }
  const enter = () => userEvent.keyboard("{Enter}");
  const inBar = (name: string) => () => within(question("決定這項修改")).getByRole("button", { name });

  it("goes from the input over a finding, a field, skipping and applying back to the input", async () => {
    isPhone = size === "phone";
    const { submitDecisions } = await renderScreen({
      requests: [update("q1", { score: 6, explanation: "Better" }), update("q2", { score: 7 })],
      shown: shownExam("a", { findings: [["q1", "score", "配分偏高"]] }),
    });
    const finding = await row(/配分偏高/);
    await row(/第 2 題.*1 項修改/);

    act(() => input().focus());
    await tabTo(() => finding, true);
    await enter();
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "配分" })).toHaveFocus());
    await tabTo(() => button("略過詳解"));
    await enter();
    expect(within(await bar()).getByText("1 項修改")).toBeInTheDocument();
    await tabTo(inBar("套用"));
    await enter();
    await waitFor(() => expect(question("第 2 題")).toHaveFocus());
    await unhurried();
    await tabTo(inBar("套用"));
    await enter();
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(input()).toHaveFocus());
    expect(input()).toBeVisible();
    expect(submitDecisions.mock.calls[0][1]).toEqual([
      { type: "edit", args: { action: "update", contest_id: "c1", question_id: "q1", score: 6 } },
      { type: "approve" },
    ]);
  });

  it("loses nothing with Escape", async () => {
    isPhone = size === "phone";
    await renderScreen({ exam: { contest: { has_exam_attempts: true } }, path: WITH_EXAM });
    const box = editPrompt("Unsaved");
    act(() => box.focus());
    await userEvent.keyboard("{Escape}");
    expect(box).toHaveValue("Unsaved");
    expect(box).toHaveFocus();
    expect(address).toBe(WITH_EXAM);
    if (size === "phone") choose(back()!);
    act(() => input().focus());
    fireEvent.change(input(), { target: { value: "Half a sentence" } });
    await userEvent.keyboard("{Escape}");
    expect(input()).toHaveValue("Half a sentence");

    choose(button("選單"));
    fireEvent.keyDown(button("選單"), { key: "Enter" });
    fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "回到教室" }));
    fireEvent.keyDown(await screen.findByRole("alertdialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(address).toBe(WITH_EXAM);
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Unsaved");
  });
});

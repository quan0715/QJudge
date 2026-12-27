import { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolInfo } from "@/core/types/chatbot.types";
import i18n from "@/i18n";
import { ToastProvider } from "@/shared/contexts";
import {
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

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

let address = "";
function Address() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    address = pathname + search;
  });
  return null;
}

interface Options {
  exam?: ExamServerOptions;
  agent?: FakeAgentOptions;
  path?: string;
}

const paper = [
  examQuestion("q1"),
  examQuestion("q2", { prompt: "Second prompt" }),
  examQuestion("q3", { prompt: "Third prompt" }),
];

async function renderScreen({ exam, agent, path = "/agent" }: Options = {}) {
  const server = createExamServer({ questions: paper, ...exam });
  const fetch = vi.fn(server.fetch);
  vi.stubGlobal("fetch", fetch);
  const fake = createFakeAgent(agent);
  render(
    <MemoryRouter initialEntries={[path]}>
      <Address />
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
  return { server, fetch, agent: fake };
}

const input = () => screen.getByRole("textbox", { name: "訊息" });
const strip = () => screen.getByRole("navigation", { name: "題目" });
const numbers = () => within(strip()).getAllByRole("button").map((button) => button.getAttribute("aria-label"));
const shownQuestion = () => within(strip()).getByRole("button", { current: "page" });
const field = (name: string) => screen.getByRole("region", { name });
const problems = () => screen.queryByRole("list", { name: "需要處理" });
const items = () => within(screen.getByRole("list", { name: "需要處理" })).getAllByRole("button");
const showButton = () => screen.queryByRole("button", { name: "顯示考試" });
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

function editPrompt(value: string) {
  fireEvent.click(screen.getByRole("button", { name: "編輯文字：題目" }));
  const box = screen.getByRole("textbox", { name: "題目" });
  fireEvent.change(box, { target: { value } });
  return box;
}

type Agent = ReturnType<typeof createFakeAgent>;

/** Sends a message; the run it starts goes on until a test ends it. */
async function ask() {
  fireEvent.change(input(), { target: { value: "看期中考" } });
  fireEvent.click(screen.getByRole("button", { name: "送出" }));
  await screen.findByRole("button", { name: "停止" });
  await waitFor(() => expect(input()).toHaveValue(""));
}
const finishCalls = (agent: Agent, ...toolExecutions: ToolInfo[]) =>
  act(async () => agent.stream.callbacks?.onMessageUpdate?.({ toolExecutions }));

const checked = (call: ToolInfo) => ({
  messages: [
    storedMessage(1, "user", "檢查期中考"),
    storedMessage(2, "assistant", "看完了", { toolExecutions: [call] }),
  ],
});
const check = shownExam("check", {
  findings: [
    ["q2", "score", "配分偏高"],
    ["q3", "correct_answer", "兩個正解"],
  ],
});

describe("an exam the agent shows", () => {
  it("opens at its question while the empty message input keeps the focus", async () => {
    const { agent } = await renderScreen();
    await ask();
    const box = input();
    box.focus();
    expect(box).toHaveValue("");
    await finishCalls(agent, shownExam("a", { questionId: "q2" }));
    expect(await screen.findByText("Second prompt")).toBeInTheDocument();
    expect(address).toBe("/agent?exam=c1&question=q2");
    expect(input()).toBe(box);
    expect(box).toHaveFocus();
    expect(showButton()).not.toBeInTheDocument();
  });

  it("waits in the conversation while a message is being typed", async () => {
    const { agent } = await renderScreen();
    await ask();
    const box = input();
    box.focus();
    fireEvent.change(box, { target: { value: "Next message" } });
    await finishCalls(agent, shownExam("a", { questionId: "q2" }));
    await settle();
    expect(address).toBe("/agent");
    expect(box).toHaveFocus();

    fireEvent.click(showButton()!);
    expect(await screen.findByText("Second prompt")).toBeInTheDocument();
    expect(input()).toHaveValue("Next message");
  });

  it("opens also when the run ends in the same moment", async () => {
    const { agent } = await renderScreen({ agent: { messages: storedTurns(1, 2) } });
    await ask();
    const call = shownExam("a");
    await act(async () => {
      agent.stream.callbacks?.onMessageUpdate?.({ toolExecutions: [call] });
      agent.completeRun([
        ...storedTurns(1, 3),
        storedMessage(4, "assistant", "好了", { toolExecutions: [call] }),
      ]);
    });
    await waitFor(() => expect(address).toBe("/agent?exam=c1&question=q1"));
  });

  it("opens the last of several", async () => {
    const { agent } = await renderScreen();
    await ask();
    await finishCalls(agent, shownExam("a", { examId: "c2" }), shownExam("b"));
    await waitFor(() => expect(address).toBe("/agent?exam=c1&question=q1"));
  });

  it.each(["/agent", "/agent?exam=missing"])("does not replace the address %s from the history", async (path) => {
    const call = shownExam("a", { questionId: "q2" });
    const { agent } = await renderScreen({ agent: checked(call), path });
    await ask();
    // A connection that starts over repeats what is already in the message.
    await finishCalls(agent, call);
    await settle();
    expect(address).toBe(path);
  });

  it("does not open what was shown on another device before", async () => {
    const { agent } = await renderScreen({ agent: { messages: storedTurns(1, 2) } });
    await ask();
    act(() =>
      agent.completeRun([
        ...storedTurns(1, 3),
        storedMessage(4, "assistant", "已開啟", { toolExecutions: [shownExam("a")] }),
        ...storedTurns(5, 6),
      ]),
    );
    expect(await screen.findByText("回覆 6")).toBeInTheDocument();
    await settle();
    expect(address).toBe("/agent");
  });

  it.each<[string, Partial<ToolInfo>]>([
    ["a failed call", { isError: true }],
    ["a subagent's call", { parentToolCallId: "task-1" }],
  ])("does not open for %s", async (_case, extra) => {
    const { agent } = await renderScreen();
    await ask();
    await finishCalls(agent, { ...shownExam("a"), ...extra });
    await settle();
    expect(address).toBe("/agent");
  });

  it("takes the place of another exam once that is saved", async () => {
    const { server, agent } = await renderScreen({ path: "/agent?exam=c1&question=q1" });
    await ask();
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    editPrompt("Just typed");
    input().focus();
    await finishCalls(agent, shownExam("a", { examId: "c2" }));
    await waitFor(() => expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Just typed" } }]));
    expect(address).toBe("/agent?exam=c1&question=q1");
    release();
    await waitFor(() => expect(address).toBe("/agent?exam=c2"));
  });

  it.each<[string, boolean]>([
    ["students have answered", true],
    ["the server refuses it", false],
  ])("waits without a question when the open one cannot be saved: %s", async (_case, answered) => {
    const { server, agent } = await renderScreen({
      exam: { contest: { has_exam_attempts: answered } },
      path: "/agent?exam=c1&question=q1",
    });
    await ask();
    if (!answered) server.control.refuse = { status: 500, message: "Down" };
    editPrompt("Unsaved");
    input().focus();
    await finishCalls(agent, shownExam("a", { examId: "c2" }));
    await settle();
    expect(server.saves).toHaveLength(answered ? 0 : 1);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(address).toBe("/agent?exam=c1&question=q1");
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Unsaved");

    // The teacher's own click may ask.
    fireEvent.click(showButton()!);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "捨棄變更" }));
    await waitFor(() => expect(address).toBe("/agent?exam=c2"));
  });

  it.each<[string, () => HTMLElement]>([
    ["the question", () => screen.getByRole("textbox", { name: "題目" })],
    ["the message", input],
  ])("waits when typing in %s resumes during the save", async (_case, box) => {
    const { server, agent } = await renderScreen({ path: "/agent?exam=c1&question=q1" });
    await ask();
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    editPrompt("Just typed");
    input().focus();
    await finishCalls(agent, shownExam("a", { examId: "c2" }));
    await waitFor(() => expect(server.saves).toHaveLength(1));
    box().focus();
    fireEvent.change(box(), { target: { value: "Going on" } });
    release();
    await settle();
    expect(address).toBe("/agent?exam=c1&question=q1");
    expect(box()).toHaveFocus();
    expect(box()).toHaveValue("Going on");
    expect(showButton()).toBeInTheDocument();
  });

  describe("and what the teacher does", () => {
    const path = "/agent?exam=c1&question=q1";
    const departures: [string, string, () => Promise<unknown>][] = [
      ["closes the exam", "/agent", async () => fireEvent.click(screen.getByRole("button", { name: "關閉" }))],
      [
        "goes to another question",
        "/agent?exam=c1&question=q3",
        async () => fireEvent.click(within(strip()).getByRole("button", { name: "第 3 題" })),
      ],
      [
        "goes back to the classrooms",
        "/classrooms",
        async () => {
          fireEvent.keyDown(screen.getByRole("button", { name: "選單" }), { key: "Enter" });
          fireEvent.click(await screen.findByRole("menuitem", { name: "回到教室" }));
        },
      ],
    ];

    it.each(departures)("leaves the dialog alone when the teacher %s", async (_case, destination, depart) => {
      const { agent } = await renderScreen({ exam: { contest: { has_exam_attempts: true } }, path });
      await ask();
      editPrompt("Unsaved");
      input().focus();
      await depart();
      const dialog = await screen.findByRole("alertdialog");
      await finishCalls(agent, shownExam("a", { examId: "c2" }));
      await settle();
      expect(screen.getByRole("alertdialog")).toBe(dialog);
      fireEvent.click(within(dialog).getByRole("button", { name: "捨棄變更" }));
      await waitFor(() => expect(address).toBe(destination));
      await settle();
      expect(address).toBe(destination);
    });

    describe.each([
      ["before", true],
      ["after", false],
    ])("with a save that started %s the agent showed the exam", (_order, teacherFirst) => {
      it.each(departures)("lets the teacher win who %s", async (_case, destination, depart) => {
        const { server, agent } = await renderScreen({ path });
        await ask();
        let release = () => {};
        server.control.hold = new Promise((resolve) => (release = resolve));
        editPrompt("Just typed");
        input().focus();
        const showOther = () => finishCalls(agent, shownExam("a", { examId: "c2" }));
        await (teacherFirst ? depart() : showOther());
        await waitFor(() => expect(server.saves).toHaveLength(1));
        await (teacherFirst ? showOther() : depart());
        await settle();
        expect(address).toBe(path);
        release();
        await waitFor(() => expect(address).toBe(destination));
        await settle();
        expect(address).toBe(destination);
      });
    });
  });

  it("waits in the conversation while the teacher types in another exam", async () => {
    const { server, agent } = await renderScreen({ path: "/agent?exam=c1&question=q1" });
    await ask();
    const box = editPrompt("Half a sen");
    box.focus();
    await finishCalls(agent, shownExam("a", { examId: "c2" }));
    await settle();
    expect(address).toBe("/agent?exam=c1&question=q1");
    expect(box).toHaveFocus();
    expect(server.saves).toEqual([]);

    fireEvent.click(showButton()!);
    await waitFor(() => expect(address).toBe("/agent?exam=c2"));
    expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Half a sen" } }]);
    expect(showButton()).not.toBeInTheDocument();
  });

  it("can be opened again from the conversation after it was closed", async () => {
    await renderScreen({
      agent: checked(shownExam("a", { questionId: "q3", findings: [] })),
      path: "/agent?exam=c1&question=q1",
    });
    expect(showButton()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "關閉" }));
    fireEvent.click(await screen.findByRole("button", { name: "顯示考試" }));
    expect(await screen.findByText("Third prompt")).toBeInTheDocument();
  });
});

describe("the open exam shown again", () => {
  const path = "/agent?exam=c1&question=q1";

  it("is read again and moves to the question, also to a new one", async () => {
    const { server, agent } = await renderScreen({ path });
    await ask();
    server.state.questions = [
      ...server.state.questions,
      { order: 3, ...examQuestion("q4", { prompt: "Just added" }) },
    ];
    await finishCalls(agent, shownExam("a", { questionId: "q4" }));
    expect(await screen.findByText("Just added")).toBeInTheDocument();
    expect(address).toBe("/agent?exam=c1&question=q4");
  });

  it("only refreshes while the teacher types", async () => {
    const { server, agent } = await renderScreen({ path });
    await ask();
    const box = editPrompt("Prompt q1");
    box.focus();
    server.state.questions[0] = { ...server.state.questions[0], explanation: "Changed elsewhere" };
    await finishCalls(agent, shownExam("a", { questionId: "q2" }));
    expect(await screen.findByText("Changed elsewhere")).toBeInTheDocument();
    await settle();
    expect(address).toBe(path);
    expect(screen.getByRole("textbox", { name: "題目" })).toBe(box);
    expect(box).toHaveFocus();
  });

  it("only refreshes while a message is being typed", async () => {
    const { server, agent } = await renderScreen({ path });
    await ask();
    input().focus();
    fireEvent.change(input(), { target: { value: "About question 1" } });
    server.state.questions[0] = { ...server.state.questions[0], explanation: "Changed elsewhere" };
    await finishCalls(agent, shownExam("a", { questionId: "q2" }));
    expect(await screen.findByText("Changed elsewhere")).toBeInTheDocument();
    await settle();
    expect(address).toBe(path);
  });

  it("only refreshes while there are unsaved changes", async () => {
    const { agent, fetch } = await renderScreen({ exam: { contest: { has_exam_attempts: true } }, path });
    await ask();
    editPrompt("Unsaved");
    input().focus();
    const papers = () => fetch.mock.calls.filter(([url]) => String(url).endsWith("/exam-paper/")).length;
    const before = papers();
    await finishCalls(agent, shownExam("a", { questionId: "q2" }));
    await waitFor(() => expect(papers()).toBe(before + 1));
    await settle();
    expect(address).toBe(path);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Unsaved");
  });

  it("does not move a teacher who went to another question meanwhile", async () => {
    const { agent, server } = await renderScreen({ path });
    await ask();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", (async (...args: Parameters<typeof server.fetch>) => {
      await held;
      return server.fetch(...args);
    }) as typeof fetch);
    await finishCalls(agent, shownExam("a", { questionId: "q2" }));
    fireEvent.click(within(strip()).getByRole("button", { name: "第 3 題" }));
    await waitFor(() => expect(address).toBe("/agent?exam=c1&question=q3"));
    release();
    await settle();
    expect(address).toBe("/agent?exam=c1&question=q3");
  });
});

describe("findings", () => {
  const open = (options: Options = {}) =>
    renderScreen({ agent: checked(check), path: "/agent?exam=c1&question=q1", ...options });

  it("are in the conversation, on the question numbers and at the field", async () => {
    await open();
    expect(items().map((item) => item.textContent)).toEqual(["第 2 題配分偏高", "第 3 題兩個正解"]);
    expect(numbers()).toEqual(["第 1 題", "第 2 題，需要處理", "第 3 題，需要處理"]);
    fireEvent.click(within(strip()).getByRole("button", { name: /^第 3 題/ }));
    expect(await screen.findByText("Third prompt")).toBeInTheDocument();
    expect(field("選項與答案")).toHaveTextContent("兩個正解");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("stand below the last check only", async () => {
    const later = shownExam("later", { findings: [["q1", "prompt", "題意不清"]] });
    const { messages } = checked(check);
    await open({
      agent: {
        messages: [
          ...messages,
          storedMessage(3, "user", "再看一次"),
          storedMessage(4, "assistant", "剩一題", { toolExecutions: [later] }),
          storedMessage(5, "user", "打開它"),
          storedMessage(6, "assistant", "好", { toolExecutions: [shownExam("again")] }),
        ],
      },
    });
    expect(items().map((item) => item.textContent)).toEqual(["第 1 題題意不清"]);
    expect(problems()?.closest("[data-message-id]")).toHaveTextContent("剩一題");
  });

  it("include what the program checks", async () => {
    const questions = [examQuestion("q1", { correct_answer: null }), examQuestion("q2", { prompt: "New question" })];
    await open({ exam: { questions }, agent: checked(shownExam("a", { findings: [] })) });
    expect(items().map((item) => item.textContent)).toEqual(["第 1 題未設定正確答案", "第 2 題仍是預設內容"]);
    expect(numbers()).toEqual(["第 1 題，需要處理", "第 2 題，需要處理"]);
    expect(field("選項與答案")).toHaveTextContent("未設定正確答案");
  });

  it("go away once the question is saved", async () => {
    const { server } = await open({ path: "/agent?exam=c1&question=q2" });
    expect(screen.getAllByText("配分偏高")).toHaveLength(2);
    fireEvent.change(screen.getByRole("spinbutton", { name: "配分" }), { target: { value: "6" } });
    await waitFor(() => expect(server.saves).toHaveLength(1), { timeout: 2000 });
    await waitFor(() => expect(screen.queryByText("配分偏高")).not.toBeInTheDocument());
    expect(items().map((item) => item.textContent)).toEqual(["第 3 題兩個正解"]);
    expect(numbers()).toEqual(["第 1 題", "第 2 題", "第 3 題，需要處理"]);
  });

  it("are not shown for an exam that is closed", async () => {
    await open({ path: "/agent" });
    expect(problems()).not.toBeInTheDocument();
    fireEvent.click(showButton()!);
    expect(await screen.findByRole("list", { name: "需要處理" })).toBeInTheDocument();
  });

  it("come with an exam the agent has just opened", async () => {
    const { agent } = await renderScreen();
    await ask();
    await finishCalls(agent, check);
    await waitFor(() => expect(problems()).toBeInTheDocument());
    expect(items()).toHaveLength(2);
  });
});

describe("the place in the conversation", () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(1000);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const conversation = () => screen.getByRole("region", { name: "對話" });

  it("follows findings that come after the messages", async () => {
    await renderScreen({ agent: checked(check), path: "/agent?exam=c1&question=q1" });
    expect(items()).toHaveLength(2);
    expect(conversation().scrollTop).toBe(1000);
  });

  it("stays where the teacher reads earlier messages", async () => {
    await renderScreen({ agent: checked(check) });
    conversation().scrollTop = 100;
    fireEvent.scroll(conversation());
    fireEvent.click(showButton()!);
    await waitFor(() => expect(problems()).toBeInTheDocument());
    expect(conversation().scrollTop).toBe(100);
  });
});

describe("choosing a finding", () => {
  const one = (questionId: string, name: string) => checked(shownExam("a", { findings: [[questionId, name, "Problem"]] }));
  const path = "/agent?exam=c1&question=q1";
  const cases: [string, () => HTMLElement][] = [
    ["question_type", () => screen.getByRole("button", { name: "單選題" })],
    ["score", () => screen.getByRole("spinbutton", { name: "配分" })],
    ["prompt", () => screen.getByRole("button", { name: "編輯文字：題目" })],
    ["options", () => screen.getByRole("button", { name: "編輯文字：選項 A" })],
    ["correct_answer", () => screen.getByRole("radio", { name: "B 是正確答案" })],
    ["explanation", () => screen.getByRole("button", { name: "編輯文字：詳解" })],
  ];

  it.each(cases)("goes to the question and puts the focus on its %s", async (name, control) => {
    await renderScreen({ agent: one("q2", name), path });
    items()[0].focus();
    fireEvent.click(items()[0]);
    expect(await screen.findByText("Second prompt")).toBeInTheDocument();
    expect(address).toBe("/agent?exam=c1&question=q2");
    await waitFor(() => expect(control()).toHaveFocus());

    // The same item again, now that its question is open.
    items()[0].focus();
    fireEvent.click(items()[0]);
    expect(control()).toHaveFocus();
  });

  it("puts the focus on text that is already open for editing", async () => {
    await renderScreen({ agent: one("q1", "prompt"), path });
    const box = editPrompt("Prompt q1");
    items()[0].focus();
    fireEvent.click(items()[0]);
    expect(box).toHaveFocus();
  });

  it("puts the focus on the field itself when nothing in it can be edited", async () => {
    await renderScreen({ exam: { contest: { has_exam_attempts: true } }, agent: one("q1", "question_type"), path });
    fireEvent.click(items()[0]);
    expect(document.activeElement).toContainElement(screen.getByRole("button", { name: "單選題" }));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("saves the open question first, and keeps the focus from the dialog when that is dropped", async () => {
    await renderScreen({ exam: { contest: { has_exam_attempts: true } }, agent: one("q2", "score"), path });
    editPrompt("Unsaved");
    items()[0].focus();
    fireEvent.click(items()[0]);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "捨棄變更" }));
    expect(await screen.findByText("Second prompt")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await settle();
    expect(screen.getByRole("spinbutton", { name: "配分" })).toHaveFocus();
    expect(shownQuestion()).toHaveAccessibleName("第 2 題，需要處理");
  });
});

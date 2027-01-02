import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CopilotApprovalDecision } from "@copilot";
import type { ChatMessage, ChatRun, ChatRunStatus } from "@/core/types/chatbot.types";
import type { AgentSessionSnapshot } from "@/infrastructure/api/repositories/agentSession.repository";
import i18n from "@/i18n";
import { openRestartDialog } from "../__tests__/restart";
import { ActivityFixture } from "../__tests__/ActivityFixture";
import { ToastProvider } from "@/shared/contexts";
import {
  agentRun,
  createFakeAgent,
  SESSION_ID,
  storedMessage,
  storedTurns,
  type FakeAgentOptions,
} from "../__stories__/agentConversation.fixtures";
import { createExamServer } from "../__stories__/examServer.fixtures";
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

const RECONNECT = { timeout: 5000 };
const RUNNING = [storedMessage(1, "user", "檢查期中考"), storedMessage(2, "assistant", "看到一半")];
/** The same turn as the server stores it when the run is over. */
const over = (runStatus: ChatRunStatus = "completed"): ChatMessage[] => [
  RUNNING[0],
  storedMessage(2, "assistant", "看完了", { runId: "run-1", runStatus }),
];

async function renderBusy(options: FakeAgentOptions = {}, path = "/agent", beforeRun?: () => Promise<void>) {
  const server = createExamServer();
  vi.stubGlobal("fetch", server.fetch);
  const startRun = vi.fn(async (sessionId: string | number, _text: string, _options?: unknown) =>
    agentRun("running", { id: "run-9", sessionId: String(sessionId), lastEventSeq: 0 }),
  );
  const fake = createFakeAgent({
    messages: RUNNING,
    activeRun: agentRun("running"),
    ...options,
    base: { startRun, ...options.base },
  });
  const readRun = fake.transport.getActiveRun;
  if (beforeRun && readRun) {
    vi.spyOn(fake.transport, "getActiveRun").mockImplementationOnce(async (...args) => {
      await beforeRun();
      return readRun(...args);
    });
  }
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route
            path="/agent"
            element={
              <ActivityFixture>
                <AgentCopilotBoundary repository={fake.repository} transport={fake.transport} ownerKey="7">
                  <AgentScreen />
                </AgentCopilotBoundary>
              </ActivityFixture>
            }
          />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText("載入中")).not.toBeInTheDocument());
  return { server, fake, startRun };
}

type Fake = Awaited<ReturnType<typeof renderBusy>>["fake"];

/** Renders a run that is going and listened to. */
async function renderRunning(options?: FakeAgentOptions, path?: string) {
  const view = await renderBusy(options, path);
  await screen.findByRole("button", { name: "停止" });
  await waitFor(() => expect(view.fake.stream.callbacks).not.toBeNull());
  return view;
}

/** The run ends, and `next` is what the server goes on with. */
function end(fake: Fake, messages: ChatMessage[], { status = "completed", next = null }: { status?: ChatRunStatus; next?: ChatRun | null } = {}) {
  act(() => {
    fake.state.messages = messages;
    fake.state.activeRun = next;
    fake.stream.callbacks?.onRunStatus?.(status);
    fake.stream.callbacks?.onComplete?.({
      id: SESSION_ID,
      title: "",
      messages,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

const input = () => screen.getByRole("textbox", { name: "訊息" });
const sendButton = () => screen.getByRole("button", { name: "送出" });
const type = (text: string) => fireEvent.change(input(), { target: { value: text } });
const enter = () => fireEvent.keyDown(input(), { key: "Enter" });
const takeBack = () => screen.queryByRole("button", { name: "收回" });
const conversation = () => screen.getByRole("region", { name: "對話" });
const said = () =>
  within(conversation())
    .queryAllByRole("article", { name: "你" })
    .map(({ textContent }) => textContent);
/** Long enough for everything that needs no timer. */
const quiet = (duration = 50) => act(() => new Promise((resolve) => setTimeout(resolve, duration)));

async function say(text: string) {
  input().focus();
  type(text);
  await act(async () => enter());
}

async function queue(text: string) {
  await say(text);
  expect(takeBack()).toBeInTheDocument();
}

const question = agentRun("awaiting_user_answer", { questionPayload: { question: "哪一份？", input_type: "text" } });

describe("a message while the assistant is busy", () => {
  it("waits at the end of the conversation and goes out once", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    expect(said()).toEqual(["檢查期中考", "下一件事"]);
    expect(within(conversation()).getByText("等待中")).toBeInTheDocument();
    expect(input()).toHaveValue("");
    expect(input()).toHaveFocus();
    expect(startRun).not.toHaveBeenCalled();

    end(fake, over());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    expect(startRun).toHaveBeenCalledWith(SESSION_ID, "下一件事", expect.anything());
    await waitFor(() => expect(takeBack()).not.toBeInTheDocument());
    expect(said()).toEqual(["檢查期中考", "下一件事"]);
    await quiet();
    expect(startRun).toHaveBeenCalledTimes(1);
  });

  it("is on screen only once while it goes out", async () => {
    let arrive = (_run: ChatRun) => {};
    const startRun = vi.fn(() => new Promise<ChatRun>((resolve) => (arrive = resolve)));
    const { fake } = await renderRunning({ base: { startRun } });
    await queue("下一件事");
    end(fake, over());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    expect(said()).toEqual(["檢查期中考", "下一件事"]);
    await act(async () => arrive(agentRun("running", { id: "run-9", lastEventSeq: 0 })));
    expect(said()).toEqual(["檢查期中考", "下一件事"]);
  });

  it("is announced once", async () => {
    await renderRunning();
    const texts: string[] = [];
    const region = screen
      .getAllByRole("status")
      .find((status) => status.textContent === "" && !conversation().contains(status));
    const observer = new MutationObserver(() => texts.push(region?.textContent ?? ""));
    observer.observe(region as HTMLElement, { childList: true, characterData: true, subtree: true });
    await queue("下一件事");
    type("還在打字");
    await quiet();
    observer.disconnect();
    expect(texts).toEqual(["訊息等待中"]);
  });

  it("is the only one that waits; the next text stays in the input", async () => {
    await renderRunning();
    await queue("第一則");
    type("第二則");
    expect(screen.queryByRole("button", { name: "送出" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "停止" })).toBeEnabled();
    enter();
    await quiet();
    expect(input()).toHaveValue("第二則");
    expect(said()).toEqual(["檢查期中考", "第一則"]);
  });

  it("waits once for two quick presses of Enter", async () => {
    const { fake, startRun } = await renderRunning();
    type("下一件事");
    await act(async () => {
      enter();
      enter();
    });
    expect(input()).toHaveValue("");
    expect(said()).toEqual(["檢查期中考", "下一件事"]);
    end(fake, over());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    await quiet();
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(input()).toHaveValue("");
  });

  it("moves the focus from the send button to the input", async () => {
    await renderRunning();
    type("下一件事");
    sendButton().focus();
    await act(async () => sendButton().click());
    expect(takeBack()).toBeInTheDocument();
    expect(input()).toHaveFocus();
  });

  it("can be taken back in front of what was typed meanwhile", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    type("還在打字");
    fireEvent.click(takeBack() as HTMLElement);
    expect(input()).toHaveValue("下一件事\n\n還在打字");
    expect(input()).toHaveFocus();
    expect(said()).toEqual(["檢查期中考"]);
    end(fake, over());
    await quiet();
    expect(startRun).not.toHaveBeenCalled();
  });
});

describe("immediate feedback before acknowledgement", () => {
  it("returns a failed message ahead of new text without interrupting an IME composition", async () => {
    let fail = () => {};
    const startRun = vi.fn(() => new Promise<ChatRun>((_, reject) => (fail = () => reject(new Error("offline")))));
    await renderBusy({ activeRun: null, messages: over(), base: { startRun } });
    type("檢查第三題");
    enter();
    expect(input()).toHaveValue("");
    expect(said()).toEqual(["檢查期中考", "檢查第三題"]);
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    fireEvent.compositionStart(input());
    type("ㄍ");
    await act(async () => fail());
    await screen.findByRole("alert");
    expect(input()).toHaveValue("ㄍ");
    expect(said()).toEqual(["檢查期中考"]);
    type("改成單選");
    fireEvent.compositionEnd(input());
    await waitFor(() => expect(input()).toHaveValue("檢查第三題\n\n改成單選"));
    expect(startRun).toHaveBeenCalledTimes(1);
  });

  it("shows one selected answer until the server refuses it, then allows a retry", async () => {
    let fail = () => {};
    const submitRunAnswer = vi.fn(() => new Promise<ChatRun>((_, reject) => (fail = () => reject(new Error("offline")))));
    await renderBusy({
      activeRun: agentRun("awaiting_user_answer", {
        questionPayload: { question: "哪一份？", input_type: "choice", options: ["期中考", "期末考"] },
      }),
      base: { submitRunAnswer },
    });
    const choice = await screen.findByRole("button", { name: "期中考" });
    fireEvent.click(choice);
    fireEvent.click(choice);
    expect(choice).toHaveAttribute("aria-busy", "true");
    expect(choice).toBeDisabled();
    expect(said()).toEqual(["檢查期中考", "期中考"]);
    await waitFor(() => expect(submitRunAnswer).toHaveBeenCalledExactlyOnceWith("run-1", "期中考"));
    await act(async () => fail());
    await waitFor(() => expect(choice).toBeEnabled());
    expect(choice).not.toHaveAttribute("aria-busy");
    expect(said()).toEqual(["檢查期中考"]);
  });

  it("shows the review comment once and restores it in front of a new draft when refused", async () => {
    let fail = () => {};
    const submitDecisions = vi.fn(() => new Promise<ChatRun>((_, reject) => (fail = () => reject(new Error("offline")))));
    const { fake } = await renderRunning({ agent: { submitDecisions } });
    act(() =>
      fake.stream.callbacks?.onAwaitingApproval?.(
        { actionRequests: [{ name: "qjudge_grading", args: { action: "publish" } }] },
        7,
      ),
    );
    await say("先不要");
    expect(input()).toHaveValue("");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(said()).toEqual(["檢查期中考", "先不要"]);
    type("先看第一題");
    await act(async () => fail());
    await waitFor(() => expect(input()).toHaveValue("先不要\n\n先看第一題"));
    expect(said()).toEqual(["檢查期中考"]);
    expect(submitDecisions).toHaveBeenCalledTimes(1);
  });
});

describe("a pause in between", () => {
  it("takes the next text as the answer and leaves the message waiting", async () => {
    const submitRunAnswer = vi.fn(async () => agentRun("running", { kind: "resume" }));
    const { fake, startRun } = await renderRunning({ base: { submitRunAnswer } });
    await queue("下一件事");
    const pauseSequence = 4;
    act(() => fake.stream.callbacks?.onAwaitingUserAnswer?.({ question: "哪一份？", inputType: "text" }, pauseSequence));
    await screen.findByText("哪一份？");
    await quiet();
    expect(submitRunAnswer).not.toHaveBeenCalled();
    expect(said()).toEqual(["檢查期中考", "下一件事"]);

    await say("期中考");
    await waitFor(() => expect(submitRunAnswer).toHaveBeenCalledExactlyOnceWith("run-1", "期中考", pauseSequence));
    await waitFor(() => expect(screen.queryByText("哪一份？")).not.toBeInTheDocument());
    expect(takeBack()).toBeInTheDocument();
    expect(startRun).not.toHaveBeenCalled();

    end(fake, over());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    expect(startRun.mock.calls[0][1]).toBe("下一件事");
  });

  it("takes the next text as the comment on a proposal and leaves the message waiting", async () => {
    const submitDecisions = vi.fn(async (_run: string, _decisions: CopilotApprovalDecision[], _pause: number) =>
      agentRun("running", { kind: "resume" }),
    );
    const { fake, startRun } = await renderRunning({ agent: { submitDecisions } });
    await queue("下一件事");
    act(() =>
      fake.stream.callbacks?.onAwaitingApproval?.(
        { actionRequests: [{ name: "qjudge_grading", args: { action: "publish" } }] },
        7,
      ),
    );
    await waitFor(() => expect(screen.queryByText("處理中")).not.toBeInTheDocument());
    await quiet();
    expect(submitDecisions).not.toHaveBeenCalled();

    await say("先不要");
    await waitFor(() => expect(submitDecisions).toHaveBeenCalledTimes(1));
    expect(submitDecisions.mock.calls[0][1]).toEqual([{ type: "reject", message: "先不要" }]);
    expect(takeBack()).toBeInTheDocument();
    expect(startRun).not.toHaveBeenCalled();
  });
});

describe("before the run has really settled", () => {
  it("does not go out between two runs", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    const next = agentRun("running", { id: "run-2" });
    const later = storedMessage(3, "assistant", "接著批改", { runId: "run-2", runStatus: "running" });
    end(fake, [...over(), later], { next });
    await quiet();
    expect(startRun).not.toHaveBeenCalled();
    expect(takeBack()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "停止" })).toBeInTheDocument();

    end(fake, [...over(), { ...later, runStatus: "completed" }]);
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  });

  it("does not go out while the server is still asked for the next run", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    const { open } = fake.repository;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(fake.repository, "open").mockImplementationOnce(() => held.then(open));
    end(fake, over());
    await waitFor(() => expect(screen.queryByRole("button", { name: "停止" })).not.toBeInTheDocument());
    await quiet();
    expect(startRun).not.toHaveBeenCalled();
    expect(takeBack()).toBeInTheDocument();
    await act(async () => release());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  });

  async function loseConnection() {
    const view = await renderRunning();
    const open = vi.spyOn(view.fake.repository, "open").mockRejectedValue(new Error("offline"));
    act(() => view.fake.stream.callbacks?.onError?.("network error"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("連線中斷"), RECONNECT);
    return { ...view, reconnect: () => open.mockRestore() };
  }

  it("waits through a lost connection and the rest of the run", async () => {
    const { fake, startRun, reconnect } = await loseConnection();
    await queue("下一件事");
    reconnect();
    await waitFor(() => expect(screen.getByRole("button", { name: "停止" })).toBeEnabled(), RECONNECT);
    await quiet();
    expect(startRun).not.toHaveBeenCalled();
    end(fake, over());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  });

  it("goes out after the refresh when the run ended while the connection was lost", async () => {
    const { fake, startRun, reconnect } = await loseConnection();
    await queue("下一件事");
    fake.state.activeRun = null;
    fake.state.messages = over();
    startRun.mockImplementation(async () => {
      expect(screen.getByText("看完了")).toBeInTheDocument();
      return agentRun("running", { id: "run-9", lastEventSeq: 0 });
    });
    reconnect();
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1), RECONNECT);
    await waitFor(() => expect(takeBack()).not.toBeInTheDocument());
    expect(input()).toHaveValue("");
  });

  it("stays when the page is replaced, and goes out once", async () => {
    const messages = [...storedTurns(51, 98), storedMessage(99, "user", "檢查期中考"), storedMessage(100, "assistant", "")];
    const { fake, startRun } = await renderRunning({ messages });
    await queue("下一件事");
    type("還在打字");
    const before = input();
    // There are no older messages, so the page takes the conversation for restarted.
    conversation().scrollTop = 0;
    fireEvent.scroll(conversation());
    await waitFor(() => expect(before).not.toBeInTheDocument());
    await screen.findByRole("button", { name: "停止" });
    await quiet();
    expect(startRun).not.toHaveBeenCalled();
    expect(said().at(-1)).toBe("下一件事");
    expect(input()).toHaveValue("還在打字");
    expect(screen.queryByText("訊息等待中")).not.toBeInTheDocument();

    end(fake, [...messages.slice(0, -1), storedMessage(100, "assistant", "看完了", { runId: "run-1", runStatus: "completed" })]);
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    await quiet();
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(input()).toHaveValue("還在打字");
  });
});

describe("a waiting message comes back to the input", () => {
  async function comesBack(startRun: ReturnType<typeof vi.fn>, text = "下一件事\n\n還在打字") {
    await waitFor(() => expect(input()).toHaveValue(text), RECONNECT);
    expect(takeBack()).not.toBeInTheDocument();
    await quiet();
    expect(startRun).not.toHaveBeenCalled();
    expect(input()).toHaveValue(text);
  }

  it("when the teacher stops the run", async () => {
    const { startRun } = await renderRunning();
    await queue("下一件事");
    type("還在打字");
    fireEvent.click(screen.getByRole("button", { name: "停止" }));
    await comesBack(startRun);
  });

  it("when the run could not be stopped, and nothing can wait for that run", async () => {
    const cancelRun = () => Promise.reject(new Error("offline"));
    const { startRun } = await renderRunning({ base: { cancelRun } });
    await queue("下一件事");
    fireEvent.click(screen.getByRole("button", { name: "停止" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("無法停止");
    await comesBack(startRun, "下一件事");
    expect(screen.queryByRole("button", { name: "送出" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "停止" })).toBeEnabled();
  });

  it("when the run fails", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    type("還在打字");
    act(() => fake.failRun());
    await comesBack(startRun);
    expect(screen.getByRole("alert")).toHaveTextContent("小米沒有完成");
  });

  it("when the run was stopped on another device", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    type("還在打字");
    end(fake, over("cancelled"), { status: "cancelled" });
    await comesBack(startRun);
    expect(screen.getByText("訊息沒有送出")).toBeInTheDocument();
  });

  it("when nobody can tell how the run ended", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    type("還在打字");
    const { open } = fake.repository;
    // The runtime's look for the next run still gets through.
    vi.spyOn(fake.repository, "open").mockImplementationOnce(open).mockRejectedValue(new Error("offline"));
    end(fake, over());
    await comesBack(startRun);
    expect(screen.getByText("訊息沒有送出")).toBeInTheDocument();
    expect(screen.getByText("看完了")).toBeInTheDocument();
  });

  it("when another device started over", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    type("還在打字");
    fake.state.sessionId = "agent-2";
    fake.state.messages = [];
    fake.state.activeRun = null;
    act(() => fake.stream.callbacks?.onError?.("network error"));
    await comesBack(startRun);
    expect(said()).toEqual([]);
  });

  it("when the teacher starts over before it went out", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    type("還在打字");
    const { open } = fake.repository;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const spy = vi.spyOn(fake.repository, "open").mockImplementation(() => held.then<AgentSessionSnapshot>(open));
    end(fake, over());
    await waitFor(() => expect(screen.queryByRole("button", { name: "停止" })).not.toBeInTheDocument());
    const dialog = await openRestartDialog();
    spy.mockRestore();
    fireEvent.click(within(dialog).getByRole("button", { name: "重新開始" }));
    await act(async () => release());
    await comesBack(startRun);
    expect(said()).toEqual([]);
  });

  it("when it could not be sent", async () => {
    const startRun = vi.fn(() => Promise.reject(new Error("offline")));
    const { fake } = await renderRunning({ base: { startRun } });
    await queue("下一件事");
    type("還在打字");
    end(fake, over());
    // The queue first reconciles the completed run, then tries the next send.
    await waitFor(() => expect(input()).toHaveValue("下一件事\n\n還在打字"), RECONNECT);
    expect(await screen.findByRole("alert")).toHaveTextContent("訊息沒有送出");
    expect(said()).toEqual(["檢查期中考"]);
    await quiet();
    expect(startRun).toHaveBeenCalledTimes(1);
  });

  it("with the reason when the open question cannot be saved first", async () => {
    const { server, fake, startRun } = await renderRunning({}, "/agent?exam=c1&question=q1");
    await queue("下一件事");
    server.control.refuse = { status: 400, message: "題目已鎖定" };
    fireEvent.click(await screen.findByRole("button", { name: "編輯文字：題目" }));
    fireEvent.change(screen.getByRole("textbox", { name: "題目" }), { target: { value: "Just typed" } });
    end(fake, over());
    expect(await screen.findByText("訊息沒有送出")).toBeInTheDocument();
    expect(screen.getAllByText("題目已鎖定").length).toBeGreaterThan(0);
    await comesBack(startRun, "下一件事");
  });
});

it("returns a queued request to the draft when the teacher closes the paper", async () => {
  const { fake, startRun } = await renderRunning({}, "/agent?exam=c1&question=q1");
  await screen.findByText("Prompt q1");
  const request = "幫我改寫這題";
  await queue(request);
  const t = i18n.getFixedT("zh-TW", "agent");
  fireEvent.click(screen.getByRole("button", { name: t("tasks.tasks") }));
  const tasks = await screen.findByRole("complementary", { name: t("tasks.tasks") });
  fireEvent.click(within(tasks).getByRole("button", { name: t("tasks.close") }));
  expect(takeBack()).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: t("workspace.close") }));
  await waitFor(() => expect(screen.queryByText("Prompt q1")).toBeNull());
  end(fake, over());
  await waitFor(() => expect(input()).toHaveValue(request));
  expect(takeBack()).toBeNull();
  expect(startRun).not.toHaveBeenCalled();
});

it("saves the open question before a waiting message goes out", async () => {
  const { server, fake, startRun } = await renderRunning({}, "/agent?exam=c1&question=q1");
  await queue("下一件事");
  let release = () => {};
  server.control.hold = new Promise((resolve) => (release = resolve));
  fireEvent.click(await screen.findByRole("button", { name: "編輯文字：題目" }));
  fireEvent.change(screen.getByRole("textbox", { name: "題目" }), { target: { value: "Just typed" } });
  end(fake, over());
  await waitFor(() => expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Just typed" } }]));
  await quiet();
  expect(startRun).not.toHaveBeenCalled();
  expect(said()).toEqual(["檢查期中考", "下一件事"]);
  release();
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
});

describe("a message typed before the current run is known", () => {
  /** Hold the run check itself, independent of how many requests supply the initial snapshot. */
  function renderUnknown(options: FakeAgentOptions, beforeRun: () => Promise<void>) {
    return renderBusy({ messages: over(), activeRun: null, ...options }, "/agent", beforeRun);
  }

  it("goes out after a quick answer without ever standing there as waiting", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const { startRun } = await renderUnknown({}, () => held);
    await say("下一件事");
    await quiet();
    expect(startRun).not.toHaveBeenCalled();
    expect(takeBack()).not.toBeInTheDocument();
    expect(input()).toHaveValue("");
    expect(said()).toEqual(["檢查期中考", "下一件事"]);
    await act(async () => release());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(input()).toHaveValue(""));
    expect(takeBack()).not.toBeInTheDocument();
    // The late answer must not have hidden the new run.
    expect(await screen.findByRole("button", { name: "停止" })).toBeInTheDocument();
  });

  it("waits on screen when the answer takes long", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const { startRun } = await renderUnknown({}, () => held);
    await say("下一件事");
    await waitFor(() => expect(takeBack()).toBeInTheDocument(), RECONNECT);
    expect(input()).toHaveValue("");
    expect(startRun).not.toHaveBeenCalled();
    await act(async () => release());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  });

  it("leaves the focus where the teacher went meanwhile", async () => {
    const { startRun } = await renderUnknown({}, () => new Promise(() => {}));
    await say("下一件事");
    screen.getByRole("button", { name: "選單" }).focus();
    await waitFor(() => expect(takeBack()).toBeInTheDocument(), RECONNECT);
    expect(screen.getByRole("button", { name: "選單" })).toHaveFocus();
    expect(startRun).not.toHaveBeenCalled();
  });

  it("does not become the answer to a question that appears only then", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const submitRunAnswer = vi.fn();
    const { startRun } = await renderUnknown({ activeRun: question, base: { submitRunAnswer } }, () => held);
    await say("下一件事");
    await act(async () => release());
    expect(await screen.findByText("哪一份？")).toBeInTheDocument();
    await waitFor(() => expect(takeBack()).toBeInTheDocument());
    expect(startRun).not.toHaveBeenCalled();
    expect(submitRunAnswer).not.toHaveBeenCalled();
  });

  it.each<[string, ChatMessage[]]>([
    ["an empty conversation", []],
    ["a conversation whose last run failed", over("failed")],
    ["a conversation whose last run was stopped", over("cancelled")],
  ])("goes out in %s once the server answers again", async (_case, messages) => {
    const { startRun } = await renderUnknown({ messages }, () => Promise.reject(new Error("offline")));
    await say("下一件事");
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1), RECONNECT);
    await waitFor(() => expect(takeBack()).not.toBeInTheDocument());
    expect(input()).toHaveValue("");
    expect(screen.queryByText("訊息沒有送出")).not.toBeInTheDocument();
  });

  it("does not wait for ever when the request fails", async () => {
    const { startRun } = await renderUnknown({}, () => Promise.reject(new Error("offline")));
    await say("下一件事");
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1), RECONNECT);
    await waitFor(() => expect(input()).toHaveValue(""));
  });
});

describe("after a failed run, while the server is asked for the next one", () => {
  async function renderFailed() {
    const view = await renderRunning();
    const { open } = view.fake.repository;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(view.fake.repository, "open").mockImplementationOnce(() => held.then(open));
    end(view.fake, over("failed"), { status: "failed" });
    expect(await screen.findByRole("alert")).toHaveTextContent("小米沒有完成");
    return { ...view, release: () => act(async () => release()) };
  }

  it("keeps a typed message waiting and sends it then", async () => {
    const { startRun, release } = await renderFailed();
    await say("下一件事");
    await waitFor(() => expect(takeBack()).toBeInTheDocument(), RECONNECT);
    await quiet();
    expect(takeBack()).toBeInTheDocument();
    expect(input()).toHaveValue("");
    expect(startRun).not.toHaveBeenCalled();

    await release();
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    expect(startRun.mock.calls[0][1]).toBe("下一件事");
    await waitFor(() => expect(takeBack()).not.toBeInTheDocument());
    expect(input()).toHaveValue("");
  });

  it("tries the old request again instead of putting it into the input", async () => {
    const { startRun, release } = await renderFailed();
    type("還在打字");
    fireEvent.click(screen.getByRole("button", { name: "重試" }));
    await waitFor(() => expect(takeBack()).toBeInTheDocument(), RECONNECT);
    await quiet();
    expect(startRun).not.toHaveBeenCalled();

    await release();
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    expect(startRun.mock.calls[0][1]).toBe("檢查期中考");
    await waitFor(() => expect(takeBack()).not.toBeInTheDocument());
    expect(input()).toHaveValue("還在打字");
  });
});

it("does not double a text that comes back at once", async () => {
  const { fake } = await renderRunning();
  type("下一件事");
  enter();
  act(() => fake.failRun());
  await quiet();
  expect(takeBack()).not.toBeInTheDocument();
  expect(input()).toHaveValue("下一件事");
});

describe("when the page is replaced because a missed end cannot be read", () => {
  async function holdLastReply() {
    const messages = storedTurns(51, 98);
    const { fake, startRun } = await renderRunning({ messages });
    await queue("下一件事");
    fake.state.activeRun = null;
    fake.state.messages = [...messages.slice(0, -1), storedMessage(98, "assistant", "看完了", {
      runId: "run-1", runStatus: "completed",
    })];
    let fail = () => {};
    const held = new Promise<never>((_, reject) => {
      fail = () => reject(new Error("offline"));
    });
    const { open } = fake.repository;
    const read = vi.spyOn(fake.repository, "open").mockImplementationOnce(open).mockImplementationOnce(() => held);
    const before = input();
    act(() => fake.stream.callbacks?.onError?.("network error"));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2), RECONNECT);
    return { startRun, before, fail: () => act(async () => fail()) };
  }

  it("comes back with the notice, and the next page does not send it", async () => {
    const { startRun, before, fail } = await holdLastReply();
    await quiet(100);
    await fail();
    await waitFor(() => expect(before).not.toBeInTheDocument(), RECONNECT);
    await waitFor(() => expect(input()).toHaveValue("下一件事"));
    await quiet(200);
    expect(screen.getByText("訊息沒有送出")).toBeInTheDocument();
    expect(takeBack()).not.toBeInTheDocument();
    expect(startRun).not.toHaveBeenCalled();
  });

  it("goes on waiting without a notice when the page is gone before that is known", async () => {
    const { startRun, before, fail } = await holdLastReply();
    // An empty older page triggers a reload. Only then let the old read fail.
    conversation().scrollTop = 0;
    fireEvent.scroll(conversation());
    await waitFor(() => expect(before).not.toBeInTheDocument(), RECONNECT);
    await fail();
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(takeBack()).not.toBeInTheDocument());
    expect(screen.queryByText("訊息沒有送出")).not.toBeInTheDocument();
    expect(input()).toHaveValue("");
  });
});

describe("the focus and the draft", () => {
  it("moves the focus to the input when the message goes out from under it", async () => {
    const { fake, startRun } = await renderRunning();
    await queue("下一件事");
    takeBack()?.focus();
    end(fake, over());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    expect(input()).toHaveFocus();
  });

  it("keeps the selection in the teacher's own text when the message comes back", async () => {
    const { fake } = await renderRunning();
    await queue("下一件事");
    type("還在打字");
    const box = input() as HTMLTextAreaElement;
    box.setSelectionRange(1, 3);
    act(() => fake.failRun());
    await waitFor(() => expect(box).toHaveValue("下一件事\n\n還在打字"));
    expect(box).toHaveFocus();
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe("在打");
  });

  it("waits for the end of a composition before the message comes back", async () => {
    const { fake } = await renderRunning();
    await queue("下一件事");
    fireEvent.compositionStart(input());
    type("ㄒㄧ");
    act(() => fake.failRun());
    await quiet();
    expect(takeBack()).not.toBeInTheDocument();
    expect(input()).toHaveValue("ㄒㄧ");

    fireEvent.compositionEnd(input());
    // Firefox reports the final text only after the end.
    type("寫");
    await waitFor(() => expect(input()).toHaveValue("下一件事\n\n寫"));
  });

  it("comes back in the next page when this one is replaced during a composition", async () => {
    const { fake } = await renderRunning({
      messages: [...storedTurns(51, 98), storedMessage(99, "user", "檢查期中考"), storedMessage(100, "assistant", "")],
    });
    await queue("下一件事");
    const before = input();
    fireEvent.compositionStart(before);
    type("ㄒㄧ");
    act(() => fake.failRun());
    await quiet();
    expect(before).toHaveValue("ㄒㄧ");
    conversation().scrollTop = 0;
    fireEvent.scroll(conversation());
    await waitFor(() => expect(before).not.toBeInTheDocument());
    await waitFor(() => expect(input()).toHaveValue("下一件事\n\nㄒㄧ"));
  });
});

it("moves the focus to the input when the message comes back from under it", async () => {
  const { fake } = await renderRunning();
  await queue("下一件事");
  takeBack()?.focus();
  act(() => fake.failRun());
  await waitFor(() => expect(input()).toHaveValue("下一件事"));
  expect(input()).toHaveFocus();
});

describe("a press that ends a composition while a message is held back", () => {
  const BOTH = "下一件事\n\n自己的話";

  async function renderComposing(options?: FakeAgentOptions) {
    const view = await renderRunning(options);
    await queue("下一件事");
    fireEvent.compositionStart(input());
    type("自己的話");
    act(() => view.fake.failRun());
    await quiet();
    expect(input()).toHaveValue("自己的話");
    return view;
  }

  const endComposition = () => {
    act(() => input().blur());
    fireEvent.compositionEnd(input());
  };
  /** Android Chrome: everything comes in one task. */
  const tap = async () => {
    fireEvent.mouseDown(sendButton());
    endComposition();
    fireEvent.mouseUp(sendButton());
    fireEvent.click(sendButton());
  };
  /** A mouse button is held down for a while. */
  const click = async () => {
    fireEvent.mouseDown(sendButton());
    endComposition();
    await quiet();
    expect(input()).toHaveValue("自己的話");
    fireEvent.mouseUp(sendButton());
    fireEvent.click(sendButton());
  };
  const presses: [string, () => Promise<void>][] = [
    ["tap", tap],
    ["click", click],
  ];

  it.each(presses)("sends only the teacher's own text with a %s, and the message comes back then", async (_case, press) => {
    const { startRun } = await renderComposing();
    await press();
    await waitFor(() => expect(input()).toHaveValue("下一件事"));
    await quiet();
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(startRun.mock.calls[0][1]).toBe("自己的話");
    expect(input()).toHaveValue("下一件事");
  });

  /** Safari on macOS reports the end before the press that caused it. */
  const lateClick = async () => {
    endComposition();
    await quiet(100);
    fireEvent.mouseDown(sendButton());
    fireEvent.mouseUp(sendButton());
    fireEvent.click(sendButton());
  };
  /** The usual rhythm with Zhuyin: one Enter takes the word, the next one sends. */
  const enterTwice = async () => {
    fireEvent.keyDown(input(), { key: "Enter", keyCode: 229 });
    fireEvent.compositionEnd(input());
    await quiet(200);
    enter();
  };
  it.each([
    ["a press that is reported after the end", lateClick],
    ["a second Enter", enterTwice],
  ])("does not let the message in just before %s", async (_case, send) => {
    const { startRun } = await renderComposing();
    await send();
    await waitFor(() => expect(input()).toHaveValue("下一件事"));
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(startRun.mock.calls[0][1]).toBe("自己的話");
  });

  it("holds the message back through the next word", async () => {
    await renderComposing();
    fireEvent.compositionEnd(input());
    await quiet(200);
    fireEvent.compositionStart(input());
    await quiet(500);
    expect(input()).toHaveValue("自己的話");
    fireEvent.compositionEnd(input());
    await waitFor(() => expect(input()).toHaveValue(BOTH));
  });

  it("does not wait for an end that is never reported once the input has lost the focus", async () => {
    await renderComposing();
    fireEvent.blur(input());
    await waitFor(() => expect(input()).toHaveValue(BOTH));
  });

  it("takes the message only after the submit is over", async () => {
    let arrive = (_run: ChatRun) => {};
    const startRun = vi.fn(() => new Promise<ChatRun>((resolve) => (arrive = resolve)));
    await renderComposing({ base: { startRun } });
    await tap();
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    await quiet();
    expect(input()).toHaveValue("");
    expect(said().filter((text) => text === "自己的話")).toHaveLength(1);
    await act(async () => arrive(agentRun("running", { id: "run-9", lastEventSeq: 0 })));
    await waitFor(() => expect(input()).toHaveValue("下一件事"));
  });

  it.each(presses)("keeps both once each when a %s is refused", async (_case, press) => {
    const startRun = vi.fn(() => Promise.reject(new Error("offline")));
    await renderComposing({ base: { startRun } });
    await press();
    await waitFor(() => expect(input()).toHaveValue(BOTH));
    await quiet();
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(startRun).toHaveBeenCalledWith(SESSION_ID, "自己的話", expect.anything());
    expect(input()).toHaveValue(BOTH);
  });

  it.each<[string, () => void]>([
    ["released elsewhere", () => fireEvent.mouseUp(document.body)],
    ["released where nobody hears it", () => fireEvent.mouseMove(document.body, { buttons: 0 })],
    ["turned into a context menu", () => fireEvent.contextMenu(sendButton())],
  ])("does not hold the message back when it is %s", async (_case, release) => {
    const { startRun } = await renderComposing();
    fireEvent.mouseDown(sendButton());
    endComposition();
    fireEvent.mouseMove(document.body, { buttons: 1 });
    await quiet();
    expect(input()).toHaveValue("自己的話");
    release();
    await waitFor(() => expect(input()).toHaveValue(BOTH));
    expect(startRun).not.toHaveBeenCalled();
  });

  it("does not matter when it is elsewhere on the page", async () => {
    const { startRun } = await renderComposing();
    fireEvent.mouseDown(conversation());
    endComposition();
    await waitFor(() => expect(input()).toHaveValue(BOTH));
    expect(startRun).not.toHaveBeenCalled();
  });
});

describe("the reader's place", () => {
  /** Reads far above the end of a conversation that is 5000px high. */
  function readAbove() {
    Object.defineProperties(conversation(), {
      scrollHeight: { configurable: true, value: 5000 },
      clientHeight: { configurable: true, value: 500 },
    });
    conversation().scrollTop = 1000;
    fireEvent.scroll(conversation());
    vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
  }

  it("moves to the end when the teacher sends, but not when the waiting message goes out", async () => {
    const { fake, startRun } = await renderRunning();
    await quiet(100);
    readAbove();
    await queue("下一件事");
    await quiet(100);
    expect(HTMLElement.prototype.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 5000 }));

    readAbove();
    end(fake, over());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    await quiet(100);
    expect(HTMLElement.prototype.scrollTo).not.toHaveBeenCalled();
  });

  it("stays when the waiting message comes back", async () => {
    const { fake } = await renderRunning();
    await queue("下一件事");
    await quiet(100);
    readAbove();
    act(() => fake.failRun());
    await waitFor(() => expect(input()).toHaveValue("下一件事"));
    await quiet(100);
    expect(HTMLElement.prototype.scrollTo).not.toHaveBeenCalled();
  });
});

it("shows real partial answers and draft progress without printing session notices", async () => {
  const { fake } = await renderRunning({
    messages: [RUNNING[0], storedMessage(2, "assistant", "看到一半", {
      runId: "run-1", runStatus: "running", lastEventSeq: 3,
    })],
  });
  const stream = fake.stream.callbacks!;
  act(() => stream.onSessionNotice?.("private summary", 5));
  expect(await screen.findByText("我先看一下前面的對話")).toBeVisible();
  expect(screen.queryByText("private summary")).toBeNull();
  expect(screen.getByText("已讀")).toBeVisible();
  act(() => stream.onSessionNotice?.(null, 6));
  act(() => stream.onMessageUpdate?.({ content: "，再看" }, 7));
  expect(await screen.findByText(/看到一半，再看/)).toBeVisible();
  act(() => stream.onQuestionDraft?.({ number: 2, editing: false }, 8));
  expect(await screen.findByText("寫到第 2 題了")).toBeVisible();
  act(() => stream.onQuestionDraft?.({ number: 1, editing: true }, 9));
  expect(await screen.findByText("我來改這題")).toBeVisible();
  expect(screen.queryByText("寫到第 2 題了")).toBeNull();
});

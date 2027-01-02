import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "storybook/test";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import { openAdvanced, openRestartDialog } from "../../__tests__/restart";
import { ActivityFixture } from "../../__tests__/ActivityFixture";
import type { ChatMessage, ChatRun, ChatRunStatus } from "@/core/types/chatbot.types";
import { ToastProvider } from "@/shared/contexts";
import {
  agentRun,
  createFakeAgent,
  SESSION_ID,
  storedMessage,
  storedTurns,
  type FakeAgentOptions,
} from "../../__stories__/agentConversation.fixtures";
import { AgentCopilotBoundary } from "../../contexts/AgentCopilotProvider";
import AgentScreen from "../../screens/AgentScreen";

vi.mock("react-i18next", async (importOriginal) => importOriginal());

const originalScrollTo = HTMLElement.prototype.scrollTo;
const originalOffsetTop = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetTop");

beforeAll(async () => {
  await i18n.changeLanguage("zh-TW");
});

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn();
  // Every message is 100px high; the list has 16px of padding above it.
  Object.defineProperty(HTMLElement.prototype, "offsetTop", {
    configurable: true,
    get(this: HTMLElement) {
      const index = this.dataset.messageId ? [...(this.parentElement?.children ?? [])].indexOf(this) : -1;
      return index < 0 ? 0 : 16 + index * 100;
    },
  });
});

afterEach(() => {
  HTMLElement.prototype.scrollTo = originalScrollTo;
  if (originalOffsetTop) Object.defineProperty(HTMLElement.prototype, "offsetTop", originalOffsetTop);
});

async function renderConversation(options: FakeAgentOptions = {}) {
  const agent = createFakeAgent(options);
  render(
    <MemoryRouter initialEntries={["/agent"]}>
      <ToastProvider>
        <Routes>
          <Route
            path="/agent"
            element={
              <ActivityFixture>
                <AgentCopilotBoundary repository={agent.repository} transport={agent.transport} ownerKey="7">
                  <AgentScreen />
                </AgentCopilotBoundary>
              </ActivityFixture>
            }
          />
          <Route path="/classrooms" element={<p>Classrooms page</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText("載入中")).not.toBeInTheDocument());
  return agent;
}

const input = () => screen.getByRole("textbox", { name: "訊息" });
const sendButton = () => screen.getByRole("button", { name: "送出" });
const conversation = () => screen.getByRole("region", { name: "對話" });
const spoken = () =>
  within(conversation())
    .queryAllByRole("article")
    .map((article) => [article.getAttribute("aria-label"), article.textContent]);
const type = (text: string) => fireEvent.change(input(), { target: { value: text } });

async function openMenu() {
  fireEvent.keyDown(screen.getByRole("button", { name: "選單" }), { key: "Enter" });
  return screen.findByRole("menu");
}

function scrollToTop() {
  conversation().scrollTop = 0;
  fireEvent.scroll(conversation());
}

/** Puts the reader `top` pixels into a conversation that is 5000px high. */
function readAt(top: number) {
  Object.defineProperties(conversation(), {
    scrollHeight: { configurable: true, value: 5000 },
    clientHeight: { configurable: true, value: 500 },
  });
  conversation().scrollTop = top;
  fireEvent.scroll(conversation());
  vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
}

/** Scrolling to the end is spread over animation frames. */
const settleFrames = () =>
  act(async () => {
    for (let frame = 0; frame < 4; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });

it("lets the teacher edit a suggested follow-up before sending", async () => {
  const startRun = vi.fn();
  await renderConversation({
    base: { startRun },
    messages: [
      storedMessage(1, "user", "檢查考卷"),
      storedMessage(2, "assistant", "已檢查", {
        nextTurnOptions: [{ label: "調整難度", message: "請降低第二題的難度。" }],
      }),
    ],
  });
  fireEvent.click(await screen.findByRole("button", { name: "更多操作" }));
  fireEvent.click(await screen.findByRole("button", { name: "調整難度" }));
  expect(input()).toHaveValue("請降低第二題的難度。");
  expect(input()).toHaveFocus();
  expect(startRun).not.toHaveBeenCalled();
});

it("follows typing, waiting and streamed replies with the same mascot", async () => {
  const agent = await renderConversation();
  const mascot = document.querySelector("[data-mood]");
  expect(mascot).toHaveAttribute("data-mood", "daze");
  type("出遞迴題");
  expect(mascot).toHaveAttribute("data-mood", "listening");
  fireEvent.click(sendButton());
  await waitFor(() => expect(agent.stream.callbacks).not.toBeNull());
  expect(mascot).toHaveAttribute("data-mood", "thinking");
  act(() => agent.stream.callbacks?.onMessageUpdate?.({ content: "遞迴" }));
  await waitFor(() => expect(mascot).toHaveAttribute("data-mood", "happy"));
  act(() => agent.completeRun(storedTurns(1, 1)));
  await waitFor(() => expect(mascot).toHaveAttribute("data-mood", "daze"));
});

describe("reading while a run goes on", () => {
  const ends: [string, (agent: Awaited<ReturnType<typeof renderConversation>>) => void][] = [
    ["finishes", (agent) => act(() => agent.completeRun(storedTurns(1, 4)))],
    [
      "is stopped",
      (agent) => {
        agent.state.messages = storedTurns(1, 4);
        fireEvent.click(screen.getByRole("button", { name: "停止" }));
      },
    ],
  ];

  it.each(ends)("leaves the reader in place when the run %s", async (_case, end) => {
    const agent = await renderConversation({ messages: storedTurns(1, 2) });
    type("問題 3");
    fireEvent.click(sendButton());
    await screen.findByRole("button", { name: "停止" });
    await settleFrames();
    const sent = screen.getByText("問題 3");
    readAt(1000);

    end(agent);
    await screen.findByText("回覆 4");
    await settleFrames();

    expect(HTMLElement.prototype.scrollTo).not.toHaveBeenCalled();
    expect(screen.getByText("問題 3")).toBe(sent);
  });

  it("goes to the end when the teacher sends a message", async () => {
    await renderConversation({ messages: storedTurns(1, 2) });
    await settleFrames();
    readAt(1000);
    type("問題 3");
    fireEvent.click(sendButton());
    await screen.findByRole("button", { name: "停止" });
    await settleFrames();

    expect(HTMLElement.prototype.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 5000 }));
  });
});

describe("sending one thing at a time", () => {
  const failed: FakeAgentOptions = {
    messages: [storedMessage(1, "user", "檢查期中考"), storedMessage(2, "assistant", "")],
    activeRun: agentRun("running"),
  };

  async function renderFailedRun() {
    const startRun = vi.fn(() => new Promise<never>(() => {}));
    const agent = await renderConversation({ ...failed, base: { startRun } });
    await screen.findByRole("button", { name: "停止" });
    act(() => agent.failRun());
    return { startRun, retry: await screen.findByRole("button", { name: "重試" }) };
  }

  it("sends a failed request again only once for two quick clicks", async () => {
    const { startRun, retry } = await renderFailedRun();
    await act(async () => {
      retry.click();
      retry.click();
    });
    await act(async () => retry.click());

    expect(startRun).toHaveBeenCalledTimes(1);
    expect(retry).toBeDisabled();
  });

  it("does not send from the input while the request is being sent again", async () => {
    const { startRun, retry } = await renderFailedRun();
    type("另一件事");
    await act(async () => {
      retry.click();
      sendButton().click();
    });

    expect(startRun).toHaveBeenCalledTimes(1);
    expect(startRun).toHaveBeenCalledWith(SESSION_ID, "檢查期中考", expect.anything());
    expect(sendButton()).toBeDisabled();
    expect(input()).toHaveValue("另一件事");
  });

  it("keeps a typed answer when an option was chosen in the same moment", async () => {
    const submitRunAnswer = vi.fn(async () => agentRun("running", { kind: "resume" }));
    await renderConversation({
      messages: storedTurns(1, 2),
      activeRun: agentRun("awaiting_user_answer", {
        questionPayload: { question: "哪一份？", input_type: "choice", options: ["期中考"] },
      }),
      base: { submitRunAnswer },
    });
    const option = await screen.findByRole("button", { name: "期中考" });
    type("兩份都要");
    await act(async () => {
      option.click();
      sendButton().click();
    });
    await waitFor(() => expect(option).not.toBeInTheDocument());

    expect(submitRunAnswer).toHaveBeenCalledTimes(1);
    expect(submitRunAnswer).toHaveBeenCalledWith("run-1", "期中考");
    expect(input()).toHaveValue("兩份都要");
  });

  it("can send again after a message was not sent", async () => {
    const startRun = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(agentRun("running"));
    await renderConversation({ base: { startRun } });
    type("檢查期中考");
    fireEvent.click(sendButton());
    await screen.findByRole("alert");
    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());

    await waitFor(() => expect(input()).toHaveValue(""));
    expect(startRun).toHaveBeenCalledTimes(2);
  });

  it("reloads the conversation only after the message has arrived", async () => {
    let arrive = (_run: ReturnType<typeof agentRun>) => {};
    const startRun = vi.fn(() => new Promise<ReturnType<typeof agentRun>>((resolve) => (arrive = resolve)));
    const agent = await renderConversation({ messages: storedTurns(51, 100), base: { startRun } });
    const open = vi.spyOn(agent.repository, "open");
    type("檢查期中考");
    fireEvent.click(sendButton());
    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    const before = input();
    // There are no older messages, so the page takes the conversation for restarted.
    scrollToTop();
    await settleFrames();
    expect(open).not.toHaveBeenCalled();
    expect(input()).toBe(before);

    arrive(agentRun("running", { lastEventSeq: 0 }));
    await waitFor(() => expect(open).toHaveBeenCalled());
    await waitFor(() => expect(before).not.toBeInTheDocument());
    expect(input()).toHaveValue("");
    expect(startRun).toHaveBeenCalledTimes(1);
  });
});

describe("a lost connection", () => {
  const RECONNECT = { timeout: 5000 };

  async function loseConnection() {
    const agent = await renderConversation({ messages: storedTurns(1, 2), activeRun: agentRun("running") });
    await waitFor(() => expect(agent.stream.callbacks).not.toBeNull());
    const open = vi.spyOn(agent.repository, "open").mockRejectedValue(new Error("offline"));
    act(() => agent.stream.callbacks?.onError?.("network error"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("連線中斷"), RECONNECT);
    return { agent, reconnect: () => open.mockRestore() };
  }

  it("still counts the run as going", async () => {
    await loseConnection();
    expect(screen.getByRole("button", { name: "停止" })).toBeDisabled();
    type("下一件事");
    expect(screen.queryByRole("button", { name: "停止" })).not.toBeInTheDocument();
    expect(sendButton()).toBeEnabled();
    expect(await openAdvanced()).toBeEnabled();
  });

  it("can be stopped once the connection is back", async () => {
    const { reconnect } = await loseConnection();
    reconnect();

    await waitFor(() => expect(screen.getByRole("button", { name: "停止" })).toBeEnabled(), RECONNECT);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("can send again when the run turns out to have ended", async () => {
    const { agent, reconnect } = await loseConnection();
    type("下一件事");
    agent.state.activeRun = null;
    reconnect();

    await waitFor(() => expect(screen.queryByRole("button", { name: "停止" })).not.toBeInTheDocument(), RECONNECT);
    expect(sendButton()).toBeEnabled();
  });

  /** The run ends while nobody listens; its reply is then only on the server. */
  async function missTheEnd() {
    const half = [storedMessage(99, "user", "檢查期中考"), storedMessage(100, "assistant", "看到一半")];
    const agent = await renderConversation({
      messages: [...storedTurns(51, 98), ...half],
      activeRun: agentRun("running"),
      agent: { getMessagesBefore: async () => storedTurns(1, 50) },
    });
    await waitFor(() => expect(agent.stream.callbacks).not.toBeNull());
    await settleFrames();
    scrollToTop();
    await screen.findByText("問題 1");
    await settleFrames();
    agent.state.messages = [...storedTurns(53, 98), half[0], storedMessage(100, "assistant", "看完了，沒有問題。")];
    agent.state.activeRun = null;
    const open = vi.spyOn(agent.repository, "open");
    return { agent, open, lose: () => act(() => agent.stream.callbacks?.onError?.("network error")) };
  }

  it("brings the rest of a reply that ended meanwhile, and leaves the page as it is", async () => {
    const { open, lose } = await missTheEnd();
    type("還在打字");
    const box = input() as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(1, 1);
    readAt(1000);
    lose();

    expect(await screen.findByText("看完了，沒有問題。", undefined, RECONNECT)).toBeInTheDocument();
    expect(screen.queryByText("看到一半")).not.toBeInTheDocument();
    expect(input()).toBe(box);
    expect(box).toHaveFocus();
    expect(box).toHaveValue("還在打字");
    expect(conversation().scrollTop).toBe(1000);
    expect(HTMLElement.prototype.scrollTo).not.toHaveBeenCalled();
    expect(spoken()).toHaveLength(100);
    // Once for the run that is gone, and once for its messages.
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("keeps the whole reply when the next message goes out", async () => {
    const { lose } = await missTheEnd();
    lose();
    await screen.findByText("看完了，沒有問題。", undefined, RECONNECT);
    type("下一件事");
    fireEvent.click(sendButton());
    await screen.findByRole("button", { name: "停止" });

    expect(screen.getByText("看完了，沒有問題。")).toBeInTheDocument();
    expect(spoken().at(-1)).toEqual(["你", "下一件事"]);
  });

  it("opens the conversation that took this one's place meanwhile", async () => {
    const { agent, lose } = await missTheEnd();
    agent.state.sessionId = "agent-2";
    agent.state.messages = storedTurns(1, 2, "agent-2");
    type("還沒送出的字");
    lose();

    await waitFor(() => expect(spoken()).toHaveLength(2), RECONNECT);
    expect(input()).toHaveValue("還沒送出的字");
  });

  it("does not replace the page that took this one's place before the rest arrived", async () => {
    const { agent, open, lose } = await missTheEnd();
    let fail = () => {};
    const ended = await agent.repository.open();
    open.mockClear();
    open
      .mockResolvedValueOnce(ended)
      .mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = () => reject(new Error("offline")))));
    lose();
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2), RECONNECT);
    fireEvent.click(within(await openRestartDialog()).getByRole("button", { name: "重新開始" }));
    await waitFor(() => expect(spoken()).toEqual([]));
    await settleFrames();
    const next = input();

    fail();
    await settleFrames();
    expect(input()).toBe(next);
  });

  it("does not load the conversation again when the end was seen", async () => {
    const agent = await renderConversation({ messages: storedTurns(1, 2), activeRun: agentRun("running") });
    await waitFor(() => expect(agent.stream.callbacks).not.toBeNull());
    await screen.findByRole("button", { name: "停止" });
    const open = vi.spyOn(agent.repository, "open");
    act(() => agent.completeRun(storedTurns(1, 4)));
    await screen.findByText("回覆 4");
    await settleFrames();

    // Only the runtime's own look for the next run.
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("does not load the conversation again when the teacher stopped the run", async () => {
    const agent = await renderConversation({ messages: storedTurns(1, 2), activeRun: agentRun("running") });
    await screen.findByRole("button", { name: "停止" });
    const open = vi.spyOn(agent.repository, "open");
    fireEvent.click(screen.getByRole("button", { name: "停止" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "停止" })).not.toBeInTheDocument());
    await settleFrames();

    // The runtime itself loads the final messages.
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe("a run that ends while the page loads", () => {
  const request = storedMessage(1, "user", "檢查期中考");
  const reply = (content: string, runStatus?: ChatRunStatus) =>
    storedMessage(2, "assistant", content, { runId: "run-1", runStatus });
  const whole = reply("看完了，沒有問題。", "completed");
  /** The first render reads the conversation and its run from the same snapshot. */
  const LOAD = 1;

  /** `loaded` is what the page gets while it loads, without a run by then; `later` what every request after that gets. */
  async function load(loaded: ChatMessage, later: () => Promise<ChatMessage>, activeRun: ChatRun | null = null) {
    const open = vi.fn(async () => {
      const last = open.mock.calls.length <= LOAD ? loaded : await later();
      return {
        session: { id: SESSION_ID, title: "", messages: [request, last], createdAt: new Date(), updatedAt: new Date() },
        activeRun,
      };
    });
    await renderConversation({ agent: { open } });
    return open;
  }

  it.each<[string, ChatRunStatus | undefined]>([
    ["running", "running"],
    ["queued", "queued"],
    ["waiting for a decision", "awaiting_approval"],
    ["waiting for an answer", "awaiting_user_answer"],
    ["not begun", undefined],
  ])("brings the rest of a reply that was loaded as %s", async (_case, status) => {
    const open = await load(reply("看到一半", status), async () => whole);

    expect(await screen.findByText("看完了，沒有問題。")).toBeInTheDocument();
    expect(screen.queryByText("看到一半")).not.toBeInTheDocument();
    await settleFrames();
    expect(open).toHaveBeenCalledTimes(LOAD + 1);
  });

  it("asks only once when the server goes on calling the reply unfinished", async () => {
    const half = reply("看到一半", "running");
    const open = await load(half, async () => half);
    await waitFor(() => expect(open).toHaveBeenCalledTimes(LOAD + 1));
    type("下一件事");
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));

    expect(open).toHaveBeenCalledTimes(LOAD + 1);
    expect(screen.getByText("看到一半")).toBeInTheDocument();
    expect(sendButton()).toBeEnabled();
  });

  it("leaves the page as it is, and a message that went out meanwhile", async () => {
    let answer = () => {};
    const open = await load(
      reply("看到一半", "running"),
      () => new Promise((resolve) => (answer = () => resolve(whole))),
    );
    await waitFor(() => expect(open).toHaveBeenCalledTimes(LOAD + 1));
    const box = input();
    type("下一件事");
    fireEvent.click(sendButton());
    await screen.findByRole("button", { name: "停止" });
    type("還在打字");
    await settleFrames();
    readAt(1000);
    await act(async () => answer());

    expect(await screen.findByText("看完了，沒有問題。")).toBeInTheDocument();
    expect(spoken().map(([, text]) => text)).toEqual(["檢查期中考", "看完了，沒有問題。", "下一件事"]);
    expect(input()).toBe(box);
    expect(box).toHaveValue("還在打字");
    expect(conversation().scrollTop).toBe(1000);
    expect(HTMLElement.prototype.scrollTo).not.toHaveBeenCalled();
  });

  it("lets a message that already waited go out once, after the whole reply", async () => {
    const turns = storedTurns(51, 98);
    const last = (content: string, runStatus: ChatRunStatus) =>
      storedMessage(100, "assistant", content, { runId: "run-1", runStatus });
    const asked = storedMessage(99, "user", "檢查期中考");
    const startRun = vi.fn(async () => agentRun("running", { id: "run-2", lastEventSeq: 0 }));
    const agent = await renderConversation({
      messages: [...turns, asked, last("看到一半", "running")],
      activeRun: agentRun("running"),
      base: { startRun },
    });
    await screen.findByRole("button", { name: "停止" });
    type("下一件事");
    fireEvent.click(sendButton());
    await waitFor(() => expect(input()).toHaveValue(""));
    expect(startRun).not.toHaveBeenCalled();

    agent.state.activeRun = null;
    const read = agent.repository.open;
    let finishReply!: () => void;
    const replyReady = new Promise<void>((resolve) => { finishReply = resolve; });
    const open = vi.spyOn(agent.repository, "open")
      .mockImplementationOnce(read)
      .mockImplementation(async () => {
        await replyReady;
        agent.state.messages = [...turns, asked, last("看完了，沒有問題。", "completed")];
        return read();
      });
    // No older messages. Let the reload and the queue both reach the in-flight read.
    await act(async () => scrollToTop());
    expect(open).toHaveBeenCalledTimes(LOAD + 1);
    expect(startRun).not.toHaveBeenCalled();
    await act(async () => finishReply());

    await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
    await settleFrames();
    expect(spoken().slice(-3).map(([, text]) => text)).toEqual(["檢查期中考", "看完了，沒有問題。", "下一件事"]);
    expect(startRun).toHaveBeenCalledTimes(1);
    // The waiting message and the page share the answer.
    expect(open).toHaveBeenCalledTimes(LOAD + 1);
  });

  it("is not looked for when the reply is whole", async () => {
    const open = await load(whole, async () => whole);
    await settleFrames();
    expect(open).toHaveBeenCalledTimes(LOAD);
  });

  it("is not looked for while the run goes on", async () => {
    const half = reply("看到一半", "running");
    const open = await load(half, async () => half, agentRun("running"));
    await screen.findByRole("button", { name: "停止" });
    await settleFrames();
    expect(open).toHaveBeenCalledTimes(LOAD);
  });
});

describe("keyboard focus", () => {
  const restarted = { messages: storedTurns(51, 100) };

  it("is left alone when the page opens", async () => {
    await renderConversation({ messages: storedTurns(1, 2) });
    expect(document.body).toHaveFocus();
  });

  it("goes to the input after a restart", async () => {
    await renderConversation({ messages: storedTurns(1, 2) });
    fireEvent.click(within(await openRestartDialog()).getByRole("button", { name: "重新開始" }));

    await waitFor(() => expect(spoken()).toEqual([]));
    await settleFrames();
    expect(input()).toHaveFocus();
  });

  it.each([
    ["Cancel", (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "取消" }))],
    ["Escape", (dialog: HTMLElement) => fireEvent.keyDown(dialog, { key: "Escape" })],
  ])("returns to the advanced setting after %s", async (_case, close) => {
    await renderConversation({ messages: storedTurns(1, 2) });
    close(await openRestartDialog());

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "重新開始" })).toHaveFocus());
  });

  it("returns to the advanced setting when restarting failed", async () => {
    await renderConversation({ agent: { restart: () => Promise.reject(new Error("busy")) } });
    fireEvent.click(within(await openRestartDialog()).getByRole("button", { name: "重新開始" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "重新開始" })).toHaveFocus());
  });

  it("goes to the input after loading the conversation again", async () => {
    await renderConversation({ agent: { open: () => Promise.reject(new Error("offline")) } });
    const reload = await screen.findByRole("button", { name: "重新載入" });
    reload.focus();
    fireEvent.click(reload);

    await waitFor(() => expect(reload).not.toBeInTheDocument());
    expect(input()).toHaveFocus();
  });

  it("stays at the same place in the input when the conversation reloads by itself", async () => {
    const agent = await renderConversation(restarted);
    agent.state.sessionId = "agent-2";
    agent.state.messages = [];
    type("還在打字");
    const before = input() as HTMLTextAreaElement;
    before.focus();
    before.setSelectionRange(2, 2);
    scrollToTop();

    await waitFor(() => expect(before).not.toBeInTheDocument());
    expect(input()).toHaveFocus();
    expect((input() as HTMLTextAreaElement).selectionStart).toBe(2);
  });

  it("is not pulled into the input when the conversation reloads by itself", async () => {
    const agent = await renderConversation(restarted);
    agent.state.sessionId = "agent-2";
    agent.state.messages = [];
    const before = input();
    conversation().focus();
    scrollToTop();

    await waitFor(() => expect(before).not.toBeInTheDocument());
    expect(input()).not.toHaveFocus();
  });
});

describe("an empty conversation", () => {
  it("offers an editable prompt without sending a message", async () => {
    await renderConversation();

    expect(screen.getByRole("heading", { name: "嗨，我是小米" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "看看最近的考試" }));
    expect(input()).toHaveFocus();
    expect(input()).toHaveValue("幫我列出最近的考試，讓我選一份來檢查。");
    expect(sendButton()).toBeEnabled();
    expect(conversation()).toBeEmptyDOMElement();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "看看最近的考試" })).not.toBeInTheDocument();
  });
});

describe("messages", () => {
  it("shows a decision's message as the teacher's, where it was made", async () => {
    await renderConversation({
      messages: [
        storedMessage(1, "user", "改第二題"),
        storedMessage(2, "assistant", "先看一次。改好了。", {
          approvalHistory: [
            { contentOffset: 5, decisions: [{ type: "reject", message: "再難一點" }, { type: "reject", message: "再難一點" }] },
          ],
        }),
      ],
    });

    expect(spoken()).toEqual([
      ["你", "改第二題"],
      ["小米", "先看一次。"],
      ["你", "再難一點"],
      ["小米", "改好了。"],
    ]);
  });

  it("notes a decision without a message, but not as something the teacher said", async () => {
    await renderConversation({
      messages: [
        storedMessage(1, "user", "改第二題"),
        storedMessage(2, "assistant", "提議。完成。", {
          toolExecutions: ["q1", "q2"].map((question) => ({
            toolCallId: `call-${question}`,
            toolName: "qjudge_exam",
            inputData: { action: "update", contest_id: "c1", question_id: question },
            result: JSON.stringify({ id: question }),
          })),
          approvalHistory: [
            { contentOffset: 3, decisions: [{ type: "approve" }, { type: "edit" }, { type: "reject" }] },
          ],
        }),
      ],
    });

    expect(spoken().map(([name]) => name)).toEqual(["你", "小米", "小米"]);
    expect(screen.getByText("已套用：2 項")).toBeInTheDocument();
    // One action can be many new questions, and the server does not store how many.
    expect(screen.getByText("未採用")).toBeInTheDocument();
  });
});

describe("sending", () => {
  it("clears the input once the message is accepted", async () => {
    await renderConversation();
    type("檢查期中考");
    fireEvent.keyDown(input(), { key: "Enter" });

    await waitFor(() => expect(input()).toHaveValue(""));
    expect(spoken()[0]).toEqual(["你", "檢查期中考"]);
  });

  it("keeps the text in the input, and only there, when it could not be sent", async () => {
    await renderConversation({ base: { startRun: () => Promise.reject(new Error("offline")) } });
    type("檢查期中考");
    fireEvent.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("訊息沒有送出");
    expect(input()).toHaveValue("檢查期中考");
    expect(spoken()).toEqual([]);
  });

  it("keeps Shift+Enter as a line break and sends both lines together with Enter", async () => {
    const startRun = vi.fn(async () => agentRun("running"));
    await renderConversation({ base: { startRun } });
    input().focus();
    await userEvent.keyboard("第一題{Shift>}{Enter}{/Shift}第二題");
    expect(input()).toHaveValue("第一題\n第二題");
    expect(startRun).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(startRun).toHaveBeenCalledExactlyOnceWith(SESSION_ID, "第一題\n第二題", expect.anything()));
    expect(input()).toHaveValue("");
  });

  it("allows a soft keyboard to insert a line break and sends by tapping the button", async () => {
    const matchMedia = window.matchMedia;
    vi.stubGlobal("matchMedia", (query: string) => ({
      ...matchMedia(query),
      matches: query === "(pointer: coarse)",
    }));
    try {
      const startRun = vi.fn(async () => agentRun("running"));
      await renderConversation({ base: { startRun } });
      input().focus();
      await userEvent.keyboard("第一題{Enter}第二題");
      expect(input()).toHaveValue("第一題\n第二題");
      expect(startRun).not.toHaveBeenCalled();
      fireEvent.click(sendButton());
      await waitFor(() => expect(startRun).toHaveBeenCalledExactlyOnceWith(SESSION_ID, "第一題\n第二題", expect.anything()));
      expect(input()).toHaveValue("");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not send while the text is still being composed", async () => {
    await renderConversation();
    type("ㄐ");
    fireEvent.keyDown(input(), { key: "Enter", isComposing: true });
    fireEvent.keyDown(input(), { key: "Enter", shiftKey: true });

    expect(spoken()).toEqual([]);
    expect(input()).toHaveValue("ㄐ");
  });
});

describe("while a run is active", () => {
  const running = (extra: Parameters<typeof storedMessage>[3]) => ({
    messages: [storedMessage(1, "user", "檢查期中考"), storedMessage(2, "assistant", "", extra)],
    activeRun: agentRun("running"),
  });
  const progress = () =>
    within(screen.getByRole("list", { name: "進度" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent);

  it("lists the plan", async () => {
    await renderConversation(
      running({
        todoItems: [
          { id: "1", label: "讀取題目", status: "success" },
          { id: "2", label: "檢查配分", status: "in_progress" },
        ],
        toolExecutions: [{ toolCallId: "a", toolName: "qjudge_exam" }],
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "進度" }));
    expect(progress()).toEqual(["讀取題目", "檢查配分"]);
    expect(within(screen.getByRole("list", { name: "進度" })).queryByRole("list")).not.toBeInTheDocument();
  });

  it("lists its own steps when there is no plan, without those of subagents", async () => {
    await renderConversation(
      running({
        toolExecutions: [
          { toolCallId: "a", toolName: "qjudge_exam" },
          { toolCallId: "b", toolName: "task", isRunning: true },
          { toolCallId: "c", toolName: "qjudge_grading", isRunning: true, parentToolCallId: "b" },
        ],
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "進度" }));
    expect(progress()).toEqual(["處理題目", "分頭處理"]);
  });

  it("shares one control for stopping and sending a follow-up", async () => {
    const cancelRun = vi.fn(async () => agentRun("cancelled"));
    await renderConversation({ ...running({}), base: { cancelRun } });

    const action = screen.getByRole("button", { name: "停止" });
    expect(screen.queryByRole("button", { name: "送出" })).not.toBeInTheDocument();
    type("下一件事");
    expect(sendButton()).toBe(action);
    expect(sendButton()).toBeEnabled();
    type("");
    expect(action).toHaveAccessibleName("停止");
    fireEvent.click(action, { detail: 2 });
    expect(cancelRun).not.toHaveBeenCalled();
    fireEvent.click(action);
    expect(cancelRun).toHaveBeenCalledWith("run-1");
    await waitFor(() => expect(sendButton()).toBeDisabled());
  });

  it("still offers to stop after stopping failed", async () => {
    await renderConversation({ ...running({}), base: { cancelRun: () => Promise.reject(new Error("offline")) } });
    fireEvent.click(screen.getByRole("button", { name: "停止" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("無法停止");
    expect(screen.getByRole("button", { name: "停止" })).toBeEnabled();
  });

  it("sends the same request again after the run failed", async () => {
    const startRun = vi.fn(async () => agentRun("running", { id: "run-2" }));
    const agent = await renderConversation({ ...running({}), base: { startRun } });
    await waitFor(() => expect(agent.stream.callbacks).not.toBeNull());
    act(() => agent.failRun());

    expect(await screen.findByRole("alert")).toHaveTextContent("小米沒有完成");
    fireEvent.click(screen.getByRole("button", { name: "重試" }));

    await waitFor(() => expect(startRun).toHaveBeenCalledWith(SESSION_ID, "檢查期中考", expect.anything()));
  });
});

describe("a question", () => {
  const asking = {
    messages: [storedMessage(1, "user", "檢查考試"), storedMessage(2, "assistant", "")],
    activeRun: agentRun("awaiting_user_answer", {
      questionPayload: { question: "要檢查哪一份？", input_type: "choice", options: ["期中考", "期末考"] },
    }),
  };

  it("takes one of its options", async () => {
    const submitRunAnswer = vi.fn(async () => agentRun("running", { kind: "resume" }));
    await renderConversation({ ...asking, base: { submitRunAnswer } });

    expect(await screen.findByText("要檢查哪一份？")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "期末考" }));

    await waitFor(() => expect(submitRunAnswer).toHaveBeenCalledWith("run-1", "期末考"));
    await waitFor(() => expect(screen.queryByText("要檢查哪一份？")).not.toBeInTheDocument());
  });

  it("takes a typed answer", async () => {
    const submitRunAnswer = vi.fn(async () => agentRun("running", { kind: "resume" }));
    await renderConversation({ ...asking, base: { submitRunAnswer } });
    await screen.findByText("要檢查哪一份？");
    type("兩份都要");
    fireEvent.click(sendButton());

    await waitFor(() => expect(submitRunAnswer).toHaveBeenCalledWith("run-1", "兩份都要"));
    await waitFor(() => expect(input()).toHaveValue(""));
  });

  it("reloads a question answered elsewhere without replaying the old answer", async () => {
    const submitRunAnswer = vi.fn().mockRejectedValueOnce(Object.assign(new Error(), { status: 409 }))
      .mockResolvedValue(agentRun("running", { kind: "resume" }));
    const agent = await renderConversation({ ...asking, base: { submitRunAnswer } });
    const old = await screen.findByRole("button", { name: "期末考" });
    agent.state.activeRun = agentRun("awaiting_user_answer", {
      pauseSequence: 12,
      questionPayload: { question: "要保留配分嗎？", input_type: "choice", options: ["保留", "重配"] },
    });
    fireEvent.click(old);
    const refresh = await screen.findByRole("button", { name: "重新載入" });
    expect(old).toBeDisabled();
    fireEvent.click(refresh);
    const next = await screen.findByRole("button", { name: "保留" });
    expect(submitRunAnswer).toHaveBeenCalledTimes(1);
    fireEvent.click(next);
    await waitFor(() => expect(submitRunAnswer).toHaveBeenLastCalledWith(
      agent.state.activeRun?.id, "保留", agent.state.activeRun?.pauseSequence,
    ));
  });

  it("keeps a typed answer that did not get through", async () => {
    await renderConversation({ ...asking, base: { submitRunAnswer: () => Promise.reject(new Error("offline")) } });
    await screen.findByText("要檢查哪一份？");
    type("兩份都要");
    fireEvent.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("回答沒有送出");
    await waitFor(() => {
      expect(input()).toHaveValue("兩份都要");
      expect(sendButton()).toBeEnabled();
    });
  });
});

describe("the menu", () => {
  it("goes back to the classrooms", async () => {
    await renderConversation();
    const menu = await openMenu();
    expect(within(menu).queryByRole("menuitem", { name: "重新開始" })).toBeNull();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "回到教室" }));

    expect(await screen.findByText("Classrooms page")).toBeInTheDocument();
  });

  it.each([
    ["a run is active", agentRun("running")],
    ["a decision is awaited", agentRun("awaiting_approval", { pauseSequence: 3, approvalPayload: { action_requests: [] } })],
  ])("can start over after confirmation while %s", async (_case, activeRun) => {
    await renderConversation({ messages: storedTurns(1, 2), activeRun });
    await screen.findByRole("button", { name: "停止" });
    const dialog = await openRestartDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "重新開始" }));
    await waitFor(() => expect(spoken()).toEqual([]));
  });

  it("restarts only after confirmation", async () => {
    const agent = await renderConversation({ messages: storedTurns(1, 2) });
    const restart = vi.spyOn(agent.repository, "restart");
    const dialog = await openRestartDialog();
    expect(restart).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "重新開始" }));

    await waitFor(() => expect(spoken()).toEqual([]));
    expect(restart).toHaveBeenCalledTimes(1);
  });

  it("keeps the conversation when restarting failed", async () => {
    await renderConversation({
      messages: storedTurns(1, 2),
      agent: { restart: () => Promise.reject(new Error("busy")) },
    });
    type("還沒送出的草稿");
    fireEvent.click(within(await openRestartDialog()).getByRole("button", { name: "重新開始" }));

    expect(await screen.findByText("無法重新開始")).toBeVisible();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "關閉" }));
    await waitFor(() => expect(input()).toHaveValue("還沒送出的草稿"));
    expect(spoken()).toHaveLength(2);
  });
});

describe("older messages", () => {
  it("load at the top without moving the message being read", async () => {
    const getMessagesBefore = vi.fn(async () => storedTurns(1, 50));
    await renderConversation({ messages: storedTurns(51, 100), agent: { getMessagesBefore } });
    scrollToTop();

    expect(await screen.findByText("問題 1")).toBeInTheDocument();
    expect(getMessagesBefore).toHaveBeenCalledWith(51);
    expect(spoken()).toHaveLength(100);
    expect(conversation().scrollTop).toBe(50 * 100);

    scrollToTop();
    expect(getMessagesBefore).toHaveBeenCalledTimes(1);
  });

  it("stay on the page when the latest messages move on", async () => {
    const agent = await renderConversation({
      messages: storedTurns(51, 100),
      agent: { getMessagesBefore: async () => storedTurns(1, 50) },
    });
    scrollToTop();
    await screen.findByText("問題 1");
    type("問題 101");
    fireEvent.click(sendButton());
    await screen.findByRole("button", { name: "停止" });
    act(() => agent.completeRun(storedTurns(53, 102)));

    expect(await screen.findByText("回覆 102")).toBeInTheDocument();
    expect(spoken().map(([, text]) => text)).toEqual(storedTurns(1, 102).map(({ content }) => content));
  });

  it("reload the conversation when another device restarted it", async () => {
    const agent = await renderConversation({ messages: storedTurns(51, 100) });
    vi.spyOn(agent.repository, "getMessagesBefore").mockResolvedValue(storedTurns(1, 2, "agent-2"));
    agent.state.sessionId = "agent-2";
    agent.state.messages = storedTurns(1, 2, "agent-2");
    type("還沒送出的字");
    scrollToTop();

    await waitFor(() => expect(spoken()).toEqual([["你", "問題 1"], ["小米", "回覆 2"]]));
    expect(input()).toHaveValue("還沒送出的字");
  });

  it("reload the conversation when they are missing", async () => {
    const agent = await renderConversation({ messages: storedTurns(51, 100) });
    agent.state.sessionId = "agent-2";
    agent.state.messages = [];
    scrollToTop();

    await waitFor(() => expect(spoken()).toEqual([]));
  });

  it("do not replace the page that took this one's place meanwhile", async () => {
    let answer = () => {};
    const getMessagesBefore = vi.fn(() => new Promise<never[]>((resolve) => (answer = () => resolve([]))));
    await renderConversation({ messages: storedTurns(51, 100), agent: { getMessagesBefore } });
    scrollToTop();
    await waitFor(() => expect(getMessagesBefore).toHaveBeenCalledTimes(1));
    fireEvent.click(within(await openRestartDialog()).getByRole("button", { name: "重新開始" }));
    await waitFor(() => expect(spoken()).toEqual([]));
    await settleFrames();
    const next = input();

    answer();
    await settleFrames();
    expect(input()).toBe(next);
  });

  it("can be loaded again after a failure", async () => {
    const getMessagesBefore = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(storedTurns(1, 50));
    await renderConversation({ messages: storedTurns(51, 100), agent: { getMessagesBefore } });
    scrollToTop();
    expect(await screen.findByText("更早的訊息載入失敗")).toBeInTheDocument();
    fireEvent.scroll(conversation());
    expect(getMessagesBefore).toHaveBeenCalledTimes(1);

    conversation().scrollTop = 400;
    fireEvent.scroll(conversation());
    scrollToTop();

    expect(await screen.findByText("問題 1")).toBeInTheDocument();
  });
});

describe("a conversation that cannot be loaded", () => {
  it("offers to load it again", async () => {
    let online = false;
    const agent = createFakeAgent({ messages: storedTurns(1, 2) });
    const open = agent.repository.open;
    await renderConversation({
      agent: { open: () => (online ? open() : Promise.reject(new Error("offline"))) },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("對話載入失敗");
    type("檢查");
    expect(sendButton()).toBeDisabled();

    online = true;
    fireEvent.click(screen.getByRole("button", { name: "重新載入" }));

    expect(await screen.findByText("回覆 2")).toBeInTheDocument();
  });
});

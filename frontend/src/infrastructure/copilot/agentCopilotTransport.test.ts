import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatbotRepository } from "@/core/ports/chatbot.repository";
import type { ChatRun, ChatSession, StreamCallbacks } from "@/core/types/chatbot.types";
import type { AgentSessionRepository } from "@/infrastructure/api/repositories/agentSession.repository";
import {
  assertCopilotTransportCapabilities,
  type CopilotRun,
  type CopilotRunEvent,
  type CopilotTransport,
} from "@copilot";
import { agentCopilotStorage, createAgentCopilotTransport } from "./agentCopilotTransport";
import { createQJudgeCopilotTransport } from "./qJudgeCopilotTransport";

const session: ChatSession = {
  id: "agent-1",
  title: "",
  createdAt: new Date("2026-12-25T00:00:00Z"),
  updatedAt: new Date("2026-12-25T01:00:00Z"),
  messages: [
    {
      id: "agent-1:2",
      role: "assistant",
      content: "Checked",
      timestamp: new Date("2026-12-25T00:00:00Z"),
      runId: "run-1",
      lastEventSeq: 9,
    },
  ],
};

const pausedRun: ChatRun = {
  id: "run-1",
  sessionId: session.id,
  status: "awaiting_approval",
  kind: "chat",
  modelId: "model-1",
  lastEventSeq: 12,
  pauseSequence: 12,
  approvalPayload: { action_requests: [{ name: "qjudge_exam" }] },
};

const resumedRun: ChatRun = {
  id: "run-1",
  sessionId: session.id,
  status: "queued",
  kind: "resume",
  modelId: "model-1",
  lastEventSeq: 12,
};

function setup(options: {
  activeRun?: ChatRun | null;
  base?: Partial<ChatbotRepository>;
  agent?: Partial<AgentSessionRepository>;
} = {}) {
  const base: ChatbotRepository = {
    getSessions: vi.fn(),
    getSession: vi.fn(),
    createSession: vi.fn(),
    createBackendSession: vi.fn(),
    deleteSession: vi.fn(),
    renameSession: vi.fn(),
    startRun: vi.fn().mockResolvedValue({ ...resumedRun, status: "running", lastEventSeq: 0 }),
    getActiveRuns: vi.fn(),
    getChatRun: vi.fn(),
    subscribeRunEvents: vi.fn(() => new Promise<void>(() => {})),
    cancelRun: vi.fn(),
    submitRunApproval: vi.fn().mockResolvedValue(resumedRun),
    submitRunAnswer: vi.fn(),
    getModels: vi.fn(),
    ...options.base,
  };
  const snapshot = { session, activeRun: options.activeRun ?? null };
  const agent: AgentSessionRepository = {
    open: vi.fn().mockResolvedValue(snapshot),
    restart: vi.fn().mockResolvedValue(snapshot),
    getMessagesBefore: vi.fn().mockResolvedValue([]),
    submitDecisions: vi.fn().mockResolvedValue(resumedRun),
    ...options.agent,
  };
  return { base, agent, transport: createAgentCopilotTransport(base, agent) };
}

const observe = () => {
  const events: CopilotRunEvent[] = [];
  return {
    events,
    observer: {
      next: (event: CopilotRunEvent) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    },
  };
};

/** Streams the resumed reply as the repository does: cumulative content. */
const streamText = async (_run: ChatRun, callbacks: StreamCallbacks) => {
  callbacks.onMessageUpdate?.({ content: "Sa" }, 14);
  callbacks.onMessageUpdate?.({ content: "Saved" }, 15);
  await new Promise<void>(() => {});
};

/** Loads a paused run as a page reload does, resumes it and returns its events. */
async function resumeLoadedRun(
  transport: CopilotTransport,
  resume: () => Promise<CopilotRun>,
): Promise<CopilotRunEvent[]> {
  await transport.getSession(session.id);
  await transport.getActiveRun!(session.id);
  const { events, observer } = observe();
  transport.subscribeRun(await resume(), observer);
  return events;
}

describe("createAgentCopilotTransport", () => {
  it("lists only the agent conversation, from one request", async () => {
    const { base, agent, transport } = setup({ activeRun: pausedRun });

    const sessions = await transport.listSessions();

    expect(sessions).toMatchObject([
      {
        id: session.id,
        metadata: { activeRunId: "run-1", activeRunStatus: "awaiting-approval" },
      },
    ]);
    expect(agent.open).toHaveBeenCalledOnce();
    expect(base.getSessions).not.toHaveBeenCalled();
    expect(base.getActiveRuns).not.toHaveBeenCalled();
  });

  it("bootstraps from one snapshot and checks the server again on reattach", async () => {
    const open = vi.fn()
      .mockResolvedValueOnce({ session, activeRun: pausedRun })
      .mockResolvedValue({ session, activeRun: null });
    const { transport } = setup({ agent: { open } });
    const options = { initialLoad: {} };
    const [listed] = await transport.listSessions(options);
    const loaded = await transport.getSession(listed.id, options);
    const run = await transport.getActiveRun!(loaded.id, options);
    expect(open).toHaveBeenCalledOnce();
    expect(loaded.metadata?.restoredApproval).toBe("run-1:12");
    expect(run).toMatchObject({ id: pausedRun.id, lastSequence: 9 });
    expect(await transport.getActiveRun!(loaded.id)).toBeNull();
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("isolates overlapping initial loads and refreshes the same conversation after sending", async () => {
    const newer = { ...session, id: "agent-2" };
    const open = vi.fn()
      .mockResolvedValueOnce({ session, activeRun: pausedRun })
      .mockResolvedValueOnce({ session: newer, activeRun: null })
      .mockResolvedValue({ session, activeRun: resumedRun });
    const { transport } = setup({ agent: { open } });
    const first = { initialLoad: {} };
    const second = { initialLoad: {} };
    await Promise.all([transport.listSessions(first), transport.listSessions(second)]);
    expect((await transport.getSession(newer.id, second)).id).toBe(newer.id);
    expect((await transport.getSession(session.id, first)).id).toBe(session.id);
    expect(open).toHaveBeenCalledTimes(2);
    await transport.startRun({ sessionId: session.id, text: "再看一次" });
    expect((await transport.getSession(session.id)).metadata?.restoredApproval).toBeUndefined();
    expect(open).toHaveBeenCalledTimes(3);
  });

  it("reads the conversation again for each later request", async () => {
    const { agent, transport } = setup();

    await transport.listSessions();
    await transport.getSession(session.id);
    await transport.getActiveRun!(session.id);

    expect(agent.open).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["queued", true],
    ["running", true],
    ["awaiting_approval", true],
    ["awaiting_user_answer", true],
    // A run that has not written anything yet.
    [undefined, true],
    ["completed", undefined],
    ["failed", undefined],
    ["cancelled", undefined],
  ] as const)("tells whether the last reply of a run that is %s was still open", async (runStatus, isReplyOpen) => {
    const messages = [{ ...session.messages[0], runStatus }];
    const { transport } = setup({
      agent: { open: vi.fn().mockResolvedValue({ session: { ...session, messages }, activeRun: null }) },
    });

    expect((await transport.getSession(session.id)).metadata?.isReplyOpen).toBe(isReplyOpen);
  });

  it("reports a conversation that was replaced elsewhere as not found", async () => {
    const { base, transport } = setup();

    await expect(transport.getSession("agent-0")).rejects.toMatchObject({
      code: "not-found",
      operation: "load-session",
    });
    expect(base.getSession).not.toHaveBeenCalled();
  });

  it("opens the agent conversation instead of creating a chat session", async () => {
    const { base, transport } = setup();

    await expect(transport.createSession()).resolves.toMatchObject({ id: session.id });
    expect(base.createBackendSession).not.toHaveBeenCalled();
  });

  it("refuses to rename or delete the conversation, without calling the chat endpoints", async () => {
    const { base, transport } = setup();

    await expect(transport.renameSession(session.id, "Exam")).rejects.toMatchObject({
      operation: "update-session",
    });
    await expect(transport.deleteSession(session.id)).rejects.toMatchObject({
      operation: "update-session",
    });
    expect(base.renameSession).not.toHaveBeenCalled();
    expect(base.deleteSession).not.toHaveBeenCalled();
  });

  it("does not offer attachments", () => {
    const { transport } = setup();

    expect(transport.capabilities.attachments).toBe(false);
    expect(transport.uploadAttachment).toBeUndefined();
    expect(() => assertCopilotTransportCapabilities(transport)).not.toThrow();
  });

  it("reloads the agent conversation when a run ends", async () => {
    // The real repository reads the final session through its own getSession.
    const subscribeRunEvents = vi.fn(async function (
      this: ChatbotRepository,
      run: ChatRun,
      callbacks: StreamCallbacks,
    ) {
      callbacks.onRunStatus?.("completed", 13);
      callbacks.onComplete?.(await this.getSession(run.sessionId), 13);
    });
    const { base, transport } = setup({ base: { subscribeRunEvents } });
    const { observer } = observe();

    transport.subscribeRun(
      await transport.startRun({ sessionId: session.id, text: "Hi" }),
      observer,
    );

    await vi.waitFor(() =>
      expect(observer.complete).toHaveBeenCalledWith(
        expect.objectContaining({ id: session.id }),
      ),
    );
    expect(base.getSession).not.toHaveBeenCalled();
  });

  describe("pause sequence", () => {
    it("comes from the run when it is loaded already paused", async () => {
      const { transport } = setup({ activeRun: pausedRun });
      await transport.getSession(session.id);

      const run = await transport.getActiveRun!(session.id);

      // lastSequence is the replay cursor of the loaded message, not the pause.
      expect(run).toMatchObject({
        lastSequence: 9,
        approvalRequest: { pauseSequence: 12 },
      });
    });

    it("comes from the live awaiting_approval event", async () => {
      const subscribeRunEvents = vi.fn(async (_run: ChatRun, callbacks: StreamCallbacks) => {
        callbacks.onAwaitingApproval?.({ actionRequests: [{ name: "qjudge_exam" }] }, 21);
        await new Promise<void>(() => {});
      });
      const { transport } = setup({ base: { subscribeRunEvents } });
      const { events, observer } = observe();

      transport.subscribeRun(
        await transport.startRun({ sessionId: session.id, text: "Hi" }),
        observer,
      );

      expect(events).toMatchObject([
        { type: "awaiting-approval", request: { pauseSequence: 21 } },
      ]);
    });
  });

  describe("submitApproval", () => {
    const decisions = [{ type: "approve" as const }];

    it("sends per-request decisions with the pause of the reviewed request", async () => {
      const { base, agent, transport } = setup({ activeRun: { ...pausedRun, pauseSequence: 30 } });
      await transport.getSession(session.id);
      await transport.getActiveRun!(session.id);

      // The run has moved on to a later pause; the reviewed one was 12.
      const run = await transport.submitApproval!("run-1", { decisions, pauseSequence: 12 });

      expect(agent.submitDecisions).toHaveBeenCalledExactlyOnceWith("run-1", decisions, 12);
      expect(base.submitRunApproval).not.toHaveBeenCalled();
      expect(run).toMatchObject({ id: "run-1", status: "queued" });
    });

    it.each(["approve", "reject"] as const)("refuses a plain %s, which names no pause", async (decision) => {
      const { base, agent, transport } = setup();

      await expect(transport.submitApproval!("run-1", decision)).rejects.toMatchObject({
        operation: "submit-approval",
      });

      expect(base.submitRunApproval).not.toHaveBeenCalled();
      expect(agent.submitDecisions).not.toHaveBeenCalled();
    });

    it("keeps streaming into the loaded message", async () => {
      const { transport } = setup({ activeRun: pausedRun, base: { subscribeRunEvents: streamText } });

      const events = await resumeLoadedRun(transport, () =>
        transport.submitApproval!("run-1", { decisions, pauseSequence: 12 }),
      );

      expect(events.map((event) => "messageId" in event && event.messageId)).toEqual(["agent-1:2", "agent-1:2"]);
    });

    it("keeps the server code of a refused submission", async () => {
      const refused = Object.assign(new Error("Refused."), {
        status: 409,
        envelope: { error: { code: "RUN_STATE_CONFLICT" } },
      });
      const { transport } = setup({
        agent: { submitDecisions: vi.fn().mockRejectedValue(refused) },
      });

      await expect(
        transport.submitApproval!("run-1", { decisions, pauseSequence: 12 }),
      ).rejects.toMatchObject({
        operation: "submit-approval",
        cause: { status: 409, envelope: { error: { code: "RUN_STATE_CONFLICT" } } },
      });
    });
  });
});

describe("answering a question after a reload", () => {
  const askingRun: ChatRun = {
    ...resumedRun,
    status: "awaiting_user_answer",
    kind: "chat",
    questionPayload: { question: "Which exam?" },
  };
  const submitRunAnswer = () => vi.fn().mockResolvedValue(resumedRun);

  it("keeps streaming into the loaded message", async () => {
    const { base, transport } = setup({
      activeRun: askingRun,
      base: { subscribeRunEvents: streamText, submitRunAnswer: submitRunAnswer() },
    });

    const events = await resumeLoadedRun(transport, () =>
      transport.submitAnswer!("run-1", "Midterm"),
    );

    expect(base.submitRunAnswer).toHaveBeenCalledExactlyOnceWith("run-1", "Midterm");
    expect(events).toMatchObject([
      { type: "text-delta", messageId: "agent-1:2", delta: "Sa", resumeSequence: 14 },
      { type: "text-delta", messageId: "agent-1:2", delta: "ved", resumeSequence: 15 },
    ]);
  });

  it("answers the displayed question even when the replay cursor differs", async () => {
    const paused = { ...askingRun, pauseSequence: 7 };
    const { base, transport } = setup({
      activeRun: paused, base: { submitRunAnswer: submitRunAnswer() },
    });
    const loaded = await transport.getActiveRun!(session.id);
    await transport.submitAnswer!(paused.id, "Midterm", loaded?.questionRequest?.pauseSequence);
    expect(base.submitRunAnswer).toHaveBeenCalledExactlyOnceWith(paused.id, "Midterm", paused.pauseSequence);
  });

  it("keeps the server code of a refused answer", async () => {
    const refused = Object.assign(new Error("Refused."), {
      status: 409,
      envelope: { error: { code: "RUN_STATE_CONFLICT" } },
    });
    const { transport } = setup({
      base: { submitRunAnswer: vi.fn().mockRejectedValue(refused) },
    });

    await expect(transport.submitAnswer!("run-1", "Midterm")).rejects.toMatchObject({
      operation: "submit-answer",
      cause: { status: 409, envelope: { error: { code: "RUN_STATE_CONFLICT" } } },
    });
  });

  it("leaves the chat transport as it was", async () => {
    const { base } = setup({
      base: {
        getSession: vi.fn().mockResolvedValue(session),
        getActiveRuns: vi.fn().mockResolvedValue([askingRun]),
        subscribeRunEvents: streamText,
        submitRunAnswer: submitRunAnswer(),
      },
    });
    const chat = createQJudgeCopilotTransport(base, vi.fn());

    const events = await resumeLoadedRun(chat, () => chat.submitAnswer!("run-1", "Midterm"));

    // The chat still forgets the loaded message id here.
    expect(events.map((event) => "messageId" in event && event.messageId)).toEqual([
      "run-run-1-assistant",
      "run-run-1-assistant",
    ]);
  });
});

describe("agentCopilotStorage", () => {
  // The shared setup replaces localStorage with bare mocks that store nothing.
  const values = new Map<string, string>();
  const storage = vi.mocked(localStorage);

  beforeEach(() => {
    values.clear();
    storage.getItem.mockImplementation((key) => values.get(key) ?? null);
    storage.setItem.mockImplementation((key, value) => void values.set(key, value));
    storage.removeItem.mockImplementation((key) => void values.delete(key));
  });
  afterEach(() => {
    storage.getItem.mockReset();
    storage.setItem.mockReset();
    storage.removeItem.mockReset();
  });

  it("keeps the chat panel's own preferences unchanged", () => {
    values.set("copilot:last-session-id", "old");

    agentCopilotStorage.set("copilot:last-session-id", "a");

    expect(Object.fromEntries(values)).toEqual({
      "copilot:last-session-id": "old",
      "agent:copilot:last-session-id": "a",
    });
    expect(agentCopilotStorage.get("copilot:last-session-id")).toBe("a");

    agentCopilotStorage.remove("copilot:last-session-id");

    expect(agentCopilotStorage.get("copilot:last-session-id")).toBeNull();
    expect(Object.fromEntries(values)).toEqual({ "copilot:last-session-id": "old" });
  });
});

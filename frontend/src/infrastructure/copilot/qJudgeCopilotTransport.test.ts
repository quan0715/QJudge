import { describe, expect, it, vi } from "vitest";
import type { ChatbotRepository } from "@/core/ports/chatbot.repository";
import type {
  ChatMessage,
  ChatRun,
  ChatSession,
  StreamCallbacks,
} from "@/core/types/chatbot.types";
import type {
  CopilotError,
  CopilotRunEvent,
  CopilotSession,
} from "@copilot";
import type { ArtifactRecord } from "@/infrastructure/api/repositories/artifact.repository";
import {
  MemoryCopilotTransport,
  runCopilotTransportContract,
  type CopilotTransportContractSubject,
} from "@copilot/testing";
import {
  mapArtifactRecordToCopilotAttachment,
  mapChatApprovalToCopilot,
  mapChatMessageToCopilot,
  mapChatRunToCopilot,
  mapCopilotRunToChat,
  mapQJudgeError,
} from "./chatbotCopilotMapper";
import { createQJudgeCopilotTransport } from "./qJudgeCopilotTransport";

const legacySession: ChatSession = {
  id: "session-1",
  title: "Session",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T01:00:00Z"),
  messages: [],
};

const legacyRun: ChatRun = {
  id: "run-1",
  sessionId: legacySession.id,
  status: "running",
  kind: "chat",
  modelId: "model-1",
  lastEventSeq: 4,
  assistantMessageId: 42,
};

function createRepository(
  overrides: Partial<ChatbotRepository> = {},
): ChatbotRepository {
  return {
    getSessions: vi.fn().mockResolvedValue([legacySession]),
    getSession: vi.fn().mockResolvedValue(legacySession),
    createSession: vi.fn().mockResolvedValue(legacySession),
    createBackendSession: vi.fn().mockResolvedValue({ id: legacySession.id, status: "ready" }),
    deleteSession: vi.fn().mockResolvedValue(undefined),
    renameSession: vi.fn().mockResolvedValue(legacySession),
    startRun: vi.fn().mockResolvedValue(legacyRun),
    getActiveRuns: vi.fn().mockResolvedValue([legacyRun]),
    subscribeRunEvents: vi.fn().mockResolvedValue(undefined),
    cancelRun: vi.fn().mockResolvedValue({ ...legacyRun, status: "cancelled" }),
    submitRunApproval: vi.fn().mockResolvedValue({ ...legacyRun, status: "running" }),
    submitRunAnswer: vi.fn().mockResolvedValue({ ...legacyRun, status: "running" }),
    getModels: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

function toLegacySession(session: CopilotSession): ChatSession {
  return {
    id: session.id,
    title: session.title,
    createdAt: new Date(session.createdAt),
    updatedAt: new Date(session.updatedAt),
    messages: [],
    context: session.metadata,
  };
}

function createQJudgeContractSubject(): CopilotTransportContractSubject {
  const memory = new MemoryCopilotTransport();
  const textByRun = new Map<string, string>();
  const repository: ChatbotRepository = {
    async getSessions() {
      return Promise.all(
        (await memory.listSessions()).map(async (session) =>
          toLegacySession(await memory.getSession(session.id)),
        ),
      );
    },
    async getSession(sessionId) {
      return toLegacySession(await memory.getSession(String(sessionId)));
    },
    async createSession() {
      return toLegacySession(await memory.createSession());
    },
    async createBackendSession() {
      const session = await memory.createSession();
      return { id: session.id, status: "ready" };
    },
    async deleteSession(sessionId) {
      await memory.deleteSession(String(sessionId));
    },
    async renameSession(sessionId, title) {
      await memory.renameSession(String(sessionId), title);
      return toLegacySession(await memory.getSession(String(sessionId)));
    },
    async startRun(sessionId, content, options) {
      return mapCopilotRunToChat(
        await memory.startRun({
          sessionId: String(sessionId),
          text: content,
          modelId: options?.modelOverride,
        }),
      );
    },
    async getActiveRuns() {
      const runs = [];
      for (const session of await memory.listSessions()) {
        const run = await memory.getActiveRun(session.id);
        if (run) runs.push(mapCopilotRunToChat(run));
      }
      return runs;
    },
    subscribeRunEvents(run, callbacks, options) {
      return new Promise<void>((resolve) => {
        const subscription = memory.subscribeRun(mapChatRunToCopilot(run), {
          next(event) {
            if (event.type === "text-delta") {
              const content = `${textByRun.get(run.id) ?? ""}${event.delta}`;
              textByRun.set(run.id, content);
              callbacks.onMessageUpdate?.({
                content,
                lastEventSeq: event.sequence,
              }, event.resumeSequence);
            } else if (event.type === "awaiting-approval") {
              callbacks.onAwaitingApproval?.({
                actionRequests: event.request.actions.map((action) => ({
                  name: action.name,
                  args: action.arguments,
                })),
                reviewConfigs: [
                  {
                    actionName: event.request.actions[0]?.name ?? "action",
                    allowedDecisions: event.request.allowedDecisions,
                  },
                ],
              }, event.resumeSequence);
            } else if (event.type === "awaiting-answer") {
              callbacks.onAwaitingUserAnswer?.({
                question: event.request.question,
                inputType: event.request.input,
                options: event.request.options,
              }, event.resumeSequence);
            } else if (event.type === "run-status") {
              callbacks.onComplete?.(legacySession, event.resumeSequence);
            }
          },
          error(error) {
            callbacks.onError?.(error.message ?? error.code);
            resolve();
          },
          complete() {
            resolve();
          },
        });
        options?.signal?.addEventListener(
          "abort",
          () => {
            subscription.close();
            resolve();
          },
          { once: true },
        );
      });
    },
    async cancelRun(runId) {
      return mapCopilotRunToChat(await memory.cancelRun(runId));
    },
    async submitRunApproval(runId, decision) {
      return mapCopilotRunToChat(await memory.submitApproval(runId, decision));
    },
    async submitRunAnswer(runId, answer) {
      return mapCopilotRunToChat(await memory.submitAnswer(runId, answer));
    },
    async getModels() {
      return [];
    },
  };
  const upload = async (sessionId: string, file: File): Promise<ArtifactRecord> => ({
    artifact_id: `artifact-${file.name}`,
    session_id: sessionId,
    produced_by_run_id: null,
    step: "user_upload",
    filename: file.name,
    content_type: file.type,
    size_bytes: file.size,
    checksum: "private",
    metadata: {},
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  });
  const transport = createQJudgeCopilotTransport(repository, upload);
  return Object.assign(transport, {
    emit(runId: string, event: CopilotRunEvent) {
      memory.emit(runId, event);
    },
    fail(runId: string, error: CopilotError) {
      memory.fail(runId, error);
    },
  });
}

runCopilotTransportContract(createQJudgeContractSubject);

describe("chatbotCopilotMapper", () => {
  it("preserves the backend assistant message identity on a portable run", () => {
    expect(mapChatRunToCopilot(legacyRun)).toMatchObject({
      id: legacyRun.id,
      assistantMessageId: "42",
    });
  });

  it("preserves aggregate-scoped assistant message ids in both directions", () => {
    const assistantMessageId = `${legacySession.id}:2`;

    const portable = mapChatRunToCopilot({
      ...legacyRun,
      assistantMessageId,
    });

    expect(portable.assistantMessageId).toBe(assistantMessageId);
    expect(mapCopilotRunToChat(portable).assistantMessageId).toBe(
      assistantMessageId,
    );
  });

  it.each([
    [404, "not-found", false],
    [403, "forbidden", false],
    [503, "transport-error", true],
  ] as const)("maps HTTP %s to %s", (status, code, recoverable) => {
    const cause = Object.assign(new Error(`HTTP ${status}`), { status });

    expect(mapQJudgeError("load-session", cause)).toMatchObject({
      code,
      operation: "load-session",
      recoverable,
    });
  });

  it("rejects all-invalid actions in shared and persisted approval mapping", () => {
    const request = {
      actionRequests: [
        { name: "   ", args: { ignored: true } },
        { name: "\t", args: { alsoIgnored: true } },
      ],
    };

    expect(mapChatApprovalToCopilot(request)).toBeNull();
    expect(
      mapChatRunToCopilot({
        ...legacyRun,
        status: "awaiting_approval",
        approvalPayload: {
          action_requests: request.actionRequests,
        },
      }).approvalRequest,
    ).toBeUndefined();
  });

  it("preserves a persisted approval when mapping an awaiting run", () => {
    expect(
      mapChatRunToCopilot({
        ...legacyRun,
        status: "awaiting_approval",
        approvalPayload: {
          action_requests: [
            { name: "deploy", args: { environment: "staging" } },
          ],
          review_configs: [
            {
              action_name: "deploy",
              allowed_decisions: ["approve", "reject", "unsupported"],
            },
          ],
        },
      }),
    ).toMatchObject({
      status: "awaiting-approval",
      approvalRequest: {
        actions: [
          { name: "deploy", arguments: { environment: "staging" } },
        ],
        allowedDecisions: ["approve", "reject"],
      },
    });
  });

  it.each([
    {
      label: "defaults only when review configuration is absent",
      reviewConfigs: undefined,
      allowedDecisions: ["approve", "reject"],
    },
    {
      label: "keeps explicit unsupported review configuration non-actionable",
      reviewConfigs: [
        { action_name: "deploy", allowed_decisions: ["unsupported"] },
      ],
      allowedDecisions: [],
    },
  ])("$label in persisted approval mapping", ({ reviewConfigs, allowedDecisions }) => {
    expect(
      mapChatRunToCopilot({
        ...legacyRun,
        status: "awaiting_approval",
        approvalPayload: {
          action_requests: [
            { name: "  deploy  ", args: { environment: "staging" } },
            { name: "   ", args: { ignored: true } },
          ],
          review_configs: reviewConfigs,
        },
      }),
    ).toMatchObject({
      approvalRequest: {
        actions: [
          { name: "deploy", arguments: { environment: "staging" } },
        ],
        allowedDecisions,
      },
    });
  });

  it("preserves a persisted question when mapping an awaiting run", () => {
    expect(
      mapChatRunToCopilot({
        ...legacyRun,
        status: "awaiting_user_answer",
        pauseSequence: 19,
        questionPayload: {
          question: "Which rubric should I use?",
          input_type: "text",
          options: [],
        },
      }),
    ).toMatchObject({
      status: "awaiting-answer",
      questionRequest: {
        pauseSequence: 19,
        question: "Which rubric should I use?",
        input: "text",
        options: [],
      },
    });
  });

  it("maps legacy message details to portable message parts", () => {
    const message: ChatMessage = {
      id: "message-1",
      role: "assistant",
      content: "Answer",
      timestamp: new Date("2026-01-01T00:00:00Z"),
      thinkingInfo: { thinking: "Reason", signature: "legacy" },
      toolExecutions: [
        {
          toolName: "search",
          toolCallId: "tool-1",
          inputData: { query: "x" },
          result: { ok: true },
        },
      ],
      todoItems: [{ id: "todo-1", label: "Check", status: "success" }],
      verificationReports: [
        { iteration: 1, passed: true, issues: [], summary: "ok" },
      ],
    };

    expect(mapChatMessageToCopilot(message).parts).toEqual([
      { type: "text", text: "Answer" },
      { type: "reasoning", text: "Reason", state: "complete" },
      {
        type: "tool",
        toolCallId: "tool-1",
        toolName: "search",
        state: "output-ready",
        input: { query: "x" },
        output: { ok: true },
      },
      { type: "data-todo-items", data: message.todoItems },
      { type: "data-verification", data: message.verificationReports },
    ]);
  });

  it("maps a finished tool without output as terminal", () => {
    const message: ChatMessage = {
      id: "message-terminal-tool",
      role: "assistant",
      content: "",
      timestamp: new Date("2026-01-01T00:00:00Z"),
      toolExecutions: [{ toolName: "notify", toolCallId: "tool-no-output" }],
    };

    expect(mapChatMessageToCopilot(message).parts).toEqual([
      {
        type: "tool",
        toolCallId: "tool-no-output",
        toolName: "notify",
        state: "output-ready",
      },
    ]);
  });

  it("maps parentToolCallId onto tool parts", () => {
    const message: ChatMessage = {
      id: "message-subagent-tool",
      role: "assistant",
      content: "",
      timestamp: new Date("2026-01-01T00:00:00Z"),
      toolExecutions: [{ toolName: "echo", toolCallId: "C1", parentToolCallId: "T1" }],
    };

    expect(mapChatMessageToCopilot(message).parts[0]).toMatchObject({
      type: "tool",
      toolCallId: "C1",
      parentToolCallId: "T1",
    });
  });

  it("attaches subagent activity to the task part", () => {
    const message: ChatMessage = {
      id: "message-subagent-activity",
      role: "assistant",
      content: "",
      timestamp: new Date("2026-01-01T00:00:00Z"),
      toolExecutions: [{ toolName: "task", toolCallId: "T1" }],
      subagentActivity: { T1: { text: "讀取作答" } },
    };

    expect(mapChatMessageToCopilot(message).parts[0]).toMatchObject({
      toolCallId: "T1",
      activity: { text: "讀取作答" },
    });
  });

  it("keeps QJudge artifact metadata outside the public attachment", () => {
    const artifact: ArtifactRecord = {
      artifact_id: "artifact-1",
      session_id: "session-1",
      produced_by_run_id: "run-1",
      step: "user_upload",
      filename: "answer.pdf",
      content_type: "application/pdf",
      size_bytes: 123,
      checksum: "secret-checksum",
      metadata: { source: "user" },
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    expect(mapArtifactRecordToCopilotAttachment(artifact)).toEqual({
      type: "attachment",
      id: "artifact-1",
      name: "answer.pdf",
      mediaType: "application/pdf",
    });
  });
});

describe("createQJudgeCopilotTransport", () => {
  it("forwards a caller idempotency key and creates one only when omitted", async () => {
    const repository = createRepository();
    const startRun = vi.mocked(repository.startRun);
    const transport = createQJudgeCopilotTransport(repository, vi.fn());

    await transport.startRun({
      sessionId: legacySession.id,
      text: "First",
      idempotencyKey: "copilot-user-stable",
    });
    await transport.startRun({
      sessionId: legacySession.id,
      text: "Second",
    });

    expect(startRun.mock.calls[0]?.[2]).toMatchObject({
      idempotencyKey: "copilot-user-stable",
    });
    expect(startRun.mock.calls[1]?.[2]?.idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it("forwards the page context from run metadata", async () => {
    const repository = createRepository();
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const pageContext = {
      path: "/classrooms/c1",
      segments: [
        { type: "classroom" as const, label: "資工一甲", ids: { classroom_id: "c1" } },
      ],
    };

    await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
      metadata: { pageContext },
    });

    expect(vi.mocked(repository.startRun).mock.calls[0]?.[2]).toMatchObject({
      pageContext,
    });
  });

  it("enriches each session with its own active run without subscribing", async () => {
    const secondSession: ChatSession = {
      ...legacySession,
      id: "session-2",
      title: "Second",
    };
    const secondRun: ChatRun = {
      ...legacyRun,
      id: "run-2",
      sessionId: secondSession.id,
      status: "awaiting_user_answer",
    };
    const subscribeRunEvents = vi.fn().mockResolvedValue(undefined);
    const repository = createRepository({
      getSessions: vi.fn().mockResolvedValue([legacySession, secondSession]),
      getActiveRuns: vi.fn().mockResolvedValue([legacyRun, secondRun]),
      subscribeRunEvents,
    });

    const sessions = await createQJudgeCopilotTransport(
      repository,
      vi.fn(),
    ).listSessions();

    expect(sessions).toMatchObject([
      {
        id: "session-1",
        metadata: { activeRunId: "run-1", activeRunStatus: "running" },
      },
      {
        id: "session-2",
        metadata: {
          activeRunId: "run-2",
          activeRunStatus: "awaiting-answer",
        },
      },
    ]);
    expect(subscribeRunEvents).not.toHaveBeenCalled();
  });

  it("ignores an all-invalid live approval without transitioning the run", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onRunStatus?.("awaiting_approval");
          callbacks.onAwaitingApproval?.({
            actionRequests: [
              { name: "   ", args: { ignored: true } },
              { name: "\t", args: { alsoIgnored: true } },
            ],
          });
          callbacks.onComplete?.(legacySession);
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];

    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });
    await vi.waitFor(() => expect(events).toHaveLength(1));

    expect(events).toMatchObject([
      { type: "run-status", status: "completed" },
    ]);
  });

  it("does not overwrite prior status with an unvalidated generic approval", async () => {
    const failedRun = { ...legacyRun, status: "failed" as const };
    const repository = createRepository({
      startRun: vi.fn().mockResolvedValue(failedRun),
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onRunStatus?.("awaiting_approval");
          callbacks.onAwaitingApproval?.({
            actionRequests: [{ name: "   ", args: { ignored: true } }],
          });
          callbacks.onComplete?.(legacySession);
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];

    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });
    await vi.waitFor(() => expect(events).toHaveLength(1));

    expect(events).toMatchObject([{ type: "run-status", status: "failed" }]);
  });

  it.each([
    {
      label: "defaults only when review configuration is absent",
      reviewConfigs: undefined,
      allowedDecisions: ["approve", "reject"],
    },
    {
      label: "keeps explicit unsupported review configuration non-actionable",
      reviewConfigs: [
        { actionName: "publish", allowedDecisions: ["unsupported"] },
      ],
      allowedDecisions: [],
    },
  ])("$label in live approval events", async ({ reviewConfigs, allowedDecisions }) => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onRunStatus?.("awaiting_approval");
          callbacks.onAwaitingApproval?.({
            actionRequests: [
              { name: "  publish  ", args: { id: 1 } },
              { name: "   ", args: { ignored: true } },
            ],
            reviewConfigs,
          });
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];

    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });
    await vi.waitFor(() => expect(events).toHaveLength(1));

    expect(events[0]).toMatchObject({
      type: "awaiting-approval",
      request: {
        actions: [{ name: "publish", arguments: { id: 1 } }],
        allowedDecisions,
      },
    });
  });

  it("maps cumulative legacy callbacks to monotonic normalized events", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onMessageUpdate?.({ content: "Hel", lastEventSeq: 5 }, 5);
          callbacks.onMessageUpdate?.({ content: "Hello", lastEventSeq: 5 }, 5);
          callbacks.onAwaitingApproval?.({
            actionRequests: [{ name: "publish", args: { id: 1 } }],
            reviewConfigs: [
              { actionName: "publish", allowedDecisions: ["approve", "reject"] },
            ],
          }, 5);
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: unknown[] = [];

    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });
    await vi.waitFor(() => expect(events).toHaveLength(3));

    expect(events).toMatchObject([
      {
        type: "text-delta",
        delta: "Hel",
        sequence: 1,
        resumeSequence: 5,
        messageId: "42",
      },
      {
        type: "text-delta",
        delta: "lo",
        sequence: 2,
        resumeSequence: 5,
        messageId: "42",
      },
      { type: "awaiting-approval", sequence: 3, resumeSequence: 5 },
    ]);
  });

  it("publishes a tool start and finishes the same Copilot tool part", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onToolStarted?.(
            {
              toolName: "search",
              toolCallId: "tool-1",
              inputData: { query: "x" },
            },
            6,
          );
          callbacks.onMessageUpdate?.(
            {
              toolExecutions: [
                {
                  toolName: "search",
                  toolCallId: "tool-1",
                  inputData: { query: "x" },
                },
              ],
            },
            7,
          );
          await new Promise<void>(() => {});
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];

    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });
    await vi.waitFor(() => expect(events).toHaveLength(2));

    expect(events).toMatchObject([
      {
        type: "part-upsert",
        resumeSequence: 6,
        part: {
          type: "tool",
          toolName: "search",
          state: "input-ready",
        },
      },
      {
        type: "part-upsert",
        resumeSequence: 7,
        part: {
          type: "tool",
          toolName: "search",
          state: "output-ready",
        },
      },
    ]);
    const toolCallIds = events.map((event) =>
      event.type === "part-upsert" && event.part.type === "tool"
        ? event.part.toolCallId
        : null,
    );
    expect(toolCallIds[0]).toEqual(expect.any(String));
    expect(toolCallIds[1]).toBe(toolCallIds[0]);
  });

  it("upserts task part with subagent activity", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onToolStarted?.(
            { toolName: "task", toolCallId: "T1", inputData: { description: "批改 Q3" } },
            1,
          );
          callbacks.onToolStarted?.(
            { toolName: "echo", toolCallId: "C1", parentToolCallId: "T1" },
            2,
          );
          callbacks.onMessageUpdate?.(
            { subagentActivity: { T1: { text: "讀取作答" } } },
            3,
          );
          await new Promise<void>(() => {});
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({ sessionId: legacySession.id, text: "Hi" });
    const events: CopilotRunEvent[] = [];

    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });
    await vi.waitFor(() => expect(events).toHaveLength(3));

    expect(events).toMatchObject([
      { part: { toolCallId: "T1", state: "input-ready" } },
      { part: { toolCallId: "C1", parentToolCallId: "T1" } },
      {
        part: {
          toolCallId: "T1",
          state: "input-ready",
          input: { description: "批改 Q3" },
          activity: { text: "讀取作答" },
        },
      },
    ]);
  });

  it("keeps interleaved tool starts paired to their own terminal updates", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onToolStarted?.(
            {
              toolName: "search",
              toolCallId: "tool-a",
              inputData: { query: "a" },
            },
            6,
          );
          callbacks.onToolStarted?.(
            {
              toolName: "fetch",
              toolCallId: "tool-b",
              inputData: { url: "/b" },
            },
            7,
          );
          callbacks.onMessageUpdate?.(
            {
              toolExecutions: [
                {
                  toolName: "search",
                  toolCallId: "tool-a",
                  result: "A",
                },
              ],
            },
            8,
          );
          callbacks.onMessageUpdate?.(
            {
              toolExecutions: [
                {
                  toolName: "fetch",
                  toolCallId: "tool-b",
                  result: "B",
                },
              ],
            },
            9,
          );
          await new Promise<void>(() => {});
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];

    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });

    await vi.waitFor(() => expect(events).toHaveLength(4));

    expect(events).toMatchObject([
      {
        type: "part-upsert",
        part: {
          type: "tool",
          toolCallId: "tool-a",
          state: "input-ready",
          input: { query: "a" },
        },
      },
      {
        type: "part-upsert",
        part: {
          type: "tool",
          toolCallId: "tool-b",
          state: "input-ready",
          input: { url: "/b" },
        },
      },
      {
        type: "part-upsert",
        part: {
          type: "tool",
          toolCallId: "tool-a",
          state: "output-ready",
          input: { query: "a" },
          output: "A",
        },
      },
      {
        type: "part-upsert",
        part: {
          type: "tool",
          toolCallId: "tool-b",
          state: "output-ready",
          input: { url: "/b" },
          output: "B",
        },
      },
    ]);
  });

  it("normalizes live data parts and resumes from the requested sequence", async () => {
    let callbacks: StreamCallbacks | undefined;
    const subscribeRunEvents = vi.fn(
      async (_run: ChatRun, value: StreamCallbacks) => {
        callbacks = value;
        await new Promise<void>(() => {});
      },
    );
    const repository = createRepository({ subscribeRunEvents });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];

    transport.subscribeRun(
      run,
      {
        next: (event) => events.push(event),
        error: vi.fn(),
        complete: vi.fn(),
      },
      { fromSequence: 8 },
    );
    await vi.waitFor(() => expect(callbacks).toBeDefined());

    callbacks?.onSessionNotice?.("Summarizing", 9);
    callbacks?.onTodoItemsUpdate?.([
      { id: "todo-1", label: "Check", status: "in_progress" },
    ], 10);
    callbacks?.onNextTurnOptions?.([
      { label: "Continue", message: "continue" },
    ], 11);
    callbacks?.onVerificationReport?.({
      iteration: 1,
      passed: true,
      issues: [],
      summary: "ok",
    }, 12);

    expect(subscribeRunEvents).toHaveBeenCalledWith(
      expect.objectContaining({ lastEventSeq: 8 }),
      expect.any(Object),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(events).toMatchObject([
      {
        type: "run-notice",
        sequence: 1,
        resumeSequence: 9,
        notice: "Summarizing",
      },
      {
        type: "part-upsert",
        sequence: 2,
        resumeSequence: 10,
        part: { type: "data-todo-items" },
      },
      {
        type: "part-upsert",
        sequence: 3,
        resumeSequence: 11,
        part: { type: "data-next-turn-options" },
      },
      {
        type: "part-upsert",
        sequence: 4,
        resumeSequence: 12,
        part: { type: "data-verification" },
      },
    ]);
  });

  it("keeps normalized ordering separate from a shared source cursor", async () => {
    let callbacks: StreamCallbacks | undefined;
    const repository = createRepository({
      subscribeRunEvents: vi.fn(async (_run, value) => {
        callbacks = value;
        await new Promise<void>(() => {});
      }),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];
    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });
    await vi.waitFor(() => expect(callbacks).toBeDefined());

    callbacks?.onSessionNotice?.(null, 21);
    callbacks?.onAwaitingUserAnswer?.(
      { question: "Continue?", inputType: "text" },
      21,
    );
    callbacks?.onMessageUpdate?.({ content: "Next" }, 22);

    expect(events).toMatchObject([
      { type: "run-notice", sequence: 1, resumeSequence: 21 },
      { type: "awaiting-answer", sequence: 2, resumeSequence: 21, request: { pauseSequence: 21 } },
      { type: "text-delta", sequence: 3, resumeSequence: 22 },
    ]);
  });

  it("reports a recoverable interruption when the event stream ends without terminal state", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn().mockResolvedValue(undefined),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const error = vi.fn();

    transport.subscribeRun(run, {
      next: vi.fn(),
      error,
      complete: vi.fn(),
    });

    await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    expect(error.mock.calls[0]?.[0]).toMatchObject({
      operation: "subscribe-run",
      recoverable: true,
    });
  });

  it("maps upload results to public attachments", async () => {
    const artifact = {
      artifact_id: "artifact-1",
      filename: "answer.pdf",
      content_type: "application/pdf",
    } as ArtifactRecord;
    const upload = vi.fn().mockResolvedValue(artifact);
    const transport = createQJudgeCopilotTransport(createRepository(), upload);
    const file = new File(["answer"], "answer.pdf", { type: "application/pdf" });

    await expect(transport.uploadAttachment?.("session-1", file)).resolves.toEqual({
      type: "attachment",
      id: "artifact-1",
      name: "answer.pdf",
      mediaType: "application/pdf",
    });
  });

  it("preserves cancelled terminal status from the legacy callback seam", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onRunStatus?.("cancelled");
          callbacks.onComplete?.(legacySession);
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];

    transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error: vi.fn(),
      complete: vi.fn(),
    });
    await vi.waitFor(() => expect(events).toHaveLength(1));

    expect(events[0]).toMatchObject({
      type: "run-status",
      status: "cancelled",
    });
  });

  it("forwards the canonical terminal session to the public observer", async () => {
    const canonicalSession: ChatSession = {
      ...legacySession,
      title: "Canonical title",
      updatedAt: new Date("2026-01-01T02:00:00Z"),
    };
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onRunStatus?.("completed");
          callbacks.onComplete?.(canonicalSession);
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const complete = vi.fn();

    transport.subscribeRun(run, {
      next: vi.fn(),
      error: vi.fn(),
      complete,
    });
    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());

    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({
        id: canonicalSession.id,
        title: "Canonical title",
        updatedAt: canonicalSession.updatedAt,
      }),
    );
  });

  it("preserves the failed run error and canonical terminal session", async () => {
    const canonicalSession: ChatSession = {
      ...legacySession,
      title: "Canonical failed session",
      updatedAt: new Date("2026-01-01T03:00:00Z"),
    };
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onRunStatus?.("failed", 18);
          callbacks.onMessageUpdate?.(
            {
              runStatus: "failed",
              runError: "Tool execution failed",
            },
            18,
          );
          await Promise.resolve();
          callbacks.onComplete?.(canonicalSession, 18);
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];
    const error = vi.fn();
    const complete = vi.fn();
    const subscription = transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error,
      complete,
    });

    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "run-status",
      status: "failed",
      error: {
        code: "run-failed",
        message: "Tool execution failed",
        recoverable: false,
      },
    });
    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({
        id: canonicalSession.id,
        title: canonicalSession.title,
        updatedAt: canonicalSession.updatedAt,
      }),
    );
    expect(error).not.toHaveBeenCalled();
    expect(subscription.closed).toBe(true);
  });

  it("carries the AI service error code of a failed run", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onRunStatus?.("failed", 4);
          callbacks.onMessageUpdate?.(
            {
              runStatus: "failed",
              runError: "The selected AI model has no remaining provider quota.",
              runErrorCode: "MODEL_QUOTA_EXHAUSTED",
            },
            4,
          );
          await Promise.resolve();
          callbacks.onComplete?.(legacySession, 4);
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({ sessionId: legacySession.id, text: "Hi" });
    const events: CopilotRunEvent[] = [];
    const complete = vi.fn();
    transport.subscribeRun(run, { next: (event) => events.push(event), error: vi.fn(), complete });

    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());

    const failed = events[0] as Extract<CopilotRunEvent, { type: "run-status" }>;
    expect(failed.error?.cause).toMatchObject({
      envelope: { error: { code: "MODEL_QUOTA_EXHAUSTED" } },
    });
  });

  it("retains the failed run when canonical session synchronization fails", async () => {
    const repository = createRepository({
      subscribeRunEvents: vi.fn(
        async (_run: ChatRun, callbacks: StreamCallbacks) => {
          callbacks.onRunStatus?.("failed", 19);
          callbacks.onMessageUpdate?.(
            {
              runStatus: "failed",
              runError: "Tool execution failed",
            },
            19,
          );
          callbacks.onError?.("對話同步失敗，請重新整理後再試", 19);
        },
      ),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    const run = await transport.startRun({
      sessionId: legacySession.id,
      text: "Hi",
    });
    const events: CopilotRunEvent[] = [];
    const error = vi.fn();
    const complete = vi.fn();
    const subscription = transport.subscribeRun(run, {
      next: (event) => events.push(event),
      error,
      complete,
    });

    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "run-status",
      status: "failed",
      error: {
        code: "run-failed",
        message: "Tool execution failed",
        recoverable: false,
      },
    });
    expect(events[0]).toMatchObject({
      error: {
        cause: expect.objectContaining({
          code: "transport-error",
          message: "對話同步失敗，請重新整理後再試",
        }),
      },
    });
    expect(error).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledWith();
    expect(subscription.closed).toBe(true);
  });
});


describe("restoring externally started runs", () => {
  it("targets the loaded assistant identity and replays from its snapshot cursor", async () => {
    const message: ChatMessage = {id: "session-1:2", role: "assistant", content: "", timestamp: new Date(), runId: "run-1", lastEventSeq: 7};
    const repository = createRepository({
      getSession: vi.fn().mockResolvedValue({...legacySession, messages: [message]}),
      getActiveRuns: vi.fn().mockResolvedValue([{...legacyRun, assistantMessageId: undefined, lastEventSeq: 12}]),
      subscribeRunEvents: vi.fn(async (_run, callbacks) => {
        callbacks.onToolStarted?.({toolName: "read_file", toolCallId: "read-1"}, 8);
        await new Promise<void>(() => {});
      }),
    });
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    await transport.getSession(legacySession.id);
    const run = await transport.getActiveRun!(legacySession.id);
    expect(run).toMatchObject({assistantMessageId: message.id, lastSequence: 7});
    const events: CopilotRunEvent[] = [];
    const subscription = transport.subscribeRun(run!, {next: event => events.push(event), error: vi.fn(), complete: vi.fn()});
    expect(repository.subscribeRunEvents).toHaveBeenCalledWith(expect.objectContaining({lastEventSeq: 7}), expect.any(Object), expect.any(Object));
    expect(events[0]).toMatchObject({type: "part-upsert", messageId: message.id, part: {toolCallId: "read-1"}});
    subscription.close();
  });
  it("replays from zero when the loaded session predates the assistant message", async () => {
    const repository = createRepository({getActiveRuns: vi.fn().mockResolvedValue([{...legacyRun, assistantMessageId: undefined, lastEventSeq: 12}])});
    const transport = createQJudgeCopilotTransport(repository, vi.fn());
    await transport.getSession(legacySession.id);
    expect(await transport.getActiveRun!(legacySession.id)).toMatchObject({lastSequence: 0});
  });
});


it("keeps a restored in-flight task live until its completion event", async () => {
  const message: ChatMessage = {id: "session-1:2", role: "assistant", content: "", timestamp: new Date(), runId: "run-1", lastEventSeq: 7,
    toolExecutions: [{toolName: "task", toolCallId: "T1", isRunning: true, inputData: {description: "Grade Q1"}}]};
  const repository = createRepository({
    getSession: vi.fn().mockResolvedValue({...legacySession, messages: [message]}),
    subscribeRunEvents: vi.fn(async (_run, callbacks) => {
      callbacks.onMessageUpdate?.({subagentActivity: {T1: {text: "Checking rubric"}}}, 8);
      callbacks.onMessageUpdate?.({toolExecutions: [{toolName: "task", toolCallId: "T1", result: "Submitted"}]}, 9);
      await new Promise<void>(() => {});
    }),
  });
  const transport = createQJudgeCopilotTransport(repository, vi.fn());
  const session = await transport.getSession(legacySession.id);
  expect(session.messages[0].parts).toContainEqual(expect.objectContaining({type: "tool", toolCallId: "T1", state: "input-ready"}));
  const run = await transport.getActiveRun!(legacySession.id);
  const events: CopilotRunEvent[] = [];
  const subscription = transport.subscribeRun(run!, {next: event => events.push(event), error: vi.fn(), complete: vi.fn()});
  expect(events).toMatchObject([
    {type: "part-upsert", part: {toolCallId: "T1", state: "input-ready", activity: {text: "Checking rubric"}}},
    {type: "part-upsert", part: {toolCallId: "T1", state: "output-ready", output: "Submitted", activity: {text: "Checking rubric"}}},
  ]);
  subscription.close();
});


it("preserves tasks started after the session snapshot across a transient stream reconnect", async () => {
  const callbacks: StreamCallbacks[] = [];
  const repository = createRepository({subscribeRunEvents: vi.fn(async (_run, next) => {
    callbacks.push(next);
    await new Promise<void>(() => {});
  })});
  const transport = createQJudgeCopilotTransport(repository, vi.fn());
  await transport.getSession(legacySession.id);
  const run = await transport.getActiveRun!(legacySession.id);
  const events: CopilotRunEvent[] = [];
  const observer = {next: (event: CopilotRunEvent) => events.push(event), error: vi.fn(), complete: vi.fn()};
  const first = transport.subscribeRun(run!, observer);
  callbacks[0].onToolStarted?.({toolName: "task", toolCallId: "T1", inputData: {description: "Grade Q1"}}, 5);
  callbacks[0].onMessageUpdate?.({subagentActivity: {T1: {text: "Checking"}}}, 6);
  first.close();
  const second = transport.subscribeRun(run!, observer, {fromSequence: 6});
  events.length = 0;
  callbacks[1].onMessageUpdate?.({subagentActivity: {T1: {text: " rubric"}}}, 7);
  callbacks[1].onMessageUpdate?.({toolExecutions: [{toolName: "", toolCallId: "T1", result: "Submitted"}]}, 8);
  // Repository projections repeat completed tools on later message updates.
  callbacks[1].onMessageUpdate?.({toolExecutions: [{toolName: "", toolCallId: "T1", result: "Submitted"}]}, 9);
  expect(events).toMatchObject([
    {type: "part-upsert", part: {toolCallId: "T1", state: "input-ready", input: {description: "Grade Q1"}, activity: {text: "Checking rubric"}}},
    {type: "part-upsert", part: {toolCallId: "T1", toolName: "task", state: "output-ready", input: {description: "Grade Q1"}, output: "Submitted", activity: {text: "Checking rubric"}}},
  ]);
  second.close();
});

it("does not let an older session request overwrite a newer snapshot cursor", async () => {
  let resolveOld: (session: ChatSession) => void = () => undefined;
  let resolveRun: (runs: ChatRun[]) => void = () => undefined;
  const snapshot = (sequence: number): ChatSession => ({...legacySession, messages: [{
    id: "session-1:2", role: "assistant", runId: "run-1", content: "", timestamp: new Date(), lastEventSeq: sequence,
  }]});
  const repository = createRepository({
    getSession: vi.fn().mockImplementationOnce(() => new Promise(resolve => {resolveOld = resolve;})).mockResolvedValue(snapshot(20)),
    getActiveRuns: vi.fn().mockImplementation(() => new Promise(resolve => {resolveRun = resolve;})),
  });
  const transport = createQJudgeCopilotTransport(repository, vi.fn());
  const first = transport.getSession(legacySession.id);
  await transport.getSession(legacySession.id);
  const active = transport.getActiveRun!(legacySession.id);
  resolveOld(snapshot(10));
  await first;
  resolveRun([{...legacyRun, lastEventSeq: 25}]);
  expect(await active).toMatchObject({assistantMessageId: "session-1:2", lastSequence: 20});
});

it("refuses per-request decisions instead of approving", async () => {
  const repository = createRepository();
  const transport = createQJudgeCopilotTransport(repository, vi.fn());

  await expect(
    transport.submitApproval!("run-1", { decisions: [{ type: "reject" }], pauseSequence: 5 }),
  ).rejects.toMatchObject({
    code: "unsupported-capability",
    operation: "submit-approval",
    recoverable: false,
  });
  expect(repository.submitRunApproval).not.toHaveBeenCalled();
});

it("maps the approval history to a message part", () => {
  const approvalHistory = [{ contentOffset: 3, decisions: [{ type: "approve" as const }] }];
  const message: ChatMessage = {
    id: "session-1:2", role: "assistant", content: "Done", timestamp: new Date(), approvalHistory,
  };
  expect(mapChatMessageToCopilot(message).parts).toEqual([
    { type: "text", text: "Done" },
    { type: "data-approval-history", data: approvalHistory },
  ]);
});

it("passes Retry-After through transport errors", () => {
  const cause = Object.assign(new Error("throttled"), { status: 429, retryAfterMs: 5000 });
  expect(mapQJudgeError("subscribe-run", cause)).toMatchObject({ recoverable: true, retryAfterMs: 5000 });
});

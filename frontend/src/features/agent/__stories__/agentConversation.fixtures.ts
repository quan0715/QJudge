import type { ChatbotRepository } from "@/core/ports/chatbot.repository";
import type { ChatMessage, ChatRun, ChatSession, StreamCallbacks, ToolInfo } from "@/core/types/chatbot.types";
import type { AgentSessionRepository } from "@/infrastructure/api/repositories/agentSession.repository";
import { createAgentCopilotTransport } from "@/infrastructure/copilot/agentCopilotTransport";

export const SESSION_ID = "agent-1";
const START = new Date("2026-12-25T09:00:00+08:00").getTime();

export function storedMessage(
  ordinal: number,
  role: ChatMessage["role"],
  content: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  const sessionId = extra.id?.split(":")[0] ?? SESSION_ID;
  return {
    role,
    content,
    timestamp: new Date(START + ordinal * 60_000),
    ...extra,
    id: `${sessionId}:${ordinal}`,
  };
}

/** Teacher and assistant messages in turn, `from` being a teacher's (odd). */
export function storedTurns(from: number, to: number, sessionId = SESSION_ID): ChatMessage[] {
  return Array.from({ length: to - from + 1 }, (_, index) => {
    const ordinal = from + index;
    const isTeacher = ordinal % 2 === 1;
    return storedMessage(ordinal, isTeacher ? "user" : "assistant", isTeacher ? `問題 ${ordinal}` : `回覆 ${ordinal}`, {
      id: `${sessionId}:`,
    });
  });
}

/**
 * A finished `show_in_workspace` call as the server stores and streams it.
 * `findings` are question, field and message; null shows the exam without a check.
 */
export function shownExam(
  toolCallId: string,
  { examId = "c1", questionId = null, findings = null, shownAt = "2026-12-25T01:30:00.000000+00:00" }: {
    examId?: string;
    questionId?: string | null;
    findings?: [question: string, field: string, message: string][] | null;
    shownAt?: string;
  } = {},
): ToolInfo {
  const workspace = {
    contest_id: examId,
    question_id: questionId,
    findings: findings && findings.map(([question_id, field, message]) => ({ question_id, field, message })),
    shown_at: shownAt,
  };
  return { toolCallId, toolName: "show_in_workspace", result: JSON.stringify({ workspace }) };
}

export function agentRun(status: ChatRun["status"], extra: Partial<ChatRun> = {}): ChatRun {
  return {
    id: "run-1",
    sessionId: SESSION_ID,
    status,
    kind: "chat",
    modelId: "model-1",
    lastEventSeq: 3,
    ...extra,
  };
}

export interface FakeAgentOptions {
  messages?: ChatMessage[];
  activeRun?: ChatRun | null;
  agent?: Partial<AgentSessionRepository>;
  base?: Partial<ChatbotRepository>;
  /**
   * The active run fails this long after the page starts to listen. The page has
   * to show the running run first, or it forgets the failure; tests call `failRun`.
   */
  failsAfterMs?: number;
}

const unused = () => Promise.reject(new Error("Not available in the fake agent"));

/**
 * The agent's real transport over an in-memory server. `state` is what the
 * server holds; `stream` is the event stream the page currently listens to.
 */
export function createFakeAgent({
  messages = [],
  activeRun = null,
  agent,
  base,
  failsAfterMs,
}: FakeAgentOptions = {}) {
  const state = { sessionId: SESSION_ID, messages, activeRun };
  const stream: { callbacks: StreamCallbacks | null } = { callbacks: null };
  const session = (): ChatSession => ({
    id: state.sessionId,
    title: "",
    messages: state.messages,
    createdAt: new Date(START),
    updatedAt: new Date(START),
  });
  const snapshot = () => ({ session: session(), activeRun: state.activeRun });
  /** Ends the run the page listens to, as the server does. */
  const failRun = () => {
    state.activeRun = null;
    stream.callbacks?.onRunStatus?.("failed");
    stream.callbacks?.onError?.("AI workflow execution failed");
  };

  const agentRepository: AgentSessionRepository = {
    open: async () => snapshot(),
    restart: async () => {
      state.sessionId = "agent-2";
      state.messages = [];
      state.activeRun = null;
      return snapshot();
    },
    getMessagesBefore: async () => [],
    submitDecisions: unused,
    ...agent,
  };
  const chatRepository: ChatbotRepository = {
    getSessions: unused,
    getSession: unused,
    createSession: unused,
    createBackendSession: unused,
    deleteSession: unused,
    renameSession: unused,
    startRun: async (sessionId) => {
      state.activeRun = agentRun("running", { sessionId: String(sessionId), lastEventSeq: 0 });
      return state.activeRun;
    },
    getActiveRuns: unused,
    getChatRun: unused,
    subscribeRunEvents: (_run, callbacks) => {
      stream.callbacks = callbacks;
      if (failsAfterMs !== undefined) setTimeout(failRun, failsAfterMs);
      return new Promise<void>(() => {});
    },
    cancelRun: async () => {
      state.activeRun = null;
      return agentRun("cancelled");
    },
    submitRunApproval: unused,
    submitRunAnswer: async () => {
      state.activeRun = agentRun("running", { kind: "resume" });
      return state.activeRun;
    },
    getModels: unused,
    ...base,
  };

  return {
    state,
    stream,
    repository: agentRepository,
    transport: createAgentCopilotTransport(chatRepository, agentRepository),
    failRun,
    completeRun(finalMessages: ChatMessage[]) {
      state.messages = finalMessages;
      state.activeRun = null;
      stream.callbacks?.onRunStatus?.("completed");
      stream.callbacks?.onComplete?.(session());
    },
  };
}

import type { ChatbotRepository } from "@/core/ports/chatbot.repository";
import type { ChatRun, ChatRunStatus, ChatSession } from "@/core/types/chatbot.types";
import type {
  AgentSessionRepository,
  AgentSessionSnapshot,
} from "@/infrastructure/api/repositories/agentSession.repository";
import type {
  CopilotError,
  CopilotRun,
  CopilotStorage,
  CopilotTransport,
} from "@copilot";
import { BrowserCopilotStorage } from "./browserCopilotStorage";
import { mapChatRunToCopilot, mapQJudgeError } from "./chatbotCopilotMapper";
import { createQJudgeCopilotTransport } from "./qJudgeCopilotTransport";

const STORAGE_PREFIX = "agent:";

const ENDED: readonly (ChatRunStatus | undefined)[] = ["completed", "failed", "cancelled"];

/**
 * Whether the run of the last reply had not ended yet when it was read. A run
 * that has not written anything has no status.
 */
function isReplyOpen({ messages }: ChatSession): boolean {
  const reply = messages.filter(({ role }) => role === "assistant").at(-1);
  return reply?.runId !== undefined && !ENDED.includes(reply.runStatus);
}

/** A chat repository whose only session is the teacher's agent conversation. */
function agentChatRepository(
  base: ChatbotRepository,
  agent: AgentSessionRepository,
  initial?: Promise<AgentSessionSnapshot>,
): ChatbotRepository {
  let shared: Promise<AgentSessionSnapshot> | null = null;
  // Listing asks for the session and its run together; one response holds both.
  // Later calls must not share it, or a finished run could show its old text.
  const open = () => {
    if (initial) return initial;
    if (!shared) {
      shared = agent.open();
      queueMicrotask(() => {
        shared = null;
      });
    }
    return shared;
  };

  return {
    // `subscribeRunEvents` reads the final session through `this.getSession`,
    // so spreading makes a finished run reload the agent conversation.
    ...base,
    async getSessions() {
      return [(await open()).session];
    },
    async getSession(sessionId) {
      const { session, activeRun } = await open();
      if (session.id !== String(sessionId)) {
        throw Object.assign(new Error("The conversation was restarted"), { status: 404 });
      }
      // The page gets this as metadata: its messages do not tell how their run went.
      const paused = activeRun?.status === "awaiting_approval" && activeRun.pauseSequence !== undefined;
      if (!isReplyOpen(session) && !paused) return session;
      return {
        ...session,
        context: {
          ...session.context,
          ...(isReplyOpen(session) && { isReplyOpen: true }),
          ...(paused && { restoredApproval: `${activeRun.id}:${activeRun.pauseSequence}` }),
        },
      };
    },
    async createSession() {
      return (await open()).session;
    },
    async createBackendSession() {
      return { id: (await open()).session.id, status: "ready" };
    },
    async getActiveRuns() {
      const { activeRun } = await open();
      return activeRun ? [activeRun] : [];
    },
    // The agent conversation has no title and is only replaced by restarting it.
    async renameSession() {
      throw new Error("The agent conversation cannot be renamed");
    },
    async deleteSession() {
      throw new Error("The agent conversation cannot be deleted");
    },
  };
}

/**
 * Maps the run a paused run resumes as. The wrapped transport's own commands
 * would replace the run it remembers, which holds the id of the message loaded
 * on screen, and the rest of the reply would not stream into that message.
 */
async function resumeRun(
  operation: CopilotError["operation"],
  request: Promise<ChatRun>,
): Promise<CopilotRun> {
  try {
    return mapChatRunToCopilot(await request);
  } catch (error) {
    throw mapQJudgeError(operation, error);
  }
}

export function createAgentCopilotTransport(
  base: ChatbotRepository,
  agent: AgentSessionRepository,
): CopilotTransport {
  // One server response already contains the session, messages and active run.
  // Never use a time window: two teachers or two mounts can open in the same tick.
  const loads = new WeakMap<object, ChatbotRepository>();
  const transport = createQJudgeCopilotTransport(
    agentChatRepository(base, agent),
    () => Promise.reject(new Error("Attachments are not supported")),
    (identity) => {
      let source = loads.get(identity);
      if (!source) {
        source = agentChatRepository(base, agent, agent.open());
        loads.set(identity, source);
      }
      return source;
    },
  );

  return {
    ...transport,
    capabilities: { ...transport.capabilities, attachments: false },
    uploadAttachment: undefined,

    submitApproval: (runId, submission) =>
      resumeRun(
        "submit-approval",
        // Without its pause, nobody can tell whether the teacher has seen what is decided.
        typeof submission === "string"
          ? Promise.reject(new Error("The agent conversation takes one decision per request"))
          : agent.submitDecisions(runId, submission.decisions, submission.pauseSequence),
      ),
    submitAnswer: (runId, answer) =>
      resumeRun("submit-answer", base.submitRunAnswer(runId, answer)),
  };
}

const browserStorage = new BrowserCopilotStorage();

/** Keeps the agent page's selections apart from those of the chat panel. */
export const agentCopilotStorage: CopilotStorage = {
  get: (key) => browserStorage.get(STORAGE_PREFIX + key),
  set: (key, value) => browserStorage.set(STORAGE_PREFIX + key, value),
  remove: (key) => browserStorage.remove(STORAGE_PREFIX + key),
};

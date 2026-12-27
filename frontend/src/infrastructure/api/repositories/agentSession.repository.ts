import type { CopilotApprovalDecision } from "@copilot";
import type { ChatMessage, ChatRun, ChatSession, PageContext } from "@/core/types/chatbot.types";
import type {
  BackendAgentMessage,
  BackendAgentSession,
  BackendRun,
} from "@/infrastructure/api/dto/chatbot.dto";
import { requestAiJson } from "@/infrastructure/api/aiRequest";
import { httpClient } from "@/infrastructure/api/http.client";
import {
  convertBackendMessage,
  convertBackendRun,
} from "@/infrastructure/mappers/chatbot.mapper";

const BASE_URL = "/api/v1/ai/agent-session";
const AI_BASE = "/api/v1/ai";

export interface AgentSessionSnapshot {
  session: ChatSession;
  activeRun: ChatRun | null;
}

export interface AgentSessionRepository {
  open(): Promise<AgentSessionSnapshot>;
  restart(expectedSessionId?: string | null): Promise<AgentSessionSnapshot>;
  /**
   * Older messages of the teacher's current conversation. Another device may
   * have restarted it: the message ids (`${sessionId}:${ordinal}`) then carry a
   * different session id than the conversation on screen.
   */
  getMessagesBefore(before: number): Promise<ChatMessage[]>;
  /** `pauseSequence` is the one of the approval request the decisions answer. */
  submitDecisions(
    runId: string,
    decisions: CopilotApprovalDecision[],
    pauseSequence: number,
  ): Promise<ChatRun>;
}

const convertMessage = (message: BackendAgentMessage): ChatMessage =>
  convertBackendMessage(message, message.session_id);

function convertSnapshot(data: BackendAgentSession): AgentSessionSnapshot {
  return {
    session: {
      id: data.session_id,
      title: "",
      messages: data.messages.map(convertMessage),
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    },
    activeRun: data.active_run ? convertBackendRun(data.active_run) : null,
  };
}

const agentSessionRepository: AgentSessionRepository = {
  async open() {
    return convertSnapshot(
      await requestAiJson<BackendAgentSession>(
        httpClient.post(`${BASE_URL}/`, undefined, { suppressGlobalError: true }),
        "無法載入對話",
      ),
    );
  },

  async restart(expectedSessionId) {
    // Resolve the current ID without loading a broken message history.
    if (expectedSessionId === null) {
      const identity = await requestAiJson<{ session_id: string | null }>(
        httpClient.get(BASE_URL + "/identity/", { suppressGlobalError: true }),
        "無法確認目前的對話",
      );
      if (!identity.session_id) return agentSessionRepository.open();
      expectedSessionId = identity.session_id;
    }
    const confirmation = expectedSessionId ? { expected_session_id: expectedSessionId } : undefined;
    return convertSnapshot(
      await requestAiJson<BackendAgentSession>(
        httpClient.post(`${BASE_URL}/restart/`, confirmation, { suppressGlobalError: true }),
        "無法重新開始對話",
      ),
    );
  },

  async getMessagesBefore(before) {
    const data = await requestAiJson<{ messages: BackendAgentMessage[] }>(
      httpClient.get(`${BASE_URL}/messages/?before=${before}`, {
        suppressGlobalError: true,
      }),
      "無法載入更早的訊息",
    );
    return data.messages.map(convertMessage);
  },

  async submitDecisions(runId, decisions, pauseSequence) {
    return convertBackendRun(
      await requestAiJson<BackendRun>(
        httpClient.post(
          `${AI_BASE}/runs/${runId}/approval/`,
          { decisions, pause_sequence: pauseSequence },
          { suppressGlobalError: true },
        ),
        "無法送出核准決定",
      ),
    );
  },
};

export interface AgentTask {
  session_id: string;
  run_id: string;
  kind: "generate" | "revise" | "verify" | "translate" | "grade" | "analyze";
  title: string;
  status: ChatRun["status"];
  model_id: string;
  created_at: string;
  updated_at: string;
  page_context?: PageContext | null;
  error_code?: string | null;
  parent_session_id?: string | null;
  parent_run_id?: string | null;
  result_text?: string | null;
  result_truncated?: boolean;
  pending_question?: {
    question: string;
    options?: string[] | null;
    input_type: "text" | "choice";
    pause_sequence: number;
  } | null;
}

export interface AgentPreferences {
  instructions: string;
  tokens_today: number;
  token_limit: number;
}
export type PreferencesChange = Pick<AgentPreferences, "instructions">;

const tasksUrl = BASE_URL + "/tasks/";
const preferencesUrl = BASE_URL + "/preferences/";
const localErrors = { suppressGlobalError: true };
// Untrusted URL input must not resolve to a parent or listing endpoint.
const taskUrl = (id: string) => tasksUrl + (/^[a-zA-Z0-9_-]+$/.test(id) ? id : "invalid") + "/";

export const agentActivityRepository = {
  async list(resultsSince?: string) {
    const url = resultsSince ? tasksUrl + "?results_since=" + encodeURIComponent(resultsSince) : tasksUrl;
    const result = await requestAiJson<{ tasks: AgentTask[] }>(httpClient.get(url, localErrors), "無法讀取任務");
    return result.tasks ?? [];
  },
  async answer(runId: string, answer: string, pauseSequence: number) {
    await requestAiJson<BackendRun>(
      httpClient.post(AI_BASE + "/runs/" + encodeURIComponent(runId) + "/answer/", {
        answer, pause_sequence: pauseSequence,
      }, localErrors), "無法送出回答",
    );
  },
  retry(id: string, requestId: string) {
    return requestAiJson<AgentTask>(httpClient.post(taskUrl(id) + "retry/", {
      request_id: requestId,
    }, localErrors), "無法重新執行任務");
  },
  async cancel(runId: string) {
    const response = await requestAiJson<BackendRun>(
      httpClient.post(AI_BASE + "/runs/" + encodeURIComponent(runId) + "/cancel/", {}, localErrors), "無法停止任務",
    );
    return convertBackendRun(response);
  },
  preferences() {
    return requestAiJson<AgentPreferences>(httpClient.get(preferencesUrl, localErrors), "無法讀取偏好");
  },
  save(changes: PreferencesChange) {
    return requestAiJson<AgentPreferences>(httpClient.patch(preferencesUrl, changes, localErrors), "無法儲存偏好");
  },
};

/** The task conversation has its own pagination, replay cursor and approvals. */
export function taskSessionRepository(id: string): AgentSessionRepository {
  const url = taskUrl(id);
  return {
    async open() {
      const data = await requestAiJson<BackendAgentSession>(httpClient.get(url, localErrors), "無法讀取任務");
      if (data.session_id !== id) throw new Error("任務已變更");
      return convertSnapshot(data);
    },
    async getMessagesBefore(before) {
      const data = await requestAiJson<{ messages: BackendAgentMessage[] }>(
        httpClient.get(url + "messages/?before=" + before, localErrors), "無法載入更早的訊息",
      );
      return data.messages.map(convertMessage);
    },
    submitDecisions: agentSessionRepository.submitDecisions,
    async restart() { throw new Error("任務不能重設主對話"); },
  };
}

export default agentSessionRepository;

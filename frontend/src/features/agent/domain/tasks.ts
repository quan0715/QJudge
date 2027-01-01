import type { CopilotMessage } from "@copilot";
import { messageText } from "./messageText";
import { splitMessageSegments } from "./messageSegments";
import { resultsIn } from "./decisionResults";
import type { AgentTask } from "@/infrastructure/api/repositories/agentSession.repository";

export const isRunning = (task: AgentTask) => task.status === "running" || task.status === "queued";
export const needsLogin = (task: AgentTask) =>
  task.status === "failed" && task.error_code === "MCP_AUTH_FAILED";
export const reachedStepLimit = (task: AgentTask) =>
  task.status === "failed" && task.error_code === "AGENT_STEP_LIMIT";
export const needsTeacher = (task: AgentTask) =>
  task.status === "awaiting_approval" || task.status === "awaiting_user_answer";
export const canRetry = (task: AgentTask) => task.status === "failed" || task.status === "cancelled";

/** Only copy recognized context identifiers. Never navigate to a URL supplied by a tool. */
export function taskSearch(task: AgentTask): string {
  const params = new URLSearchParams({ task: task.session_id });
  const segments = task.page_context?.segments ?? [];
  const exam = segments.find((part) => part.type === "contest")?.ids.contest_id;
  const question = segments.find((part) => part.type === "problem")?.ids.question_id;
  if (exam) {
    params.set("exam", exam);
    if (question) params.set("question", question);
  }
  // A restored approval can open another exam, so leave the workbench implicit.
  return "?" + params.toString();
}

export function mainSearch(search: string) {
  const params = new URLSearchParams(search);
  params.delete("task");
  const values = params.toString();
  return values ? "?" + values : "";
}

/** Only a first-party tool result can identify a task, never prose or a nested tool. */
export function delegatedTaskIds(message: CopilotMessage): string[] {
  if (message.role !== "assistant") return [];
  const ids = new Set<string>();
  for (const part of message.parts) {
    if (part.type !== "tool" || part.toolName !== "delegate_work" ||
      part.parentToolCallId || part.state !== "output-ready") continue;
    for (const { session_id } of resultsIn(part.output)) {
      if (typeof session_id === "string" && session_id) ids.add(session_id);
    }
  }
  return [...ids];
}

export interface TaskReply {
  task: AgentTask;
  text: string;
}

function resultText(task: AgentTask): string {
  if (task.status !== "completed") return "";
  const text = task.result_text?.trim() ?? "";
  if (text.startsWith("##") && !splitMessageSegments(text, []).length) return "";
  return text;
}

/** Keep task answers next to their arrival time without adding them to the model's message history. */
export function taskReplies(
  messages: readonly CopilotMessage[],
  delegated: readonly string[][],
  tasks: readonly AgentTask[],
  sessionId: string | null,
) {
  const rows = new Map<number, TaskReply[]>();
  if (!sessionId || !messages.length) return rows;
  const anchors = new Map<string, number>();
  delegated.forEach((ids, index) => ids.forEach((id) => anchors.set(id, index)));
  const seen = new Set<string>();
  const delivered = new Map<string, number>();
  messages.forEach((message, index) => {
    if (message.role === "assistant") delivered.set(messageText(message).trim(), index);
  });
  for (const task of [...tasks].sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at))) {
    // Background work in progress is signalled by the avatar, not a row in the transcript.
    if (isRunning(task) || task.status === "cancelled") continue;
    const anchor = anchors.get(task.session_id);
    if (task.parent_session_id ? task.parent_session_id !== sessionId : anchor === undefined) continue;
    if (seen.has(task.session_id)) continue;
    seen.add(task.session_id);
    const time = Date.parse(task.updated_at);
    // A page of older messages will bring its own results back.
    if (anchor === undefined && time < messages[0].createdAt.getTime()) continue;
    const text = resultText(task);
    if (text && (delivered.get(text) ?? -1) >= (anchor ?? 0)) continue;
    let position = messages.length - 1;
    while (position > (anchor ?? 0) && messages[position].createdAt.getTime() > time) position--;
    const group = rows.get(position) ?? [];
    group.push({ task, text });
    rows.set(position, group);
  }
  return rows;
}

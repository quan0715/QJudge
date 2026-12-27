import type { CopilotMessage } from "@copilot";
import { resultsIn } from "./decisionResults";
import type { AgentTask } from "@/infrastructure/api/repositories/agentSession.repository";

export const isRunning = (task: AgentTask) => task.status === "running" || task.status === "queued";
export const needsLogin = (task: AgentTask) =>
  task.status === "failed" && task.error_code === "MCP_AUTH_FAILED";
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

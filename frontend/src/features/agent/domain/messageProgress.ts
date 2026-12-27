import type { CopilotMessage, CopilotToolPart } from "@copilot";
import { selectLatestTodoItems } from "@/features/chatbot/adapters/qJudgeCopilotMessageData";
import type { TodoListItem, TodoListItemStatus } from "@/shared/ai/todoSummary";

export type ProgressStep =
  | "browse"
  | "exam"
  | "questions"
  | "codingProblems"
  | "grading"
  | "results"
  | "appeals"
  | "runCode"
  | "openExam"
  | "delegate"
  | "files"
  | "other";

export type ProgressItem =
  | TodoListItem
  | { id: string; step: ProgressStep; status: TodoListItemStatus };

const TOOL_STEPS: Record<string, ProgressStep> = {
  qjudge_browse: "browse",
  qjudge_contest_manager: "exam",
  qjudge_exam: "questions",
  qjudge_coding_problems: "codingProblems",
  qjudge_grading: "grading",
  qjudge_results: "results",
  qjudge_appeals: "appeals",
  qjudge_code_runner: "runCode",
  show_in_workspace: "openExam",
  task: "delegate",
  delegate_work: "delegate",
  list_agent_tasks: "browse",
};

/** Calls that show up elsewhere on the page, or that are not work at all. */
const HIDDEN_TOOLS = new Set(["write_todos", "update_todos", "ask_user", "suggest_next_actions"]);

function toolStep(toolName: string): ProgressStep {
  return TOOL_STEPS[toolName] ?? (toolName.startsWith("artifact_") ? "files" : "other");
}

function toolStatus({ state }: CopilotToolPart): TodoListItemStatus {
  if (state === "error") return "fail";
  return state === "output-ready" ? "success" : "in_progress";
}

/** The avatar describes the current action even when a plan replaces the tool list. */
export function currentAction(message: CopilotMessage): ProgressStep | undefined {
  for (let i = message.parts.length - 1; i >= 0; i--) {
    const part = message.parts[i];
    if (part.type !== "tool" || part.parentToolCallId || HIDDEN_TOOLS.has(part.toolName)) continue;
    if (toolStatus(part) === "in_progress") return toolStep(part.toolName);
  }
}

/** The plan of a reply, or its own steps when it has no plan. */
export function messageProgress(message: CopilotMessage): readonly ProgressItem[] {
  const todos = selectLatestTodoItems([message]);
  if (todos.length > 0) return todos;

  const items: Extract<ProgressItem, { step: ProgressStep }>[] = [];
  for (const part of message.parts) {
    if (part.type !== "tool" || part.parentToolCallId || HIDDEN_TOOLS.has(part.toolName)) continue;
    const step = toolStep(part.toolName);
    const status = toolStatus(part);
    const previous = items.at(-1);
    if (previous?.step === step) items[items.length - 1] = { ...previous, status };
    else items.push({ id: part.toolCallId, step, status });
  }
  return items;
}

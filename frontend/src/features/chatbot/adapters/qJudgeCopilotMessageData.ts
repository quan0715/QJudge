import type { CopilotMessage } from "@copilot";
import type { TodoListItem } from "@/shared/ai/todoSummary";

const todoStatuses: ReadonlySet<string> = new Set([
  "pending",
  "in_progress",
  "success",
  "fail",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTodoListItem(value: unknown): value is TodoListItem {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.label === "string" &&
    typeof value.status === "string" &&
    todoStatuses.has(value.status)
  );
}

function parseTodoItems(value: unknown): readonly TodoListItem[] | null {
  if (!Array.isArray(value)) return null;
  const items = value.filter(isTodoListItem);
  return value.length === 0 || items.length > 0 ? items : null;
}

export function selectLatestTodoItems(
  messages: readonly CopilotMessage[],
): readonly TodoListItem[] {
  for (let messageIndex = messages.length - 1; messageIndex >= 0; messageIndex -= 1) {
    const message = messages[messageIndex];
    if (message?.role !== "assistant") continue;

    for (let partIndex = message.parts.length - 1; partIndex >= 0; partIndex -= 1) {
      const part = message.parts[partIndex];
      if (part?.type !== "data-todo-items" || !("data" in part)) continue;
      const parsed = parseTodoItems(part.data);
      if (parsed !== null) return parsed;
    }
  }
  return [];
}

// Keep read-only tools and grading submission out of artifact-list invalidation.
const ARTIFACT_MUTATION_TOOLS = new Set([
  "artifact_write",
  "artifact_write_csv",
  "artifact_csv_from_json",
  "artifact_csv_patch",
]);

function isArtifactMutationTool(toolName: string): boolean {
  return ARTIFACT_MUTATION_TOOLS.has(toolName);
}

export function selectFinishedArtifactToolIds(
  messages: readonly CopilotMessage[],
): readonly string[] {
  const ids: string[] = [];
  for (let messageIndex = messages.length - 1; messageIndex >= 0; messageIndex -= 1) {
    const message = messages[messageIndex];
    if (message?.role !== "assistant") continue;

    for (let partIndex = message.parts.length - 1; partIndex >= 0; partIndex -= 1) {
      const part = message.parts[partIndex];
      if (
        part?.type === "tool" &&
        typeof part.toolName === "string" &&
        typeof part.toolCallId === "string" &&
        isArtifactMutationTool(part.toolName) &&
        (part.state === "output-ready" || part.state === "error")
      ) {
        ids.push(part.toolCallId);
      }
    }
  }
  return ids;
}

/** A batch request's first line names its units for the worker; people read the rest. */
export function batchKickoffDisplayText(text: string): string {
  if (!text.startsWith("batch_units: ")) return text;
  return text.split("\n").slice(1).join("\n").trim() || text;
}

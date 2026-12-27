import { describe, expect, it } from "vitest";
import type { CopilotMessage, CopilotMessagePart, CopilotToolPart } from "@copilot";
import { delegatedTaskIds } from "./tasks";
import { currentAction, messageProgress } from "./messageProgress";

const reply = (...parts: CopilotMessagePart[]): CopilotMessage => ({
  id: "s1:2",
  role: "assistant",
  createdAt: new Date("2026-12-25T00:00:00Z"),
  parts,
});
const tool = (
  toolCallId: string,
  toolName: string,
  state: CopilotToolPart["state"] = "output-ready",
  parentToolCallId?: string,
): CopilotToolPart => ({
  type: "tool",
  toolCallId,
  toolName,
  state,
  ...(parentToolCallId ? { parentToolCallId } : {}),
});

describe("messageProgress", () => {
  it("describes work happening behind a plan and clears the bubble once done", () => {
    const message = reply(
      tool("a", "qjudge_exam", "input-ready"),
      tool("b", "qjudge_code_runner", "input-ready", "child"),
      { type: "data-todo-items", data: [{ id: "1", label: "檢查", status: "in_progress" }] },
    );
    expect(currentAction(message)).toBe("questions");
    expect(currentAction(reply(tool("a", "qjudge_exam", "output-ready")))).toBeUndefined();
  });

  it("shows the plan when there is one", () => {
    const todos = [
      { id: "1", label: "讀取題目", status: "success" },
      { id: "2", label: "檢查配分", status: "in_progress" },
    ];
    expect(messageProgress(reply(tool("a", "qjudge_exam"), { type: "data-todo-items", data: todos }))).toEqual([
      { id: "1", label: "讀取題目", status: "success" },
      { id: "2", label: "檢查配分", status: "in_progress" },
    ]);
  });

  it("otherwise shows the top-level steps, without those of subagents", () => {
    expect(
      messageProgress(
        reply(
          tool("a", "qjudge_browse"),
          tool("b", "task", "input-ready"),
          tool("c", "qjudge_grading", "input-ready", "b"),
          tool("d", "qjudge_exam", "error"),
        ),
      ),
    ).toEqual([
      { id: "a", step: "browse", status: "success" },
      { id: "b", step: "delegate", status: "in_progress" },
      { id: "d", step: "questions", status: "fail" },
    ]);
  });

  it("shows a step that repeats in a row once, with its latest state", () => {
    expect(
      messageProgress(
        reply(tool("a", "qjudge_exam"), tool("b", "qjudge_exam", "error"), tool("c", "qjudge_exam", "input-ready")),
      ),
    ).toEqual([{ id: "a", step: "questions", status: "in_progress" }]);
  });

  it("leaves out calls that are not work, such as asking the teacher", () => {
    expect(
      messageProgress(
        reply(tool("a", "write_todos"), tool("b", "ask_user", "input-ready"), tool("c", "suggest_next_actions")),
      ),
    ).toEqual([]);
  });

  it("names a tool it does not know in general terms", () => {
    expect(messageProgress(reply(tool("a", "artifact_read"), tool("b", "__skill__:x")))).toEqual([
      { id: "a", step: "files", status: "success" },
      { id: "b", step: "other", status: "success" },
    ]);
  });
});

it("links only the teacher's own top-level delegated tasks", () => {
  const output = [{ type: "text", text: JSON.stringify({ session_id: "child" }) }];
  expect(currentAction(reply(tool("a", "delegate_work", "input-ready")))).toBe("delegate");
  expect(delegatedTaskIds(reply(
    { ...tool("a", "delegate_work"), output },
    { ...tool("b", "delegate_work", "output-ready", "child"), output: { session_id: "nested" } },
    { ...tool("c", "list_agent_tasks"), output: { session_id: "other" } },
    { ...tool("d", "delegate_work", "error"), output: { session_id: "failed" } },
  ))).toEqual(["child"]);
});

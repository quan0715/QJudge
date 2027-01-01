import { describe, expect, it } from "vitest";
import type { BackendMessage, BackendRun } from "@/infrastructure/api/dto/chatbot.dto";
import { convertBackendMessage, convertBackendRun } from "./chatbot.mapper";

const message = (metadata?: Record<string, unknown>): BackendMessage => ({
  ordinal: 2,
  run_id: "run-1",
  role: "assistant",
  content: "Done",
  metadata,
  created_at: "2026-12-25T00:00:00Z",
});

const run = (status: BackendRun["status"]): BackendRun => ({
  run_id: "run-1",
  session_id: "session-1",
  status,
  kind: "chat",
  model_id: "model-1",
  last_sequence: 12,
  pause_payload: { action_requests: [{ name: "qjudge_exam" }] },
});

describe("convertBackendMessage approval history", () => {
  it("maps approval_history", () => {
    const converted = convertBackendMessage(
      message({
        approval_history: [
          { content_offset: 0, decisions: [{ type: "approve" }, { type: "edit" }] },
          { content_offset: 4, decisions: [{ type: "reject", message: "再難一點" }] },
        ],
      }),
      "session-1",
    );

    expect(converted.approvalHistory).toEqual([
      { contentOffset: 0, decisions: [{ type: "approve" }, { type: "edit" }] },
      { contentOffset: 4, decisions: [{ type: "reject", message: "再難一點" }] },
    ]);
  });

  it.each([undefined, {}, { approval_history: [] }, { approval_history: "x" }])(
    "leaves approvalHistory undefined for %j",
    (metadata) => {
      expect(convertBackendMessage(message(metadata), "session-1").approvalHistory).toBeUndefined();
    },
  );

  it("drops malformed entries and decisions", () => {
    const converted = convertBackendMessage(
      message({
        approval_history: [
          null,
          { content_offset: "4", decisions: [] },
          { content_offset: 1 },
          { content_offset: 3, decisions: [null, { type: "other" }, { type: "reject", message: 1 }] },
        ],
      }),
      "session-1",
    );

    expect(converted.approvalHistory).toEqual([
      { contentOffset: 3, decisions: [{ type: "reject" }] },
    ]);
  });
});

describe("convertBackendRun pause sequence", () => {
  it.each(["awaiting_approval", "awaiting_user_answer"] as const)("records the sequence while %s", (status) => {
    const paused = run(status);
    expect(convertBackendRun(paused).pauseSequence).toBe(paused.last_sequence);
  });

  it.each(["running", "queued", "completed"] as const)("has none while %s", (status) => {
    expect(convertBackendRun(run(status)).pauseSequence).toBeUndefined();
  });
});

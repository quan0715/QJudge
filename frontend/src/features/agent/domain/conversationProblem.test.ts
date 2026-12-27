import { describe, expect, it } from "vitest";
import type { CopilotError, CopilotRun, CopilotRunState } from "@copilot";
import { conversationProblem } from "./conversationProblem";

const run: CopilotRun = { id: "run-1", sessionId: "s1", status: "running" };
const error = (over: Partial<CopilotError> = {}): CopilotError => ({
  code: "transport-error",
  operation: "start-run",
  recoverable: true,
  ...over,
});
const failed = (over: Partial<CopilotError>, failedRun: CopilotRun | null = run): CopilotRunState => ({
  status: "error",
  run: failedRun,
  error: error(over),
});
const ready: CopilotRunState = { status: "ready", run: null };

describe("conversationProblem", () => {
  it("reports nothing while all is well", () => {
    expect(conversationProblem(ready, null)).toBeNull();
    expect(conversationProblem({ status: "streaming", run }, null)).toBeNull();
  });

  it("offers to load the conversation again when it could not be loaded", () => {
    expect(conversationProblem(ready, error({ operation: "load-sessions" }))).toEqual({
      kind: "loadFailed",
      action: "reload",
    });
  });

  it("offers to load the conversation again when another device replaced it", () => {
    expect(conversationProblem(failed({ code: "not-found" }, null), null)).toEqual({
      kind: "replaced",
      action: "reload",
    });
  });

  it("leaves a message that was not sent to the input, which still has its text", () => {
    expect(conversationProblem(failed({}, null), null)).toEqual({ kind: "notSent", action: null });
  });

  it("offers to send again after a run that failed", () => {
    expect(conversationProblem(failed({ code: "run-failed", operation: "subscribe-run" }), null)).toEqual({
      kind: "runFailed",
      action: "resend",
    });
  });

  it("does not offer a reload to a teacher without workspace access", () => {
    const cause = { envelope: { error: { code: "AGENT_ACCESS_DENIED" } } };
    expect(conversationProblem(ready, error({ operation: "load-sessions", cause }))).toEqual({
      kind: "accessDenied",
      action: null,
    });
  });

  it.each([
    ["AGENT_ACCESS_DENIED", "accessDenied"],
    ["AGENT_LIMIT_EXCEEDED", "agentLimit"],
    ["AGENT_STEP_LIMIT", "stepLimit"],
    ["MODEL_QUOTA_EXHAUSTED", "quotaExhausted"],
    ["MODEL_NOT_AVAILABLE", "modelUnavailable"],
    ["MODEL_CONFIG_INVALID", "modelUnavailable"],
  ])("tells the cause of %s", (code, kind) => {
    const cause = { envelope: { error: { code } } };
    expect(conversationProblem(failed({ operation: "subscribe-run", cause }), null)).toEqual({
      kind,
      action: null,
    });
  });

  it("only tells about a lost connection, which comes back by itself", () => {
    expect(conversationProblem(failed({ operation: "subscribe-run" }, null), null)).toEqual({
      kind: "disconnected",
      action: null,
    });
  });

  it("tells when stopping or answering did not work", () => {
    expect(conversationProblem(failed({ operation: "cancel-run" }), null)).toEqual({
      kind: "notStopped",
      action: null,
    });
    expect(
      conversationProblem(
        {
          status: "awaiting-answer",
          run,
          request: { question: "Which?", input: "text" },
          interactionError: error({ operation: "submit-answer" }),
        },
        null,
      ),
    ).toEqual({ kind: "notAnswered", action: null });
  });
});

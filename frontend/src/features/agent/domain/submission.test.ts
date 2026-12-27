import { describe, expect, it } from "vitest";
import type { CopilotError, CopilotRunState } from "@copilot";
import { submissionResult } from "./submission";

const run = { id: "run-1", sessionId: "s1", status: "awaiting-approval" as const };
const awaiting = (extra: { interactionError?: CopilotError; interactionPending?: boolean } = {}): CopilotRunState => ({
  status: "awaiting-approval",
  run,
  request: { actions: [{ name: "qjudge_exam" }], allowedDecisions: ["approve"], pauseSequence: 12 },
  ...extra,
});
const failure = (cause: unknown): CopilotRunState =>
  awaiting({
    interactionPending: false,
    interactionError: { code: "transport-error", operation: "submit-approval", recoverable: true, cause },
  });

describe("submissionResult", () => {
  it.each<[string, CopilotRunState]>([
    ["goes on", { status: "streaming", run }],
    ["has already ended", { status: "ready", run: null }],
    ["waits for the next decision", awaiting()],
  ])("is sent when the run %s", (_case, state) => {
    expect(submissionResult(state)).toBe("sent");
  });

  it("knows when somebody else has decided", () => {
    const conflict = Object.assign(new Error("Conflict"), {
      status: 409,
      envelope: { error: { code: "RUN_STATE_CONFLICT" } },
    });
    expect(submissionResult(failure(conflict))).toBe("decided");
    expect(submissionResult(failure(Object.assign(new Error("Conflict"), { status: 409 })))).toBe("decided");
  });

  it("is refused only when the server said so", () => {
    expect(submissionResult(failure(Object.assign(new Error("Invalid"), { status: 422 })))).toBe("refused");
    expect(submissionResult(failure({ cause: { status: 403 } }))).toBe("refused");
  });

  it.each<[string, CopilotRunState | null]>([
    ["the network failed", failure(new TypeError("Failed to fetch"))],
    ["the server failed", failure(Object.assign(new Error("Bad gateway"), { status: 502 }))],
    ["the run is gone", failure(Object.assign(new Error("Not found"), { status: 404 }))],
    ["no answer reached this page", awaiting({ interactionPending: true })],
    ["the page is gone", null],
  ])("is unknown when %s", (_case, state) => {
    expect(submissionResult(state)).toBe("unknown");
  });
});

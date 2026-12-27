import { describe, expect, it } from "vitest";
import type { CopilotError, CopilotRun, CopilotRunState } from "@copilot";
import { isDisconnected, isRunActive } from "./runActivity";

const run: CopilotRun = { id: "run-1", sessionId: "s1", status: "running" };
const failed = (error: Partial<CopilotError>, failedRun: CopilotRun | null = null): CopilotRunState => ({
  status: "error",
  run: failedRun,
  error: { code: "transport-error", operation: "subscribe-run", recoverable: true, ...error },
});

describe("run activity", () => {
  it("counts a run whose connection is being restored as active", () => {
    expect(isDisconnected(failed({}))).toBe(true);
    expect(isRunActive(failed({}))).toBe(true);
  });

  it.each([
    ["the conversation is gone", failed({ code: "not-found", recoverable: false })],
    ["the message was not sent", failed({ operation: "start-run" })],
    ["the run failed", failed({ code: "run-failed", recoverable: false }, run)],
  ])("does not when %s", (_case, state) => {
    expect(isDisconnected(state)).toBe(false);
    expect(isRunActive(state)).toBe(false);
  });

  it("counts a run that could not be stopped as active, but connected", () => {
    const state = failed({ operation: "cancel-run" }, run);
    expect(isDisconnected(state)).toBe(false);
    expect(isRunActive(state)).toBe(true);
  });
});

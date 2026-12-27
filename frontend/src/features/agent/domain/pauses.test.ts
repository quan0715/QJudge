import { describe, expect, it, vi } from "vitest";
import type { CopilotApprovalRequest, CopilotRun, CopilotRunState } from "@copilot";
import { createPauseLedger, currentRunState } from "./pauses";

const run: CopilotRun = { id: "run-1", sessionId: "s1", status: "awaiting-approval" };
const request = (pauseSequence?: number): CopilotApprovalRequest => ({
  actions: [{ name: `tool-${pauseSequence}` }],
  allowedDecisions: ["approve", "reject"],
  pauseSequence,
});
const awaiting = (pauseSequence?: number): CopilotRunState => ({
  status: "awaiting-approval",
  run,
  request: request(pauseSequence),
});

describe("the current pause of a run", () => {
  it("is the one on screen until something newer is known", () => {
    const ledger = createPauseLedger();
    const state = awaiting(12);
    expect(currentRunState(state, ledger.getSnapshot())).toBe(state);
    ledger.see(run.id, request(12));
    expect(currentRunState(state, ledger.getSnapshot())).toBe(state);
  });

  it("stays the newest one when an older one is replayed", () => {
    const ledger = createPauseLedger();
    ledger.see(run.id, request(20));
    ledger.see(run.id, request(12));
    expect(currentRunState(awaiting(12), ledger.getSnapshot())).toEqual(awaiting(20));
  });

  it("is over once it was decided, here or elsewhere", () => {
    const ledger = createPauseLedger();
    ledger.see(run.id, request(12));
    ledger.close(run.id, 12);
    expect(currentRunState(awaiting(12), ledger.getSnapshot())).toEqual({ status: "streaming", run });
    expect(currentRunState(awaiting(20), ledger.getSnapshot())).toEqual(awaiting(20));
  });

  it("does not carry over to another run", () => {
    const ledger = createPauseLedger();
    ledger.close("run-0", 30);
    expect(currentRunState(awaiting(12), ledger.getSnapshot())).toEqual(awaiting(12));
  });

  it("leaves a request without a sequence as it is", () => {
    const ledger = createPauseLedger();
    ledger.see(run.id, request());
    ledger.close(run.id, 12);
    const state = awaiting();
    expect(currentRunState(state, ledger.getSnapshot())).toBe(state);
  });
});

describe("createPauseLedger", () => {
  it("lets one submission through for each pause", () => {
    const ledger = createPauseLedger();
    expect(ledger.begin(run.id, 12)).toBe(true);
    expect(ledger.begin(run.id, 12)).toBe(false);
    ledger.release(run.id, 12);
    expect(ledger.begin(run.id, 12)).toBe(true);
    ledger.close(run.id, 12);
    ledger.release(run.id, 12);
    expect(ledger.begin(run.id, 12)).toBe(false);
    expect(ledger.begin(run.id, 20)).toBe(true);
  });

  it("tells its listeners only about changes", () => {
    const ledger = createPauseLedger();
    const listener = vi.fn();
    const stop = ledger.subscribe(listener);
    ledger.see(run.id, request(12));
    ledger.see(run.id, request(12));
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    ledger.close(run.id, 12);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("allows one reload for each run whose request cannot be decided", () => {
    const ledger = createPauseLedger();
    expect(ledger.mayReload(run.id)).toBe(true);
    expect(ledger.mayReload(run.id)).toBe(false);
    expect(ledger.mayReload("run-2")).toBe(true);
  });
});

import type { CopilotApprovalRequest, CopilotRunState } from "@copilot";

interface RunPauses {
  newest: CopilotApprovalRequest | null;
  /** Every pause up to this one has been decided. */
  decidedUpTo: number;
}

/** What this page knows about the pauses of each run. */
export type KnownPauses = ReadonlyMap<string, RunPauses>;

const NO_PAUSES: RunPauses = { newest: null, decidedUpTo: -1 };

const sequenceOf = (request: CopilotApprovalRequest | null): number => request?.pauseSequence ?? -1;

/**
 * The run as it really is. After a reload the event stream can replay an older
 * pause, and the runtime then asks for a decision that has long been made.
 */
export function currentRunState(run: CopilotRunState, known: KnownPauses): CopilotRunState {
  if (run.status !== "awaiting-approval" || run.request.pauseSequence === undefined) return run;
  const { newest, decidedUpTo } = known.get(run.run.id) ?? NO_PAUSES;
  const request = newest && sequenceOf(newest) > run.request.pauseSequence ? newest : run.request;
  if (sequenceOf(request) <= decidedUpTo) return { status: "streaming", run: run.run };
  return request === run.request ? run : { ...run, request };
}

export type PauseLedger = ReturnType<typeof createPauseLedger>;

/** Remembers pauses across reloads of the conversation, so that none is decided twice. */
export function createPauseLedger() {
  let known: KnownPauses = new Map();
  const listeners = new Set<() => void>();
  const submitting = new Set<string>();
  const reloaded = new Set<string>();
  const keyOf = (runId: string, pauseSequence: number) => `${runId}:${pauseSequence}`;
  const pausesOf = (runId: string) => known.get(runId) ?? NO_PAUSES;
  const update = (runId: string, change: Partial<RunPauses>) => {
    known = new Map(known).set(runId, { ...pausesOf(runId), ...change });
    listeners.forEach((listener) => listener());
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => known,
    see(runId: string, request: CopilotApprovalRequest) {
      if (sequenceOf(request) > sequenceOf(pausesOf(runId).newest)) update(runId, { newest: request });
    },
    /** This pause has been decided, whoever did it. */
    close(runId: string, pauseSequence: number) {
      if (pauseSequence > pausesOf(runId).decidedUpTo) update(runId, { decidedUpTo: pauseSequence });
    },
    /** False when decisions for this pause are on their way or have been made. */
    begin(runId: string, pauseSequence: number): boolean {
      const key = keyOf(runId, pauseSequence);
      if (submitting.has(key) || pauseSequence <= pausesOf(runId).decidedUpTo) return false;
      submitting.add(key);
      return true;
    },
    release(runId: string, pauseSequence: number) {
      submitting.delete(keyOf(runId, pauseSequence));
    },
    /** True once per run: a request without a sequence may still have none after a reload. */
    mayReload(runId: string): boolean {
      if (reloaded.has(runId)) return false;
      reloaded.add(runId);
      return true;
    },
  };
}

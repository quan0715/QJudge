import type { CopilotRunState } from "@copilot";

/**
 * Whether the connection is being restored. The runtime then no longer knows
 * the run, which may still be going.
 */
export function isDisconnected(run: CopilotRunState): boolean {
  return (
    run.status === "error" &&
    run.run === null &&
    run.error.operation === "subscribe-run" &&
    run.error.recoverable
  );
}

/** Whether a run occupies the conversation, waiting for the teacher included. */
export function isRunActive(run: CopilotRunState): boolean {
  if (run.status === "ready") return false;
  if (run.status !== "error" || isDisconnected(run)) return true;
  // A run that could not be stopped is still going.
  return run.run !== null && run.error.operation === "cancel-run";
}

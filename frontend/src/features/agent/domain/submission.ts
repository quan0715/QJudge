import type { CopilotRunState } from "@copilot";
import { aiErrorCode } from "@/shared/ai/modelAvailabilityNotice";

/**
 * What became of submitted decisions. `decided` means somebody else was
 * faster, and `unknown` that the server may or may not have taken them.
 */
export type SubmissionResult = "sent" | "refused" | "decided" | "unknown";

function httpStatus(cause: unknown): number | undefined {
  let current: unknown = cause;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const { status } = current as { status?: unknown };
    if (typeof status === "number") return status;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Reads the run state after `submitApproval` has settled; null when the page is gone. */
export function submissionResult(run: CopilotRunState | null): SubmissionResult {
  if (run === null) return "unknown";
  if (run.status !== "awaiting-approval") return "sent";
  if (!run.interactionError) return run.interactionPending ? "unknown" : "sent";
  const status = httpStatus(run.interactionError);
  if (status === 409 || aiErrorCode(run.interactionError) === "RUN_STATE_CONFLICT") return "decided";
  return status !== undefined && status >= 400 && status < 500 && status !== 404 && status !== 408
    ? "refused"
    : "unknown";
}

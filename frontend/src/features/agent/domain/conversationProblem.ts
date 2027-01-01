import type { CopilotError, CopilotRunState } from "@copilot";
import { aiErrorCode } from "@/shared/ai/modelAvailabilityNotice";
import { isPauseConflict } from "./submission";

export type ConversationProblemKind =
  | "loadFailed"
  | "replaced"
  | "disconnected"
  | "notSent"
  | "notAnswered"
  | "questionChanged"
  | "notStopped"
  | "runFailed"
  | "accessDenied"
  | "agentLimit"
  | "stepLimit"
  | "quotaExhausted"
  | "modelUnavailable";

export interface ConversationProblem {
  kind: ConversationProblemKind;
  /** What the teacher can do about it, when that is not already on the page. */
  action: "reload" | "resend" | null;
}

const CODE_KINDS: Record<string, ConversationProblemKind> = {
  AGENT_ACCESS_DENIED: "accessDenied",
  AGENT_LIMIT_EXCEEDED: "agentLimit",
  AGENT_STEP_LIMIT: "stepLimit",
  MODEL_QUOTA_EXHAUSTED: "quotaExhausted",
  MODEL_NOT_AVAILABLE: "modelUnavailable",
  MODEL_CONFIG_INVALID: "modelUnavailable",
};

/** The one problem to show above the input. */
export function conversationProblem(
  run: CopilotRunState,
  loadError: CopilotError | null,
): ConversationProblem | null {
  if (loadError) {
    const kind = CODE_KINDS[aiErrorCode(loadError) ?? ""];
    return kind ? { kind, action: null } : { kind: "loadFailed", action: "reload" };
  }
  if (run.status === "awaiting-answer" && run.interactionError) {
    return isPauseConflict(run.interactionError)
      ? { kind: "questionChanged", action: "reload" }
      : { kind: "notAnswered", action: null };
  }
  if (run.status !== "error") return null;

  const { error } = run;
  if (error.operation === "cancel-run") return { kind: "notStopped", action: null };
  const kind = CODE_KINDS[aiErrorCode(error) ?? ""];
  if (kind) return { kind, action: null };
  if (run.run) return { kind: "runFailed", action: "resend" };
  if (error.code === "not-found") return { kind: "replaced", action: "reload" };
  if (error.operation === "subscribe-run") return { kind: "disconnected", action: null };
  return { kind: "notSent", action: null };
}

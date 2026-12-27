import { useCopilot, useCopilotSessions } from "@copilot";
import { conversationProblem, type ConversationProblem } from "../domain/conversationProblem";
import { useAgentRun } from "./useAgentRun";
import type { ReviewNavigation } from "./useReviewNavigation";

/** The one problem to show above the input. */
export function useConversationProblem({ review }: ReviewNavigation): ConversationProblem | null {
  const { activeSession } = useCopilot();
  const { error: listError } = useCopilotSessions();
  const run = useAgentRun();
  if (review.isUnidentified) return { kind: "loadFailed", action: "reload" };
  return conversationProblem(run, activeSession.error ?? listError);
}

/** Whether the agent waits for something that the teacher can only do in the conversation. */
export function useConversationCall(navigation: ReviewNavigation): boolean {
  const run = useAgentRun();
  const problem = useConversationProblem(navigation);
  return (
    problem !== null ||
    run.status === "awaiting-answer" ||
    navigation.review.pending?.kind === "card" ||
    navigation.canBegin
  );
}

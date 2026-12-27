import { createContext, useContext, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { CopilotMessage } from "@copilot";
import type { ChatRunStatus } from "@/core/types/chatbot.types";
import type { Review } from "../hooks/useProposalReview";
import type { SentDecision } from "../domain/decisionResults";
import type { MessageQueue, ReturnedText } from "../domain/messageQueue";
import type { PauseLedger } from "../domain/pauses";
import type { QuestionEdit } from "../domain/questionForm";
import type { RunCheck } from "../domain/runCheck";

export interface AgentSessionValue {
  /** Archives the conversation, opens an empty one and focuses the input. */
  restart(expectedSessionId?: string | null): Promise<void>;
  /**
   * Loads the conversation again, whichever one is current by now. This
   * replaces the whole pane: an input that has the focus keeps it, and
   * `focusInput` moves it there when the teacher asked for the reload. While
   * the pane is held it waits.
   */
  reopen(options?: { focusInput?: boolean }): void;
  /**
   * Keeps the pane in place while something is on its way to the server, as only
   * this pane learns how that went. Call the result to let go.
   */
  hold(): () => void;
  getMessagesBefore(ordinal: number): Promise<CopilotMessage[]>;
  /** The conversation as the server holds it, without touching the pane. */
  getLatest(): Promise<{
    sessionId: string;
    messages: CopilotMessage[];
    isRunActive: boolean;
    /** Undefined when the last reply does not tell. */
    lastRunStatus: ChatRunStatus | undefined;
  }>;
  reviewMemory?: RefObject<Review | null>;
  pauses: PauseLedger;
  /** The message that waits for the assistant. Starting over puts it back into the input. */
  queue: MessageQueue;
  /** Everything that comes back to the input goes through here; it outlives the page too. */
  returned: ReturnedText;
  runCheck: RunCheck;
  /** The last decisions, when nobody could tell whether the server took them. */
  unconfirmedRef: RefObject<SentDecision | null>;
}

/** Where the cursor goes in the input that replaces the current one; null leaves the focus alone. */
export type InputFocus = { start: number; end: number } | "end" | null;

export type PaneName = "conversation" | "workspace";

/** Edits of questions whose editor went away before they were saved. */
export interface QuestionCarryover {
  /** Settles once the last editor to go away has finished saving. */
  settled: Promise<void>;
  /** By question; the next editor of that question takes them over. */
  changes: Map<string, QuestionEdit>;
  /** What the address names; null when the page is not there. */
  place: { examId: string | null; questionId: string | null } | null;
}

export const AgentSessionContext = createContext<AgentSessionValue | undefined>(undefined);
export const AgentDraftContext = createContext<
  readonly [string, Dispatch<SetStateAction<string>>] | undefined
>(undefined);
export const AgentInputFocusContext = createContext<RefObject<InputFocus> | undefined>(undefined);
export const AgentPaneContext = createContext<
  readonly [PaneName | null, Dispatch<SetStateAction<PaneName | null>>] | undefined
>(undefined);
export const QuestionCarryoverContext = createContext<RefObject<QuestionCarryover> | undefined>(undefined);

export function useAgentSession(): AgentSessionValue {
  const value = useContext(AgentSessionContext);
  if (!value) throw new Error("useAgentSession must be used inside AgentCopilotProvider");
  return value;
}

/** Text in the input. It lives above the conversation, so reloading keeps it. */
export function useAgentDraft() {
  const value = useContext(AgentDraftContext);
  if (!value) throw new Error("useAgentDraft must be used inside AgentCopilotProvider");
  return value;
}

/** The pane the teacher is in; null until the page has decided. Reloading the conversation keeps it. */
export function useAgentPane() {
  const value = useContext(AgentPaneContext);
  if (!value) throw new Error("useAgentPane must be used inside AgentCopilotProvider");
  return value;
}

/** Lives above the conversation too: reloading that also replaces the workspace beside it. */
export function useQuestionCarryover(): RefObject<QuestionCarryover> {
  const value = useContext(QuestionCarryoverContext);
  if (!value) throw new Error("useQuestionCarryover must be used inside AgentCopilotProvider");
  return value;
}

export function useAgentInputFocus(): RefObject<InputFocus> {
  const value = useContext(AgentInputFocusContext);
  if (!value) throw new Error("useAgentInputFocus must be used inside AgentCopilotProvider");
  return value;
}

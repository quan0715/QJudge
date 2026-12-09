import { createContext } from "react";

export interface QJudgeChatPresentationValue {
  mode: "full" | "sidebar";
  /** Docked beside the shell's main card: the header joins the top bar, the body is a card. */
  docked?: boolean;
  onClose?: () => void;
  /**
   * Which steps the reader opened or closed, by tool call id. A reply remounts when its streamed
   * message is replaced by the saved one, so the choice lives with the panel, not the row.
   */
  stepDisclosure?: Map<string, boolean>;
  /** Whether the user currently has non-empty text in the composer draft. */
  isComposing?: boolean;
  onComposingChange?: (composing: boolean) => void;
}

export const QJudgeChatPresentationContext =
  createContext<QJudgeChatPresentationValue>({ mode: "full" });

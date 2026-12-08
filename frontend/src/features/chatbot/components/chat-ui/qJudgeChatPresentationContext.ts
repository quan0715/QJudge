import { createContext } from "react";

export interface QJudgeChatPresentationValue {
  mode: "full" | "sidebar";
  /** Docked beside the shell's main card: the header joins the top bar, the body is a card. */
  docked?: boolean;
  onClose?: () => void;
}

export const QJudgeChatPresentationContext =
  createContext<QJudgeChatPresentationValue>({ mode: "full" });

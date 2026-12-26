import { useContext } from "react";
import { QJudgeChatPresentationContext } from "./qJudgeChatPresentationContext";

/** Whether the steps render as the docked panel's flush rows instead of Carbon accordions. */
export function useDockedSteps() {
  return Boolean(useContext(QJudgeChatPresentationContext).docked);
}

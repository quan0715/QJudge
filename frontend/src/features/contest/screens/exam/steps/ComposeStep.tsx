import type { ExamStepProps } from "../../../modules/types";
import ContestWorkbenchScreen from "../../settings/ContestWorkbenchScreen";

export default function ComposeStep(props: ExamStepProps) {
  return <ContestWorkbenchScreen {...props} workspaceMode="edit" />;
}

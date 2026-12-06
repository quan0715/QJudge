import type { AdminPanelProps } from "../../../modules/types";
import ContestWorkbenchScreen from "../../settings/ContestWorkbenchScreen";

export default function ComposeStep(props: AdminPanelProps) {
  return <ContestWorkbenchScreen {...props} workspaceMode="edit" />;
}
